'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/timetable-audit.js'),'utf8');
const served=Live.cleanLiveUi('timetable-audit.js',original);
const compile=s=>new Function('document',s.replace(/^export /gm,'')+'\nreturn createTimetableAudit;');
const item=(id=1)=>({id,teacher_user_id:7,classroom_id:23,day_of_week:1,period:1,
 end_period:2,subject_code:'M101',subject:'คณิตศาสตร์',active:1,
 classroom_label:'ม.1/1',teacher_name:'ครูผู้สอน'});
test('the original timetable auditor UI remains immutable and patched module compiles',()=>{
 assert.notEqual(served,original);
 assert.match(served,/RD_CARE_COMPLETE_TIMETABLE_AUDIT_V1/);
 assert.doesNotMatch(original,/RD_CARE_COMPLETE_TIMETABLE_AUDIT_V1/);
 assert.equal(Live.cleanLiveUi('timetable-audit.js',served),served);
 assert.doesNotThrow(()=>compile(served));
 const app=Live.cleanLiveUi('app.js',
  fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8'));
 assert.match(app,/timetable-audit\.js\?rd_timetable_audit=20261112_v1/);
});
test('admin sees accurate active total and warning when conflict pair is off-screen',async()=>{
 let html='',requests=0;
 const nodes=new Map();
 const document={querySelector(id)=>{
  if(!nodes.has(id))nodes.set(id,{addEventListener(){}});
  return nodes.get(id);
 }};
 const widget=compile(served)(document)({
  api:async()=>{requests++;return {
   read_only:true,items:[item()],
   active_count:3001,truncated:true,
   clashes_complete:true,unshown_conflict_count:1,
   clashes:[{first_id:1,second_id:3001,causes:['teacher'],periods:[1]}]
  }},
  mount:value=>{html=value},safeRun:fn=>Promise.resolve().then(fn)
 });
 await widget.load();
 assert.equal(requests,1);
 assert.match(html,/คู่รายการคาบซ้อน/);
 assert.match(html,/คาบซ้อน 1 คู่/);
 assert.match(html,/>3001<\/strong>/);
 assert.match(html,/รายการนอกส่วนที่แสดง/);
 assert.match(html,/ตรวจคาบซ้อนครอบคลุมรายการที่เปิดใช้งานทั้งหมด/);
});
test('filtered audit with no clash reports clean schedule without inventing missing rows',async()=>{
 let html='';
 const widget=compile(served)({querySelector(){return {addEventListener(){}}}})({
  api:async()=>({items:[item()],active_count:1,truncated:false,
   clashes:[],clashes_complete:true,unshown_conflict_count:0}),
  mount:s=>html=s,safeRun:fn=>fn()
 });
 await widget.load();
 assert.match(html,/ไม่พบคาบซ้อนในตารางสอนที่เปิดใช้งาน/);
 assert.doesNotMatch(html,/รายการนอกส่วนที่แสดง/);
});
