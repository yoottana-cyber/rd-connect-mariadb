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
