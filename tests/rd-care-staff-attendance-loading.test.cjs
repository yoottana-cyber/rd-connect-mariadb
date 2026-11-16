'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process');
const {preview}=require('../src/legacy-preview.cjs');
const fs=require('node:fs');
const source=require('node:path');
function serve(name,mode='live'){
 const output={status:null,body:'',headers:{}};
 const res={writeHead(status,headers){output.status=status;output.headers=headers;},end(data){output.body=String(data||'');}};
 const cfg={mount:'/web/rd-care',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const uri=new URL('https://school.invalid/original-ui/'+name);
 assert.equal(preview({method:'GET',url:'/web/rd-care/'+name},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; img-src 'self' data:"}),
  (_,status,payload)=>{output.status=status;output.body=JSON.stringify(payload);return true}),true);
 assert.equal(output.status,200);
 return output.body;
}
function syntax(js){
 const run=cp.spawnSync(process.execPath,['--input-type=module','--check'],{input:js,encoding:'utf8'});
 assert.equal(run.status,0,run.stderr||'served module syntax failed');
}
test('staff LIVE attendance reports loading stages and can retry safely after a GET failure',()=>{
 const js=serve('app.js');
 assert.match(js,/RD_CARE_ATTENDANCE_STAGED_V1/);
 assert.match(js,/RD_CARE_ATTENDANCE_LOAD_FAILED/);
 assert.match(js,/กำลังโหลดรายชื่อนักเรียน/);
 assert.match(js,/กำลังโหลดข้อมูลเช็กชื่อที่บันทึกไว้/);
 assert.match(js,/rdAttendanceRetry/);
 assert.match(js,/requestId!==attendanceRequestId\|\|state\.tab!==tab/);
 assert.match(js,/esc\(rdStage\)/);
 assert.match(js,/safeRun\(loadAttendance\)/);
 syntax(js);
});
test('served compat bridge passes AbortSignal for all staff attendance reads',()=>{
 const js=serve('compat-preview.js');
 for(const exact of [
  "upstream('timetable','GET',{signal:init.signal})",
  "upstream('classrooms','GET',{signal:init.signal})",
  "upstream('legacy-preview/advisor-rooms','GET',{signal:init.signal})",
  "upstream('legacy-preview/admin/rooms','GET',{signal:init.signal})",
  "upstream('legacy-preview/history/roster?classroom_id='",
  "encodeURIComponent(date),'GET',{signal:init.signal})",
  "upstream(routeName,'GET',{signal:init.signal})"
 ])assert.ok(js.includes(exact),exact);
 syntax(js);
});
test('student and guardian keep the same separate portal entry, without staff attendance code',()=>{
 for(const role of ['student','guardian']){
  const html=serve('index.html?login='+role);
  assert.match(html,/portal-entry\.js\?rd_build=/);
  assert.doesNotMatch(html,/type="module" src="\.\/app\.js/);
 }
 const entry=serve('portal-entry.js');
 assert.doesNotMatch(entry,/RD_CARE_ATTENDANCE_STAGED_V1/);
 syntax(entry);
});
test('LAB app remains unchanged and original archived staff code is not rewritten',()=>{
 const lab=serve('app.js','lab');
 assert.doesNotMatch(lab,/RD_CARE_ATTENDANCE_STAGED_V1/);
 const original=fs.readFileSync(source.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 assert.doesNotMatch(original,/RD_CARE_ATTENDANCE_STAGED_V1/);
});
