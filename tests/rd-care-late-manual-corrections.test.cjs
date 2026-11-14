'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../src/rd-care-late-statistics.cjs'),'utf8');
const makeError=(status,code)=>Object.assign(new Error(code),{status,code});
function harness(){
 let changed=false,qr=false,truancy=false,updatedAt='2026-11-13 08:30:00',recordedBy=55;
 const writes=[],audit=[],notifications=[];
 const C={err:makeError,id:x=>Number(x)};
 const S={
  deny:(roles,u)=>{if(!roles.includes(u?.role))throw makeError(403,'forbidden')},
  notifyStudent:async()=>notifications.push('queued')
 };
 const D={
  one:async(_db,sql)=>{
   if(sql.includes('SELECT student_id FROM daily_attendance'))return {student_id:7};
   if(sql.includes('SELECT id FROM students'))return {id:7};
   if(sql.includes('FROM daily_attendance WHERE id=? FOR UPDATE'))
    return {id:21,student_id:7,school_date:'2026-11-13',
     status:changed?'present':'late',updated_at:updatedAt,recorded_by:recordedBy};
   if(sql.includes('FROM late_records'))return qr?{id:35}:null;
   throw Error('Unexpected SELECT '+sql);
  },
  rows:async()=>truancy?[{id:45}]:[],
  tx:async(_,callback)=>callback(db),
  log:async(_,actor,action,type,id)=>audit.push({actor,action,type,id})
 };
 const db={execute:async(sql,args)=>{writes.push({sql,args});return [{affectedRows:1}]}};
 const mod={exports:{}};
 new Function('require','module','exports',src)(name=>({
  './core.cjs':C,'./database.cjs':D,'./service.cjs':S,
  './legacy-late-qr-live.cjs':{}
 })[name],mod,mod.exports);
 const valid={id:21,expected_recorded_by:55,
  expected_updated_at:'2026-11-13 08:30:00',reason:'school_review'};
 return {api:mod.exports,valid,writes,audit,notifications,
  setChanged:x=>changed=x,setQr:x=>qr=x,setTruancy:x=>truancy=x,
  setActor:x=>recordedBy=x,setUpdated:x=>updatedAt=x};
}
test('affairs may correct a teacher-recorded late mark without overwriting someone else',async()=>{
 const t=harness();
 const result=await t.api.amendManual(null,{role:'affairs',id:9},
  {...t.valid,action:'correct',status:'present'});
 assert.equal(result.daily_status,'present');
 assert.equal(t.writes.length,1);
 assert.match(t.writes[0].sql,/status='late' AND recorded_by=\? AND updated_at=\?/);
 assert.equal(t.audit.length,2);
 assert.equal(t.notifications.length,1);
});
test('cancelling a teacher late mark uses a guarded DELETE and logs student and date',async()=>{
 const t=harness();
 const result=await t.api.amendManual(null,{role:'admin',id:9},
  {...t.valid,action:'cancel'});
 assert.equal(result.daily_status,'unmarked');
 assert.match(t.writes[0].sql,/DELETE FROM daily_attendance/);
 assert.match(t.writes[0].sql,/recorded_by=\? AND updated_at=\?/);
 assert.equal(t.audit[1].id,'7_2026-11-13');
});
test('manual late amendments refuse concurrent edits, QR records, and truancy conflicts',async()=>{
 const t=harness(),body={...t.valid,action:'correct',status:'leave'};
 t.setChanged(true);
 await assert.rejects(()=>t.api.amendManual(null,{role:'affairs',id:9},body),/manual_late_changed_reload/);
 t.setChanged(false);t.setActor(77);
 await assert.rejects(()=>t.api.amendManual(null,{role:'affairs',id:9},body),/manual_late_changed_reload/);
 t.setActor(55);t.setUpdated('2026-11-13 09:00:00');
 await assert.rejects(()=>t.api.amendManual(null,{role:'affairs',id:9},body),/manual_late_changed_reload/);
 t.setUpdated(t.valid.expected_updated_at);t.setQr(true);
 await assert.rejects(()=>t.api.amendManual(null,{role:'affairs',id:9},body),/late_qr_requires_qr_edit/);
 t.setQr(false);t.setTruancy(true);
 await assert.rejects(()=>t.api.amendManual(null,{role:'affairs',id:9},body),/late_correction_score_conflict/);
 assert.equal(t.writes.length,0);
});
test('teacher, guardian, and student cannot change the schoolwide late report',async()=>{
 for(const role of ['teacher','guardian','student']){
  const t=harness();
  await assert.rejects(()=>t.api.amendManual(null,{role,id:1},
   {...t.valid,action:'cancel'}),/forbidden/);
  assert.equal(t.writes.length,0);
 }
});
