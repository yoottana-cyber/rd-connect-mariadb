'use strict';
// A customized or older school UI source must not make GET student-affairs.js
// return a 500 just because an optional text-based enhancement cannot match.
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const {cleanLiveUi}=require('../src/legacy-live-ui.cjs');
const {preview}=require('../src/legacy-preview.cjs');
const original=fs.readFileSync(path.join(__dirname,
 '../legacy-original-web/student-affairs.js'),'utf8');
const mode={mount:'/web/rd-connect-rebuild-lab',
 env:{RD_OPERATION_MODE:'live',RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1'}};
function jsValid(src){
 const text=src.replace(/^import .*;$/gm,'').replace(/^export /gm,'');
 assert.doesNotThrow(()=>new Function(text));
}
test('original student-affairs.js serves HTTP 200, original data untouched',()=>{
 let status=0,body='';
 const yes=preview({method:'GET'},{
  writeHead(code){status=code},
  end(value){body=String(value)}
 },{pathname:'/original-ui/student-affairs.js'},mode,
  ()=>({'Content-Security-Policy':"script-src 'self'"}),
  ()=>{throw Error('unexpected fallthrough')});
 assert.equal(yes,true);
 assert.equal(status,200);
 assert.match(body,/api\('\/api\/affairs\/behavior\/monitor\/summary'\)/);
 assert.match(body,/id="affairsMonitorRoom"/);
 jsValid(body);
 assert.match(original,/api\('\/api\/affairs\/behavior\/summary\?date=/);
});
test('older school source differing in monitor layout never throws; core APIs remain usable',()=>{
 const variant=original.replace(
  "grade:0,monitorQuery:'',monitorLimit:100,",
  "grade:0,monitorQuery:'',monitorLimit:50,"
 );
 assert.notEqual(variant,original,'source variant must actually differ');
 let served='';
 assert.doesNotThrow(()=>{served=cleanLiveUi('student-affairs.js',variant)});
 assert.match(served,/api\('\/api\/affairs\/behavior\/monitor\/summary'\)/);
 assert.match(served,/api\('\/api\/affairs\/behavior\/monitor\/history\?student_id=/);
 assert.doesNotMatch(served,/id="affairsMonitorRoom"/,
  'do not inject half of optional filter layout into a different source');
 jsValid(served);
});
test('missing old reminder section does not crash the entire staff module',()=>{
 const variant=original.replace(
  '<h3>ตั้งค่าเตือนอัตโนมัติ</h3>',
  '<h3>การแจ้งเตือนจากเวอร์ชันโรงเรียน</h3>'
 );
 assert.notEqual(variant,original);
 let served='';
 assert.doesNotThrow(()=>{served=cleanLiveUi('student-affairs.js',variant)});
 assert.match(served,/การแจ้งเตือนจากเวอร์ชันโรงเรียน/);
 assert.match(served,/api\('\/api\/affairs\/behavior\/monitor\/summary'\)/);
 jsValid(served);
});
test('serving the already adapted script again does not throw',()=>{
 const once=cleanLiveUi('student-affairs.js',original);
 let twice='';
 assert.doesNotThrow(()=>{twice=cleanLiveUi('student-affairs.js',once)});
 assert.equal(twice,once,'the UI adapter should be idempotent');
 jsValid(twice);
});
