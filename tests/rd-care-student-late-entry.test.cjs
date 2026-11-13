'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
const served=Live.cleanLiveUi('portal-ui.js',original);
test('student login no longer advertises pre-QR late request with no working API',()=>{
 assert.match(original,/id="studentLateEntry"/);
 assert.match(original,/onLegacyLateReport/);
 assert.doesNotMatch(served,/id="studentLateEntry"/);
 assert.doesNotMatch(served,/select\('#studentLateEntry'\)\?\.addEventListener/);
 assert.match(served,/นักเรียนที่มาสายให้สแกน QR ณ จุดลงชื่อมาสายของโรงเรียน/);
 assert.match(served,/lateQrToken/,'the supported QR flow is retained');
 assert.equal(Live.cleanLiveUi('portal-ui.js',served),served);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
});


test('student/guardian login copy no longer falsely requires a first-login password change',()=>{
 assert.match(original,/ต้องเปลี่ยนรหัสผ่านชั่วคราวในการเข้าใช้ครั้งแรก/);
 assert.doesNotMatch(served,/ต้องเปลี่ยนรหัสผ่านชั่วคราวในการเข้าใช้ครั้งแรก/);
 assert.match(served,/สามารถเปลี่ยนรหัสผ่านภายหลังได้ในเมนูบัญชี/);
});


test('served LIVE portal QR file picker never dereferences input before initialization',()=>{
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const served=Live.cleanLiveUi('portal-ui.js',original);
 assert.match(original,/const input=event\.currentTarget,file=input\.files\?\.\[0\]/);
 assert.doesNotMatch(served,/const input=event\.currentTarget,file=input\.files\?\.\[0\]/);
 assert.match(served,/const input=event\.currentTarget,file=event\.currentTarget\.files\?\.\[0\]/);
 assert.doesNotMatch(served,/panel\.hidden=true;\s*message\(lateCameraError\(error\),true\)/);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
});
test('student QR screen has a scoped small-phone layout, readable header and file chooser',()=>{
 const {patchPortalMobileCss}=require('../src/rd-care-portal-dashboard-ui.cjs');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-mobile.css'),'utf8');
 const applied=patchPortalMobileCss(original);
 assert.match(applied,/RD_CARE_LATE_QR_MOBILE_LAYOUT_V1/);
 assert.match(applied,/\.rd-portal-qr-upload input\[type=file\]/);
 assert.match(applied,/\.rd-portal-school strong\{white-space:normal;overflow-wrap:anywhere\}/);
 assert.match(applied,/\.rd-portal-bottom button>span:last-child/);
 assert.equal(patchPortalMobileCss(applied),applied);
 const css=fs.readFileSync(path.resolve(__dirname,'../src/legacy-professional-ui.css'),'utf8');
 assert.match(css,/RD_CARE_LATE_STATION_MOBILE_V1/);
 assert.match(css,/\.rd-shell \.late-qr-layout\{grid-template-columns:minmax\(0,1fr\)\}/);
 const branding=require('../src/rd-care-branding.cjs');
 const html=branding.branding('index.html','<link rel="stylesheet" href="./portal-mobile.css">');
 assert.match(html,/portal-mobile\.css\?rd_dashboard=20261113_qr_v1/);
});
test('portal QR informs unlinked students what to fix without weakening the gate',()=>{
 const bridge=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 assert.match(bridge,/student_account_missing:'บัญชีนักเรียนนี้ยังไม่ได้เชื่อมกับทะเบียนนักเรียน/);
 assert.match(bridge,/body\.token!=='gate'/);
});


test('LIVE student scan handles a valid QR even if view changes during camera decode',()=>{
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const served=Live.cleanLiveUi('portal-ui.js',original);
 assert.doesNotMatch(served,/state\.account\?\.role!=='student'\|\|state\.view!=='late'\)return/);
 assert.match(served,/acceptLateQr\('gate'\);state\.view='late';renderDashboard\(\)/);
 assert.match(served,/studentLateQrForm.*scrollIntoView/);
 assert.match(served,/studentLateQrForm button\[type/);
 assert.match(served,/rd-portal-qr-verified/);
 assert.match(served,/onReady:\(\)=>/);
 assert.match(served,/onDecodeFailure:\(\)=>/);
 assert.match(served,/ตัวอ่าน QR ภายในแอปมีปัญหา/);
 assert.match(served,/กล้องพร้อมแล้ว กำลังอ่าน QR ของโรงเรียน/);
 assert.match(served,/student-late-qr-scanner\.js\?rd_late_scan=20261113_v3/);
 const app=Live.cleanLiveUi('app.js',fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8'));
 assert.match(app,/portal-ui\.js\?rd_late_qr=20261113_v3/);
});
test('scanner camera callback has an explicit ready status before student confirms',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/student-late-qr-scanner.js'),'utf8');
 const served=Live.cleanLiveUi('student-late-qr-scanner.js',source);
 assert.match(served,/onReady=\(\)=>\{\}/);
 assert.match(served,/if\(current===generation\)onReady\(\)/);
 assert.match(served,/onDecodeError:error=>/);
 assert.match(served,/no qr code found/i);
 const factory=new Function(served.replace(/^export /gm,'')+';return createStudentLateQrScanner')();
 let detected=0,ready=0,invalid=0,destroyed=0,decoderFailures=0;
 class Camera{
  constructor(_video,callback,options){this.callback=callback;this.options=options;Camera.instance=this}
  async start(){}
  destroy(){destroyed++}
  static async scanImage(){return {data:'https://ratsada.ac.th/web/rd-connect-rebuild-lab/?late_qr=gate'}}
 }
 const scanner=factory({
  onDetected:()=>detected++,onInvalid:()=>invalid++,onReady:()=>ready++,
  onDecodeFailure:()=>decoderFailures++,
  loadScanner:async()=>Camera,origin:()=> 'https://ratsada.ac.th/web/rd-connect-rebuild-lab/?login=student'
 });
 await scanner.start({});
 assert.equal(ready,1);
 Camera.instance.options.onDecodeError(new Error('No QR code found'));
 assert.equal(decoderFailures,0);
 Camera.instance.options.onDecodeError(new Error('SecurityError: Failed to construct Worker'));
 Camera.instance.options.onDecodeError(new Error('SecurityError: Failed to construct Worker'));
 assert.equal(decoderFailures,1);
 Camera.instance.callback({data:'https://evil.example/?late_qr=gate'});
 assert.equal(invalid,1);assert.equal(detected,0);
 Camera.instance.callback({data:'https://ratsada.ac.th/web/rd-connect-rebuild-lab/?late_qr=gate'});
 assert.equal(detected,1);assert.equal(destroyed,1);
 await scanner.scanFile(new Blob(['img']));
 assert.equal(detected,2);
});
