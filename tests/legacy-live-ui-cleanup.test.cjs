'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),
 {preview}=require('../src/legacy-preview.cjs'),
 {cleanLiveUi,liveCss}=require('../src/legacy-live-ui.cjs'),
 {config,handle}=require('../src/server.cjs');
const root=path.resolve(__dirname,'../legacy-original-web');
function serve(name,mode='live'){
 const result={};
 preview({method:'GET'},{
  writeHead(status,headers){result.status=status;result.headers=headers},
  end(bytes){result.content=String(bytes)}
 },{pathname:'/original-ui/'+name},config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_SECRET:'x'.repeat(64),RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }),()=>({'Content-Security-Policy':"script-src 'self'; img-src 'self' data:"}),
 (_res,status,payload)=>{result.status=status;result.content=JSON.stringify(payload);return true});
 return result;
}
test('live original login page has no LAB bottom status; existing authentication bridge preserved',()=>{
 const output=serve('index.html');
 assert.equal(output.status,200);
 assert.doesNotMatch(output.content,/rd-compat-banner/);
 assert.doesNotMatch(output.content,/ฐานทดสอบ|LAB •/);
 assert.match(output.content,/compat-preview\.js/);
 assert.match(output.content,/type="module" src="\.\/app\.js(?:\?[^"]*)?"/);
 assert.match(serve('index.html','lab').content,/rd-compat-banner/);
});
test('live staff app eliminates pilot-only school import and keeps real functions',()=>{
 const source=serve('app.js');
 assert.equal(source.status,200);
 assert.doesNotMatch(source.content,/createPilotImportPreflight|pilotImportHolder|pilotImportPreflight/);
 assert.doesNotMatch(source.content,/API จัดการนักเรียนยังไม่พร้อมใน Worker/);
 assert.doesNotMatch(source.content,/เมื่อบันทึก “หนีเรียน”|ผลการแจ้งเตือนหนีเรียนล่าสุด|pushFeedback|ยังไม่ส่ง Push ไปยังผู้ปกครอง/);
 assert.match(source.content,/loadScorePolicyLab/);
 assert.match(source.content,/saveAttendance/);
 assert.match(source.content,/ยืนยันบันทึกสถานะหนีเรียนหรือไม่\?/);
 assert.match(source.content,/บันทึกเช็กชื่อสำเร็จ/);
 assert.match(source.content,/async function logout/);
 assert.equal(source.headers['X-RD-Legacy-Recovery'],undefined);
 assert.equal(source.headers['X-RD-App-Policy'],undefined);
 const js=source.content.replace(/^import .*?;\s*$/gm,'');
 assert.doesNotThrow(()=>new Function(js),'all served JS remains syntax-valid');
});
test('live MariaDB client provides real error text, no test prompts or test-only routes leaked',()=>{
 const js=serve('compat-preview.js');
 assert.equal(js.status,200);
 for(const phrase of ['LAB เท่านั้น','ในระบบทดสอบ','ฐานข้อมูลทดสอบ MariaDB',
  'RD_LEGACY_DAILY_WRITE_LAB=1','RD_LEGACY_SCORE_WRITE_LAB=1',
  'RD_LEGACY_ADJUST_WRITE_LAB=1'])assert.ok(!js.content.includes(phrase),phrase);
 assert.match(js.content,/ยังไม่สามารถบันทึกเช็กชื่อรายวันได้/);
 assert.match(js.content,/ไม่สามารถบันทึกคะแนน/);
 assert.match(js.content,/csrf_required/);
 assert.match(js.content,/staffRole/);
 const lab=serve('compat-preview.js','lab');
 assert.match(lab.content,/LAB เท่านั้น/);
});
test('live criteria management is a normal school tool without SQL installation instructions or LAB labels',()=>{
 const js=serve('score-policy-lab.js');
 assert.equal(js.status,200);
 assert.match(js.content,/จัดการเกณฑ์คะแนน/);
 assert.doesNotMatch(js.content,/MariaDB LAB|ใน LAB|พร้อมทดสอบ|ติดตั้ง SQL ตามคู่มือ|LAB ไม่ส่ง Push/);
 assert.match(js.content,/การระงับเกณฑ์ไม่มีผลต่อประวัติคะแนน/);
 assert.doesNotThrow(()=>new Function(js.content.replace(/^export /gm,'')));
});
test('live site describes account-owned device checks as notification controls',()=>{
 const css=serve('compat-preview.css');
 assert.equal(css.status,200);
 assert.doesNotMatch(css.content,/#rdPushDiagnostics/);
 const center=serve('notification-settings.js');
 assert.match(center.content,/id="rdPushDiagnostics"/);
 assert.match(center.content,/id="rdTestPush"/);
 assert.match(center.content,/ตรวจการรับแจ้งเตือนบนอุปกรณ์นี้/);
 assert.doesNotMatch(css.content,/#studentPushTest[^\\n]*display:none/);
 const portal=serve('portal-ui.js');
 assert.match(portal.content,/ตั้งค่าการแจ้งเตือน/);
 assert.match(portal.content,/ตรวจการรับแจ้งเตือน<\/button>/);
 const original=fs.readFileSync(path.join(root,'portal-ui.js'),'utf8');
 assert.match(original,/ส่ง Push ทดสอบ/);
});
test('served LIVE pages and scripts omit test wording',()=>{
 for(const name of [
  'index.html','app.js','compat-preview.js','notification-settings.js',
  'account-push-recovery.js','portal-ui.js','guardian-push.js','student-affairs.js','sw.js'
 ]){
  const output=serve(name);
  assert.equal(output.status,200,name);
  assert.doesNotMatch(output.content,/ทดสอบ|จำลองเส้นทางบันทึก|ยังไม่เปิดใช้งานจริง/,name);
 }
});
test('the standalone shell uses normal copy in LIVE and keeps the LAB labels in LAB',async()=>{
 for(const name of ['app.js','parity.js']){
  for(const mode of ['live','lab']){
   const cfg={mount:'/',env:{RD_OPERATION_MODE:mode}};
   const output={};
   await handle({method:'GET',url:'/'+name,headers:{}},{
    writeHead(status,headers){output.status=status;output.headers=headers},
    end(bytes){output.content=String(bytes)}
   },{cfg});
   assert.equal(output.status,200,name);
   assert.equal(Number(output.headers['Content-Length']),Buffer.byteLength(output.content));
   if(mode==='live'){
    assert.doesNotMatch(output.content,/ทดสอบ|ข้อมูลทดลองบนฐาน LAB|LAB •/,name);
    assert.match(output.content,/ยืนยันนำเข้า|นำเข้า \$\{items.length\} รายการหรือไม่/);
   }else assert.match(output.content,/ทดสอบ/,name);
  }
 }
});
test('live import copy uses MariaDB, no Worker/D1 diagnostics; original modules remain unchanged',()=>{
 const live=serve('unified-import.js');
 assert.equal(live.status,200);
 assert.match(live.content,/ROSTER_PREVIEW_CHUNK=200/);
 assert.match(live.content,/ROSTER_COMMIT_CHUNK=20/);
 assert.doesNotMatch(live.content,/Worker\/D1|Worker Free|Cloudflare D1|Worker Logs/);
 const origin=fs.readFileSync(path.join(root,'unified-import.js'),'utf8');
 assert.match(origin,/ROSTER_COMMIT_CHUNK=1/);
});
test('live public compatibility diagnostics endpoint is unavailable but lab may inspect it',()=>{
 assert.equal(serve('compat-status.json','live').status,404);
 assert.equal(serve('compat-status.json','lab').status,200);
});
