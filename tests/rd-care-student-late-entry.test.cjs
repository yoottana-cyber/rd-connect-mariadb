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
