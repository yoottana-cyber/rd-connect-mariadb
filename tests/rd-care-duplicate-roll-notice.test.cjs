'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process');
const {preview}=require('../src/legacy-preview.cjs');
function served(name,mode='live'){
 const output={status:null,body:'',headers:{}};
 const res={writeHead(status,headers){output.status=status;output.headers=headers},end(body){output.body=String(body||'')}};
 const cfg={mount:'/web/rd-care',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const uri=new URL('https://school.invalid/original-ui/'+name);
 assert.equal(preview({method:'GET',url:'/web/rd-care/'+name},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; img-src 'self' data:"}),
  (_,status,body)=>{output.status=status;output.body=JSON.stringify(body);return true}),true);
 assert.equal(output.status,200);return output.body;
}
function conflictNoticeFor(rows,source='student_enrollments'){
 const js=served('app.js'),start=js.indexOf(' // RD_CARE_DUPLICATE_ROLL_NOTICE_V1');
 const end=js.indexOf(' const students=state.students.map(s=>',start);
 assert.ok(start>=0&&end>start,'LIVE staff app must render duplicate roll notice');
 const code=js.slice(start,end);
 const build=new Function('state',code+'\nreturn {duplicates:rdRepeatedRolls,notice:rdRollConflictNotice};');
 return build({students:rows,rosterInfo:{source}});
}
test('LIVE teacher screen flags duplicate historical classroom roll numbers without changing the roster',()=>{
 const rows=[{id:11,student_no:'19458',roll_no:1},{id:13,student_no:'19460',roll_no:1},
  {id:12,student_no:'19459',roll_no:2},{id:14,student_no:'19461',roll_no:2},{id:15,student_no:'19462',roll_no:5}];
 const snapshot=JSON.stringify(rows);
 const result=conflictNoticeFor(rows);
 assert.deepEqual(result.duplicates,[[1,2],[2,2]]);
 assert.match(result.notice,/เลขที่ 1 \(2 คน\)/);
 assert.match(result.notice,/เลขที่ 2 \(2 คน\)/);
 assert.match(result.notice,/ทะเบียนย้อนหลัง/);
 assert.equal(JSON.stringify(rows),snapshot,'read-only notice cannot reassign student numbers');
});
test('today and historical view are distinguished, clean roster has no warning',()=>{
 const ok=conflictNoticeFor([{id:1,roll_no:1},{id:2,roll_no:2}]);
 assert.equal(ok.notice,'');
 const now=conflictNoticeFor([{id:1,roll_no:1},{id:2,roll_no:1}],'current');
 assert.match(now.notice,/ทะเบียนปัจจุบัน/);
});
test('the LIVE app syntax remains valid; labels do not replace pupil IDs or persisted statuses',()=>{
 const js=served('app.js');
 const check=cp.spawnSync(process.execPath,['--input-type=module','--check'],{input:js,encoding:'utf8'});
 assert.equal(check.status,0,check.stderr);
 assert.match(js,/data-student=\\?"\$\{s\.id\}/);
 assert.match(js,/RD_CARE_DUPLICATE_ROLL_NOTICE_V1/);
 assert.match(js,/\$\{rdRollConflictNotice\}/);
 assert.ok(!served('app.js','lab').includes('RD_CARE_DUPLICATE_ROLL_NOTICE_V1'));
 assert.ok(!served('portal-entry.js').includes('RD_CARE_DUPLICATE_ROLL_NOTICE_V1'));
});
