'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),P=require('../src/legacy-period-attendance.cjs');
const today=C.bkkNow().day,weekday=C.weekday(today);
function rig(){
 const state={roster:[11,12],period:new Map(),daily:new Map(),incidents:new Map(),
  scores:new Map(),logs:[],outbox:[],rollback:0,commit:0,nextId:90,fail:false};
 const clone=()=>({
  period:new Map(state.period),daily:new Map(state.daily),
  incidents:new Map([...state.incidents].map(([k,v])=>[k,{...v}])),
  scores:new Map([...state.scores].map(([k,v])=>[k,{...v}]))
 });
 const db={
  async beginTransaction(){state.snapshot=clone()},
  async commit(){state.commit++;state.snapshot=null},
  async rollback(){state.rollback++;if(!state.snapshot)return;Object.assign(state,state.snapshot);state.snapshot=null},
  release(){},
  async execute(sql,args=[]){
   if(sql.startsWith('SELECT * FROM timetables WHERE id='))return [[{id:55,teacher_id:7,classroom_id:3,day_of_week:weekday,active:1}]];
   if(sql.startsWith('SELECT id FROM students WHERE classroom_id='))
    return [state.roster.map(id=>({id}))];
   if(sql.startsWith('SELECT id FROM students WHERE id='))return [state.roster.includes(Number(args[0]))?[{id:args[0]}]:[]];
   if(sql.startsWith('SELECT status FROM daily_attendance WHERE student_id=')){
    const status=state.daily.get(String(args[0]));
    return [status?[{status}]:[]];
   }
   if(sql.startsWith('SELECT id,is_void FROM behavior_incidents')){
    const x=state.incidents.get(String(args[0]));
    return [x?[{id:x.id,is_void:x.is_void}]:[]];
   }
   if(sql.startsWith('SELECT student_id FROM behavior_incidents')){
    return [[...state.incidents].filter(([,x])=>!x.is_void).map(([id])=>({student_id:id}))];
   }
   if(sql.startsWith('SELECT s.id AS student_id'))return [state.roster.map(id=>({
    student_id:id,status:state.period.get(String(id))||null,
    daily_status:state.daily.get(String(id))||null
   }))];
   if(sql.startsWith('INSERT INTO period_attendance')){
    state.period.set(String(args[0]),args[3]);return [{}];
   }
   if(sql.startsWith('INSERT INTO behavior_incidents')){
    const id=++state.nextId;state.incidents.set(String(args[0]),{id,is_void:0});return [{insertId:id}];
   }
   if(sql.startsWith('INSERT INTO score_entries')){
    state.scores.set(String(args[0]),{incident_id:args[2],is_void:0,points:10});return [{}];
   }
   if(sql.startsWith('UPDATE behavior_incidents SET is_void=')){
    const x=[...state.incidents.values()].find(x=>x.id===args[0]);
    if(x)x.is_void=sql.includes('is_void=1')?1:0;return [{}];
   }
   if(sql.startsWith('UPDATE score_entries SET is_void=')){
    const x=[...state.scores.values()].find(x=>x.incident_id===args[0]);
    if(x)x.is_void=sql.includes('is_void=1')?1:0;return [{}];
   }
   if(sql.startsWith('INSERT INTO notification_outbox')){
    state.outbox.push({sql,args});return [{}];
   }
   if(sql.startsWith('INSERT INTO audit_logs')){state.logs.push({sql,args});return [{}]}
   throw Error('Unexpected SQL '+sql);
  }
 };
 const p={async getConnection(){return db}},teacher={id:7,role:'teacher'};
 const body=statuses=>({kind:'period',date:today,classroom_id:3,timetable_id:55,
  teaching_note:'',entries:statuses.map((status,i)=>({student_id:state.roster[i],status}))});
 return {p,db,state,teacher,body};
}
test('LAB period distinguishes plain absent from truancy and generates no Push',async()=>{
 const r=rig();
 let result=await P.write(r.p,r.teacher,r.body(['present','absent']));
 assert.equal(result.saved,2);
 assert.equal(result.truancy_new,0);
 assert.equal(r.state.incidents.size,0);
 assert.equal(r.state.period.get('12'),'absent');
 result=await P.write(r.p,r.teacher,r.body(['truancy','absent']));
 assert.equal(result.truancy_new,1);
 assert.equal(r.state.incidents.size,1);
 assert.equal(r.state.scores.size,1);
 assert.equal(r.state.scores.get('11').points,10);
 assert.equal(r.state.outbox.length,0);
 assert.equal(result.push.reason,'lab_push_disabled');
 const records=await P.read(r.db,r.teacher,'55',today);
 assert.deepEqual(records.items.map(x=>x.status),['truancy','absent']);
 result=await P.write(r.p,r.teacher,r.body(['truancy','absent']));
 assert.equal(result.truancy_new,0);
 assert.equal(r.state.scores.size,1);
 result=await P.write(r.p,r.teacher,r.body(['present','absent']));
 assert.equal(result.truancy_reversed,1);
 assert.equal(r.state.incidents.get('11').is_void,1);
 assert.equal(r.state.scores.get('11').is_void,1);
 result=await P.write(r.p,r.teacher,r.body(['truancy','absent']));
 assert.equal(result.truancy_new,1);
 assert.equal(r.state.scores.size,1,'reactivate same score entry, never duplicate');
 assert.equal(r.state.incidents.get('11').is_void,0);
 assert.equal(r.state.scores.get('11').is_void,0);
});
test('LAB period rejects stale rosters, other rooms, daily-absent truancy and rolls back entirely',async()=>{
 const r=rig();
 const incomplete={...r.body(['present','absent']),entries:[{student_id:11,status:'present'}]};
 await assert.rejects(()=>P.write(r.p,r.teacher,incomplete),{code:'stale_lab_period_roster'});
 assert.equal(r.state.commit,0);assert.equal(r.state.period.size,0);
 const wrong={...r.body(['present','absent']),classroom_id:4};
 await assert.rejects(()=>P.write(r.p,r.teacher,wrong),{code:'period_room_mismatch'});
 r.state.daily.set('11','absent');
 await assert.rejects(()=>P.write(r.p,r.teacher,r.body(['truancy','present'])),{code:'daily_absent_truancy_conflict'});
 assert.equal(r.state.period.size,0,'transaction rolled back prior period write');
 assert.equal(r.state.incidents.size,0);
 assert.equal(r.state.commit,0);
 assert.ok(r.state.rollback>=3);
});
test('LAB period requires teaching owner, correct date, exact statuses and empty teaching note',async()=>{
 const r=rig(),base=r.body(['present','absent']);
 await assert.rejects(()=>P.write(r.p,{id:8,role:'teacher'},base),{code:'not_owner'});
 await assert.rejects(()=>P.write(r.p,{id:2,role:'admin'},base),{code:'teacher_account_required'});
 await assert.rejects(()=>P.write(r.p,r.teacher,{...base,date:'2020-01-01'}),{code:'invalid_lab_period_attendance'});
 await assert.rejects(()=>P.write(r.p,r.teacher,{...base,teaching_note:'สอนเรื่อง 1'}),{code:'teaching_note_not_supported_in_lab'});
 await assert.rejects(()=>P.write(r.p,r.teacher,{...base,entries:[{student_id:11,status:'late'}]}),{code:'invalid_lab_period_status'});
 await assert.rejects(()=>P.write(r.p,r.teacher,{...base,entries:[{student_id:11,status:'present'},{student_id:11,status:'present'}]}),{code:'stale_lab_period_roster'});
 assert.equal(r.state.commit,0);assert.equal(r.state.outbox.length,0);
});
