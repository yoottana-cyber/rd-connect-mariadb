'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/rd-care-student-overview.cjs'),'utf8');
function harness({role='admin',allowed=true,optional=['late_followup_cases','affairs_cases'],
 settings=[{setting_key:'school_semester_start_date',setting_value:'2026-10-01'},
  {setting_key:'school_semester_end_date',setting_value:'2027-03-31'},
  {setting_key:'school_academic_year',setting_value:'2569'},
  {setting_key:'school_semester',setting_value:'2'}]}={}){
 const queries=[],fakeStudent={
  id:42,student_no:'SAMPLE0001',full_name:'นักเรียน ทดสอบ',
  active:1,roll_no:7,classroom_label:'ม.1/1'
 };
 const C={bkkNow:()=>({day:'2026-11-15'}),
  err:(status,code)=>Object.assign(new Error(code),{status,code})};
 const D={
  one:async(_db,sql,args)=>{
   queries.push({sql,args});
   if(sql.includes('FROM students s LEFT JOIN classrooms'))return fakeStudent;
   throw Error('unexpected one SQL '+sql);
  },
  rows:async(_db,sql,args)=>{
   queries.push({sql,args});
   if(sql.includes('FROM app_settings'))return settings;
   if(sql.includes('information_schema.tables'))return optional.map(table_name=>({table_name}));
   if(sql.includes('FROM daily_attendance')&&sql.includes('GROUP BY status'))
    return [{status:'present',count:'15'},{status:'late',count:'2'},{status:'leave',count:'1'}];
   if(sql.includes('FROM daily_attendance'))
    return [{school_date:'2026-11-14',status:'late'}];
   if(sql.includes('FROM behavior_incidents'))
    return [{school_date:'2026-11-10',reason:'ขาดเรียนรายคาบ',warning_number:1,points_applied:0}];
   if(sql.includes('FROM score_entries')&&sql.includes('GROUP BY score_type'))
    return [{score_type:'conduct',total:'4'},{score_type:'merit',total:'6'},
      {score_type:'adjustment',total:'1'}];
   if(sql.includes('FROM score_entries'))
    return [{recorded_at:'2026-11-14 08:15',score_type:'merit',points:6,reason:'ช่วยงานส่วนรวม'}];
   if(sql.includes('FROM late_followup_cases'))
    return [{academic_year:2569,semester:2,state:'monitoring',reason_category:'schedule',
      next_check_date:'2026-11-20',updated_at:'2026-11-14 10:00'}];
   if(sql.includes('FROM affairs_cases'))
    return [{measure:'reprimand',state:'resolved',school_date:'2026-11-10'}];
   throw Error('unexpected rows SQL '+sql);
  }
 };
 const S={deny:(roles,u)=>{if(!roles.includes(u.role))throw C.err(403,'forbidden')}};
 const Dmc={schoolNo:x=>{if(!x||typeof x!=='string')throw C.err(400,'dmc_invalid_student_no');return x},
  allowed:async()=>allowed};
 const module={exports:{}};
 new Function('require','module','exports',source)(
  name=>({'./core.cjs':C,'./database.cjs':D,'./service.cjs':S,
   './rd-care-dmc-history.cjs':Dmc})[name]||(()=>{throw Error('unknown '+name)})(),
  module,module.exports);
 return {api:module.exports,db:{},user:{role,id:role==='teacher'?11:1},queries,fakeStudent};
}
test('unified care overview uses school semester period and never writes to attendance, scores or DMC',async()=>{
 const h=harness();
 const out=await h.api.overview(h.db,h.user,'SAMPLE0001');
 assert.equal(out.read_only,true);
 assert.equal(out.period.source,'school_semester');
 assert.equal(out.period.from,'2026-10-01');
 assert.equal(out.period.to,'2026-11-15');
 assert.equal(out.period.academic_year,2569);
 assert.equal(out.period.semester,2);
 assert.equal(out.student.id,42);
 assert.equal(out.attendance.counts.present,15);
 assert.equal(out.attendance.counts.late,2);
 assert.equal(out.attendance.counts.absent,0);
 assert.equal(out.truancy.count_recent,1);
 assert.equal(out.scores.totals.merit,6);
 assert.equal(out.scores.totals.conduct,4);
 assert.equal(out.scores.totals.adjustment,1);
 assert.equal(out.support.late_followups.items[0].state,'monitoring');
 assert.equal(out.support.affairs_cases.items[0].measure,'reprimand');
 assert.ok(h.queries.every(x=>/^\s*SELECT\b/.test(x.sql)));
 assert.ok(h.queries.filter(x=>x.sql.includes('FROM score_entries')).every(x=>x.sql.includes('is_void=0')));
 assert.ok(h.queries.find(x=>x.sql.includes('FROM behavior_incidents')).sql.includes("source='truancy'"));
});
test('advisers see only their own student and never receive restricted affairs measures',async()=>{
 const bad=harness({role:'teacher',allowed:false});
 await assert.rejects(()=>bad.api.overview(bad.db,bad.user,'SAMPLE0001'),/forbidden/);
 assert.equal(bad.queries.length,1,'denied before any attendance/score/support queries');
 const teacher=harness({role:'teacher'});
 const out=await teacher.api.overview(teacher.db,teacher.user,'SAMPLE0001');
 assert.equal(out.support.affairs_cases.restricted,true);
 assert.deepEqual(out.support.affairs_cases.items,[]);
 assert.ok(!teacher.queries.some(q=>q.sql.includes('FROM affairs_cases')));
 await assert.rejects(()=>harness({role:'guardian'}).api.overview({}, {role:'guardian',id:3},'SAMPLE0001'),/forbidden/);
});
test('an unconfigured semester is explicitly labelled 180 rolling days, optional case tables may be missing',async()=>{
 const h=harness({settings:[],optional:[]});
 const out=await h.api.overview(h.db,h.user,'SAMPLE0001');
 assert.equal(out.period.source,'rolling_180_days');
 assert.equal(out.period.to,'2026-11-15');
 assert.equal(out.support.late_followups.available,false);
 assert.equal(out.support.affairs_cases.available,false);
 assert.equal(out.support.late_followups.items.length,0);
 assert.ok(!h.queries.some(q=>q.sql.includes('FROM late_followup_cases')||q.sql.includes('FROM affairs_cases')));
});
test('API bridge and DMC profile UI present summary without exposure of another pupil or national ID',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const bridge=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const ui=fs.readFileSync(path.join(__dirname,'../src/rd-care-dmc-history-addon.js'),'utf8');
 const style=fs.readFileSync(path.join(__dirname,'../src/rd-care-dmc-history.css'),'utf8');
 assert.match(server,/student-history\/overview/);
 assert.match(bridge,/student-history\/overview/);
 assert.match(ui,/showCareOverview\(no,careHost\)/);
 assert.match(ui,/overview\?student_no=/);
 assert.match(ui,/rd-dmc-student-header/);
 assert.match(style,/rd-dmc-care-overview/);
 assert.doesNotMatch(source,/UPDATE\s+(students|daily_attendance|score_entries)|DELETE\s+FROM/i);
 assert.doesNotMatch(source,/national_id_enc|profile_json/);
});
