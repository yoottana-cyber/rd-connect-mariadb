'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),P=require('../src/legacy-period-attendance.cjs');
const today=C.bkkNow().day,weekday=C.weekday(today);
function rig(notesInstalled=false){
 const state={roster:[11,12],period:new Map(),daily:new Map(),incidents:new Map(),
  scores:new Map(),notes:new Map(),notesInstalled,logs:[],outbox:[],rollback:0,commit:0,nextId:90,fail:false,priorTruancyCount:0};
 const clone=()=>({
  period:new Map(state.period),daily:new Map(state.daily),
  incidents:new Map([...state.incidents].map(([k,v])=>[k,{...v}])),
  scores:new Map([...state.scores].map(([k,v])=>[k,{...v}])),
  notes:new Map([...state.notes].map(([k,v])=>[k,{...v}]))
 });
 const db={
  async beginTransaction(){state.snapshot=clone()},
  async commit(){state.commit++;state.snapshot=null},
  async rollback(){state.rollback++;if(!state.snapshot)return;Object.assign(state,state.snapshot);state.snapshot=null},
  release(){},
  async execute(sql,args=[]){
   if(sql.startsWith('SELECT TABLE_NAME AS name FROM information_schema.TABLES'))
    return [state.notesInstalled?[{name:'period_teaching_notes'}]:[]];
   if(sql.startsWith('SELECT note_text FROM period_teaching_notes')||
      sql.startsWith('SELECT note_text,updated_at FROM period_teaching_notes')){
    const record=state.notes.get(args[0]+':'+args[1]);
    return [record?[{note_text:record.note_text,updated_at:'2026-11-04 09:00:00'}]:[]];
   }
   if(sql.startsWith('INSERT INTO period_teaching_notes')){
    state.notes.set(args[0]+':'+args[1],{note_text:args[2],updated_by:args[3]});
    return [{}];
   }
   if(sql.startsWith('SELECT * FROM timetables WHERE id='))return [[{id:55,teacher_id:7,classroom_id:3,day_of_week:weekday,active:1}]];
   if(sql.startsWith('SELECT id FROM students WHERE classroom_id='))
    return [state.roster.map(id=>({id}))];
   if(sql.startsWith('SELECT id FROM students WHERE id='))return [state.roster.includes(Number(args[0]))?[{id:args[0]}]:[]];
   if(sql.startsWith('SELECT status FROM period_attendance WHERE student_id=')){
    const status=state.period.get(String(args[0]));
    return [status?[{status}]:[]];
   }
   if(sql.startsWith('SELECT status FROM daily_attendance WHERE student_id=')){
    const status=state.daily.get(String(args[0]));
    return [status?[{status}]:[]];
   }
   if(sql.startsWith('SELECT id,is_void,points_applied,warning_number FROM behavior_incidents')){
    const x=state.incidents.get(String(args[0]));
    return [x?[{...x}]:[]];
   }
   if(sql.startsWith("SELECT COUNT(*) AS n FROM behavior_incidents WHERE student_id=? AND source='truancy'")){
    return [[{n:state.priorTruancyCount+
      [...state.incidents.values()].filter(x=>!x.is_void).length}]];
   }
   if(sql.startsWith('SELECT student_id,score_type,points,is_void FROM score_entries WHERE incident_id=')){
    return [[...state.scores].filter(([,v])=>String(v.incident_id)===String(args[0])).map(([sid,v])=>
     ({student_id:Number(sid),score_type:'conduct',points:v.points,is_void:v.is_void}))];
   }
   if(sql.startsWith('SELECT id,points_applied FROM behavior_incidents')){
    const selected=new Set(args.slice(1).map(String));
    const found=[...state.incidents.values()].filter(x=>selected.has(String(x.id))&&!x.is_void);
    return [found.map(x=>({id:x.id,points_applied:x.points_applied}))];
   }
   if(sql.startsWith('SELECT student_id,score_type,points FROM score_entries')){
    return [[...state.scores].filter(([,x])=>String(x.incident_id)===String(args[0])&&!x.is_void)
     .map(([sid,x])=>({student_id:Number(sid),score_type:'conduct',points:x.points}))];
   }
   if(sql.startsWith('SELECT score_type,points FROM score_entries')){
    const active=[...state.scores].filter(([sid,x])=>String(sid)===String(args[0])&&!x.is_void);
    return [active.map(([,x])=>({score_type:'conduct',points:x.points}))];
   }
   if(sql.startsWith('SELECT student_id FROM behavior_incidents')){
    return [[...state.incidents].filter(([,x])=>!x.is_void).map(([id])=>({student_id:id}))];
   }
   if(sql.startsWith('SELECT sl.account_id AS id'))return [[{id:100},{id:101}]];
   if(sql.startsWith('SELECT DISTINCT a.teacher_id'))return [[{teacher_id:22}]];
   if(sql.startsWith('SELECT s.id AS student_id'))return [state.roster.map(id=>({
    student_id:id,status:state.period.get(String(id))||null,
    daily_status:state.daily.get(String(id))||null
   }))];
   if(sql.startsWith('INSERT INTO period_attendance')){
    state.period.set(String(args[0]),args[3]);return [{}];
   }
   if(sql.startsWith('INSERT INTO behavior_incidents')){
    const id=++state.nextId;
    state.incidents.set(String(args[0]),{id,is_void:0,warning_number:args[3],points_applied:args[4]});
    return [{insertId:id}];
   }
   if(sql.startsWith('INSERT INTO score_entries')){
    state.scores.set(String(args[0]),{incident_id:args[3],is_void:0,points:args[2]});return [{}];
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
 assert.equal(r.state.scores.size,0,'first warning has no deduction ledger');
 assert.equal(r.state.incidents.get('11').warning_number,1);
 assert.equal(r.state.incidents.get('11').points_applied,0);
 assert.equal(r.state.outbox.length,0);
 assert.equal(result.push.reason,'lab_push_disabled');
 const records=await P.read(r.db,r.teacher,'55',today);
 assert.deepEqual(records.items.map(x=>x.status),['truancy','absent']);
 result=await P.write(r.p,r.teacher,r.body(['truancy','absent']));
 assert.equal(result.truancy_new,0);
 assert.equal(r.state.scores.size,0);
 result=await P.write(r.p,r.teacher,r.body(['present','absent']));
 assert.equal(result.truancy_reversed,1);
 assert.equal(r.state.incidents.get('11').is_void,1);
 assert.equal(r.state.scores.size,0,'reversing a warning has no score entry');
 result=await P.write(r.p,r.teacher,r.body(['truancy','absent']));
 assert.equal(result.truancy_new,1);
 assert.equal(r.state.scores.size,0,'restoring warning never creates score entry');
 assert.equal(r.state.incidents.get('11').is_void,0);
 assert.equal(r.state.incidents.get('11').warning_number,1);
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
test('LAB period requires teaching owner, correct date, valid statuses and installed notes table',async()=>{
 const r=rig(),base=r.body(['present','absent']);
 await assert.rejects(()=>P.write(r.p,{id:8,role:'teacher'},base),{code:'not_owner'});
 await assert.rejects(()=>P.write(r.p,{id:2,role:'admin'},base),{code:'teacher_account_required'});
 await assert.rejects(()=>P.write(r.p,r.teacher,{...base,date:'2020-01-01'}),{code:'invalid_lab_period_attendance'});
 await assert.rejects(()=>P.write(r.p,r.teacher,{...base,teaching_note:'สอนเรื่อง 1'}),{code:'teaching_note_schema_not_installed'});
 await assert.rejects(()=>P.write(r.p,r.teacher,{...base,entries:[{student_id:11,status:'late'}]}),{code:'invalid_lab_period_status'});
 await assert.rejects(()=>P.write(r.p,r.teacher,{...base,entries:[{student_id:11,status:'present'},{student_id:11,status:'present'}]}),{code:'stale_lab_period_roster'});
 assert.equal(r.state.commit,0);assert.equal(r.state.outbox.length,0);
});

test('teaching note is inserted, read back, edited, cleared and never duplicated on repeated save',async()=>{
 const r=rig(true);
 let body={...r.body(['present','absent']),teaching_note:'สอนเรื่องเงื่อนไขและทบทวนแบบฝึก'};
 let result=await P.write(r.p,r.teacher,body);
 assert.equal(result.teaching_note_saved,true);
 assert.equal(r.state.notes.size,1);
 assert.equal(r.state.notes.get('55:'+today).note_text,body.teaching_note);
 let stored=await P.read(r.db,r.teacher,'55',today);
 assert.equal(stored.teaching_note,body.teaching_note);
 assert.equal(stored.teaching_note_available,true);
 assert.ok(stored.teaching_note_updated_at);
 result=await P.write(r.p,r.teacher,body);
 assert.equal(result.teaching_note_saved,false,'idempotent repeated write');
 body={...body,teaching_note:'ปรับกิจกรรมเป็นกลุ่ม'};
 result=await P.write(r.p,r.teacher,body);
 assert.equal(result.teaching_note_saved,true);
 assert.equal(r.state.notes.size,1);
 stored=await P.read(r.db,r.teacher,'55',today);
 assert.equal(stored.teaching_note,'ปรับกิจกรรมเป็นกลุ่ม');
 result=await P.write(r.p,r.teacher,{...body,teaching_note:''});
 assert.equal(result.teaching_note_saved,true);
 stored=await P.read(r.db,r.teacher,'55',today);
 assert.equal(stored.teaching_note,'');
 assert.equal(r.state.notes.size,1);
 assert.equal(r.state.outbox.length,0,'notes never create Push notifications');
});
test('without migration, nonempty note rejects and rolls back any attendance edits in the same request',async()=>{
 const r=rig(false);
 const payload={...r.body(['present','truancy']),teaching_note:'สาระสำคัญที่สอน'};
 await assert.rejects(()=>P.write(r.p,r.teacher,payload),{code:'teaching_note_schema_not_installed'});
 assert.equal(r.state.period.size,0);
 assert.equal(r.state.incidents.size,0);
 assert.equal(r.state.notes.size,0);
 assert.equal(r.state.commit,0);
 assert.equal(r.state.rollback,1);
 const old=await P.read(r.db,r.teacher,'55',today);
 assert.equal(old.teaching_note_available,false);
 assert.equal(old.teaching_note,'');
 const noNote=await P.write(r.p,r.teacher,{...payload,teaching_note:''});
 assert.equal(noNote.saved,2,'attendance remains writable until optional notes migration');
});
test('note validation enforces at most 2000 characters without affecting existing records',async()=>{
 const r=rig(true);
 await assert.rejects(()=>P.write(r.p,r.teacher,{...r.body(['present','absent']),teaching_note:'x'.repeat(2001)}),
  {code:'invalid_teaching_note'});
 await assert.rejects(()=>P.write(r.p,r.teacher,{...r.body(['present','absent']),teaching_note:null}),
  {code:'invalid_teaching_note'});
 assert.equal(r.state.notes.size,0);
 assert.equal(r.state.period.size,0);
});


test('opted-in LIVE period enqueues truancy notices once for new or restored cases',async()=>{
 const r=rig();
 let x=await P.write(r.p,r.teacher,r.body(['truancy','absent']),{livePush:true});
 assert.equal(x.truancy_new,1);
 assert.equal(x.push.events,1);
 assert.equal(x.push.reason,'queued_for_dispatch');
 assert.equal(x.push.ready,false,'outbox commit is not provider acceptance');
 assert.deepEqual(r.state.outbox.map(n=>n.args[1]),['truancy','truancy','truancy']);
 const first=r.state.outbox.length;
 await P.write(r.p,r.teacher,r.body(['truancy','absent']),{livePush:true});
 assert.equal(r.state.outbox.length,first,'unchanged truancy cannot send twice');
 await P.write(r.p,r.teacher,r.body(['present','absent']),{livePush:true});
 assert.equal(r.state.outbox.length,first*2,'voiding a recorded truancy alerts student, guardian and adviser once');
 assert.ok(r.state.outbox.slice(first).every(x=>x.args[1]==='truancy'));
 x=await P.write(r.p,r.teacher,r.body(['truancy','absent']),{livePush:true});
 assert.equal(x.truancy_new,1);
 assert.equal(r.state.outbox.length,first*3,'restoration produces a new notice after correction');
 assert.equal(r.state.scores.size,0,'restoring a warning never creates a score entry');
});

test('period status reads use a locking current read after locking the pupil',async()=>{
 const r=rig();
 let queried=false;
 const execute=r.db.execute.bind(r.db);
 r.db.execute=async(sql,args)=>{
  if(sql.startsWith('SELECT status FROM daily_attendance WHERE student_id=')){
   queried=true;
   assert.match(sql,/FOR UPDATE$/,'status must not use a stale transaction snapshot');
  }
  return execute(sql,args);
 };
 await P.write(r.p,r.teacher,r.body(['present','absent']));
 assert.equal(queried,true);
});

test('period bridge detects stale attendance without writing new records',async()=>{
 const r=rig();
 await P.write(r.p,r.teacher,r.body(['leave','present']));
 const before=r.state.commit;
 const stale={...r.body(['present','present']),
  entries:[{student_id:11,status:'present',expected_status:'present'},
           {student_id:12,status:'present',expected_status:'present'}]};
 await assert.rejects(()=>P.write(r.p,r.teacher,stale),
  {status:409,code:'attendance_changed_reload'});
 assert.equal(r.state.commit,before);
 assert.equal(r.state.period.get('11'),'leave');
});
test('period bridge accepts matching expected statuses including originally empty records',async()=>{
 const r=rig();
 const first={...r.body(['present','absent']),
  entries:[{student_id:11,status:'present',expected_status:null},
           {student_id:12,status:'absent',expected_status:null}]};
 await P.write(r.p,r.teacher,first);
 const second={...first,entries:[
  {student_id:11,status:'present',expected_status:'present'},
  {student_id:12,status:'absent',expected_status:'absent'}]};
 const result=await P.write(r.p,r.teacher,second);
 assert.equal(result.saved,2);
 assert.equal(result.truancy_new,0);
 assert.equal(r.state.incidents.size,0);
});

test('third truancy deducts ten after two existing active warnings, but a repeat cannot charge twice',async()=>{
 const r=rig();
 r.state.priorTruancyCount=2;
 const payload=r.body(['truancy','absent']);
 const first=await P.write(r.p,r.teacher,payload,{livePush:true});
 assert.equal(first.truancy_new,1);
 assert.equal(r.state.incidents.get('11').warning_number,3);
 assert.equal(r.state.incidents.get('11').points_applied,10);
 assert.equal(r.state.scores.get('11').points,10);
 const notices=r.state.outbox.filter(x=>x.args[1]==='truancy');
 assert.equal(notices.length,3);
 // Family recipients retain the precise score detail; the adviser gets one
 // privacy-preserving grouped notification rather than a third score notice.
 assert.equal(notices.filter(x=>String(x.args[3]).includes('หักคะแนน 10')).length,2);
 assert.equal(notices.filter(x=>String(x.args[3]).includes('เปิดศูนย์ครูที่ปรึกษา')).length,1);
 const second=await P.write(r.p,r.teacher,payload,{livePush:true});
 assert.equal(second.truancy_new,0);
 assert.equal(r.state.outbox.length,3);
 assert.equal(r.state.scores.size,1);
});
