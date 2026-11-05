'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {cleanLiveUi}=require('../src/legacy-live-ui.cjs');
const read=name=>fs.readFileSync(path.join(__dirname,'../legacy-original-web',name),'utf8');
const original=read('student-affairs.js');
function validJS(src){
 assert.doesNotThrow(()=>new Function(src.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
}
test('original live score detail never calls unmapped cases API that returned HTTP 501',()=>{
 const result=cleanLiveUi('student-affairs.js',original);
 const originalCase="api('/api/affairs/cases?student_id='+id)";
 assert.ok(original.includes(originalCase),'original score modal awaited unimplemented case history');
 assert.ok(!result.includes(originalCase),'old unsupported cases endpoint must be removed');
 assert.match(result,/const score=await api\('\/api\/behavior\?student_id=/);
 assert.match(result,/RD_AFFAIRS_SCORE_DETAIL_V21/);
 assert.match(result,/await showMonitorDetail\(\)/);
 assert.match(result,/affairsMonitorRetry/);
 assert.equal(cleanLiveUi('student-affairs.js',result),result);
 validJS(result);
});
test('non-identical legacy school UI still drops unmapped cases GET without requiring exact UI strings',()=>{
 const old=original.replace("grade:0,monitorQuery:'',monitorLimit:100,",
  "grade:0,monitorQuery:'',monitorLimit:50,");
 assert.notEqual(old,original);
 const result=cleanLiveUi('student-affairs.js',old);
 assert.ok(!result.includes("api('/api/affairs/cases?student_id='+id)"));
 assert.ok(result.includes("api('/api/behavior?student_id='+id"));
 assert.ok(result.includes('id="affairsMonitorRoom"'),'school UI variants should receive complete independent room filtering');
 assert.doesNotMatch(result,/ยังไม่มีมาตรการภาคทัณฑ์หรือทัณฑ์บน/,'never claim no history when that feature is unavailable');
 validJS(result);
});
test('a previously served script using a newer unsupported history route is normalized',()=>{
 const newPath="api('/api/affairs/behavior/monitor/history?student_id='+id+'&offset='+offset)";
 const oldPath="api('/api/behavior?student_id='+id+'&offset='+offset)";
 const patched=cleanLiveUi('student-affairs.js',original);
 const outdated=patched.replace(oldPath,newPath);
 assert.notEqual(outdated,patched);
 const restored=cleanLiveUi('student-affairs.js',outdated);
 assert.ok(restored.includes(oldPath));
 assert.ok(!restored.includes(newPath));
 validJS(restored);
});
test('original app imports score detail with unique module URL to bypass old browser cache',()=>{
 const app=read('app.js');
 const fresh=cleanLiveUi('app.js',app);
 assert.match(fresh,/from '\.\/student-affairs\.js\?rd_affairs_notice=20261105_v24';/);
 assert.ok(!fresh.includes("from './student-affairs.js';"));
 assert.equal(cleanLiveUi('app.js',fresh),fresh);
 validJS(fresh);
});
test('probation/cases management and score data are not fabricated or changed',()=>{
 const served=cleanLiveUi('student-affairs.js',original);
 assert.match(served,/api\('\/api\/affairs\/cases'/,
  'unrelated cases tab remains unchanged for future implementation');
 assert.match(original,/more\?Promise\.resolve\(null\):api\('\/api\/affairs\/cases\?student_id='/);
 assert.ok(served.includes('more?Promise.resolve(null):Promise.resolve(null)')||
           served.includes('const score=await api('));
 assert.ok(!served.includes('DELETE FROM score_entries'));
});
