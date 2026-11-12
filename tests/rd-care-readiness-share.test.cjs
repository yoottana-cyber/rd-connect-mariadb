'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Share=require('../src/rd-care-readiness-share.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const report={
 checked_at:'2026-11-12T13:20:33.123Z',
 readiness:'REQUIRES_INVESTIGATION',
 check_summary:{PASS:11,WARN:2,FAIL:1,UNKNOWN:1},
 checks:[
  {id:'ACTIVE_ROSTER',status:'PASS',detail:{
   students:1751,classrooms:48,student_id:99955,full_name:'PRIVATE_CHILD',
   username:'PRIVATE_USER',reason:'PRIVATE_MYSQL_HOST'}},
  {id:'TRUANCY_ATTENDANCE_CONSISTENCY',status:'FAIL',
   detail:{records:2,individual_student_id:9876543}},
  {id:'SCHEMA_CHECKSUM',status:'UNKNOWN',detail:{reason:'read_only_query_failed'}},
  {id:'STUDENT_PERSONAL_DATA',status:'FAIL',detail:{records:991}}
 ]
};
test('copyable audit includes useful counters and safe reasons but excludes all private identity fields',()=>{
 const out=Share.format(report);
 assert.match(out,/RD Care โรงเรียนรัษฎา/);
 assert.match(out,/2026-11-12T13:20:33/);
 assert.match(out,/PASS 11 \/ WARN 2 \/ FAIL 1 \/ UNKNOWN 1/);
 assert.match(out,/ACTIVE_ROSTER \[PASS\] students=1751 classrooms=48/);
 assert.match(out,/TRUANCY_ATTENDANCE_CONSISTENCY \[FAIL\] records=2/);
 assert.match(out,/SCHEMA_CHECKSUM \[UNKNOWN\] reason=read_only_query_failed/);
 assert.doesNotMatch(out,/99955|9876543|PRIVATE_|STUDENT_PERSONAL_DATA|username|full_name|student_id|internal_id/);
 assert.equal(Share.format(report),out,'export is deterministic and does not mutate the response');
});
test('copyable audit rejects invalid report and never reflects free-text from external content',()=>{
 assert.throws(()=>Share.format(null));
 assert.throws(()=>Share.format({checks:null}));
 const unsafe={
  checks:[{id:'ACTIVE_ROSTER',status:'<img src=x>',detail:{
   students:-1,classrooms:12.3,student_id:100,reason:'<script>alert(1)</script>',
   username:'PRIVATE_NAME',records:2}}],
  check_summary:{PASS:'not a number',FAIL:2},
  readiness:'<script>alert(1)</script>',checked_at:'PRIVATE_TIMESTAMP'
 };
 const safe=Share.format(unsafe);
 assert.match(safe,/ACTIVE_ROSTER \[UNKNOWN\] records=2/);
 assert.doesNotMatch(safe,/100|PRIVATE_|script|username|student_id|12\.3|NaN/);
});
function ui(navigatorArg){
 const archive=fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8');
 const served=Live.cleanLiveUi('app.js',archive);
 const begin=served.indexOf(" $('#rdCareReadinessRun')?.addEventListener('click',");
 const end=served.indexOf(" $('#refreshDashboard')?.addEventListener",begin);
 assert.ok(begin>=0&&end>begin);
 const node=tag=>({
  tag,textContent:'',style:{},isConnected:true,disabled:false,children:[],events:{},
  append(...items){this.children.push(...items)},
  addEventListener(name,fn){this.events[name]=fn},
  setAttribute(name,value){this[name]=value},
  select(){this.selected=true}
 });
 const target=node('div'),button=node('button');
 const $=s=>s==='#rdCareReadinessRun'?button:s==='#rdCareReadinessResult'?target:null;
 const api=async path=>{
  assert.equal(path,'/api/admin/rd-care/readiness');
  return report;
 };
 const fn=new Function('$','safeRun','api','state','document','navigator',
  served.slice(begin,end));
 fn($,job=>job(),api,{tab:'dashboard'},{createElement:node},navigatorArg);
 return {target,button};
}
test('Admin health check can copy redacted summary in one click after explicit check',async()=>{
 const calls=[],state=ui({clipboard:{writeText:async value=>calls.push(value)}});
 await state.button.events.click();
 const copy=state.target.children.find(x=>x.tag==='button'&&x.textContent.includes('คัดลอกสรุป'));
 assert.ok(copy);
 assert.equal(calls.length,0,'only copy when requested');
 await copy.events.click();
 assert.equal(calls.length,1);
 assert.match(calls[0],/students=1751/);
 assert.doesNotMatch(calls[0],/PRIVATE_|student_id|99955/);
 assert.equal(copy.textContent,'คัดลอกสรุปผลตรวจแล้ว');
 assert.equal(state.target.children.some(x=>x.tag==='textarea'),false);
});
test('clipboard-unavailable mobile view provides selectable safe text without losing the report',async()=>{
 const state=ui({});
 await state.button.events.click();
 const copy=state.target.children.find(x=>x.tag==='button'&&x.textContent.includes('คัดลอกสรุป'));
 await copy.events.click();
 const textarea=state.target.children.find(x=>x.tag==='textarea');
 assert.ok(textarea);
 assert.equal(textarea.readOnly,true);
 assert.equal(textarea.selected,true);
 assert.match(textarea.value,/TRUANCY_ATTENDANCE_CONSISTENCY \[FAIL\] records=2/);
 assert.doesNotMatch(textarea.value,/PRIVATE_|student_id|99955/);
 assert.match(copy.textContent,/กรุณากดคัดลอก/);
});
