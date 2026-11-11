'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const S=require('../src/service.cjs'),LiveUI=require('../src/legacy-live-ui.cjs');
const teacher={id:7,role:'teacher'},affairs={id:7,role:'affairs'},other={id:9,role:'teacher'};
const original={id:22,teacher_id:7,classroom_id:3,day_of_week:2,
 period_start:3,period_end:4,subject_code:'ว23101',subject:'วิทยาศาสตร์',active:1};
const lesson={teacher_id:7,classroom_id:3,day_of_week:2,
 period_start:3,period_end:4,subject_code:'ว23101',subject:'วิทยาศาสตร์ใหม่'};
const baseline=()=>({classroom_id:3,day_of_week:2,period_start:3,
 period_end:4,subject_code:'ว23101',subject:'วิทยาศาสตร์'});
function rig({existing=original,hasHistory=false}={}){
 const state={queries:[],commits:0,rollbacks:0,updates:0,archives:0,audits:0};
 const db={
  async beginTransaction(){state.queries.push('BEGIN')},
  async commit(){state.commits++},
  async rollback(){state.rollbacks++},
  release(){},
  async execute(sql,args=[]){
   state.queries.push({sql,args});
   if(sql.startsWith('SELECT * FROM timetables WHERE id='))return [[{...existing}]];
   if(sql.startsWith('SELECT 1 AS ok FROM period_attendance'))return [hasHistory?[{ok:1}]:[]];
   if(sql.startsWith('SELECT id,role FROM accounts WHERE id='))return [[{id:Number(args[0]),role:'teacher'}]];
   if(sql.startsWith('SELECT id FROM classrooms WHERE id='))return [[{id:Number(args[0])}]];
   if(sql.startsWith('SELECT id FROM timetables WHERE active=1 AND day_of_week='))return [[]];
   if(sql.startsWith('UPDATE timetables SET teacher_id=')){state.updates++;return [{affectedRows:1}]}
   if(sql.startsWith('UPDATE timetables SET active=0')){state.archives++;return [{affectedRows:1}]}
   if(sql.startsWith('INSERT INTO audit_logs')){state.audits++;return [{affectedRows:1}]}
   throw Error('Unexpected query '+sql);
  }
 };
 return {state,pool:{async getConnection(){return db}}};
}
test('stale timetable update is denied before history, score, or any mutation',async()=>{
 const r=rig();
 const stale={...baseline(),subject:'หน้าเก่าที่ไม่ตรง'};
 await assert.rejects(()=>S.scheduleWrite(r.pool,teacher,lesson,22,false,stale),
  {status:409,code:'timetable_changed_reload'});
 assert.equal(r.state.commits,0);assert.equal(r.state.rollbacks,1);
 assert.equal(r.state.updates,0);assert.equal(r.state.audits,0);
 assert.equal(r.state.queries.some(x=>x.sql?.startsWith('SELECT 1 AS ok FROM period_attendance')),false);
});
test('same teacher may update the matching lesson; school affairs teacher retains ownership',async()=>{
 const r=rig();
 const result=await S.scheduleWrite(r.pool,affairs,lesson,22,false,baseline());
 assert.equal(result.id,22);
 assert.equal(r.state.updates,1);
 assert.equal(r.state.commits,1);
 assert.equal(r.state.audits,1);
});
test('stale archive fails, matching archive succeeds and attendance history remains protected',async()=>{
 const old=rig();
 await assert.rejects(()=>S.scheduleWrite(old.pool,teacher,{},22,true,
  {...baseline(),day_of_week:3}),{status:409,code:'timetable_changed_reload'});
 assert.equal(old.state.archives,0);
 const good=rig();
 await S.scheduleWrite(good.pool,teacher,{},22,true,baseline());
 assert.equal(good.state.archives,1);
 const history=rig({hasHistory:true});
 await assert.rejects(()=>S.scheduleWrite(history.pool,teacher,{},22,true,baseline()),
  {status:409,code:'timetable_has_attendance_history'});
 assert.equal(history.state.archives,0);
});
test('schedule baseline validation refuses missing fields and non-owners',async()=>{
 const r=rig();
 await assert.rejects(()=>S.scheduleWrite(r.pool,teacher,lesson,22,false,
  {classroom_id:3}),{status:400,code:'invalid_expected_timetable'});
 await assert.rejects(()=>S.scheduleWrite(r.pool,other,lesson,22,false,baseline()),
  {status:403,code:'not_owner'});
 assert.equal(r.state.updates,0);
});
test('live timetable editor sends prior state on update and archive; immutable UI unchanged',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../legacy-original-web/my-timetable.js'),'utf8');
 const served=LiveUI.cleanLiveUi('my-timetable.js',source);
 assert.notEqual(served,source);
 assert.match(served,/payload\.expected=lessonSnapshot\(previous\)/);
 assert.match(served,/body:\{expected:lessonSnapshot\(lesson\)\}/);
 assert.match(served,/const lessonSnapshot=slot=>/);
 assert.equal(source.includes('lessonSnapshot'),false);
 const repeat=LiveUI.cleanLiveUi('my-timetable.js',served);
 assert.equal(repeat,served,'runtime patch must be idempotent');
});
