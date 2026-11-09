'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const D=require('../src/database.cjs');
const F=require('../src/legacy-read-features.cjs'),UI=require('../src/legacy-live-ui.cjs');
test('read-only school score monitor surfaces over-adjusted balances rather than hiding them behind zero',async()=>{
 const original=D.rows,calls=[];
 D.rows=async(_db,sql,args=[])=>{
  calls.push({sql,args});
  return [
   {student_id:31,student_no:'31',good_total:'8',behavior_deducted:'5',
    behavior_adjusted:'10',behavior_remaining:'0',events:'2'},
   {student_id:32,student_no:'32',good_total:'3',behavior_deducted:'12',
    behavior_adjusted:'6',behavior_remaining:'6',events:'1'}
  ];
 };
 try{
  const result=await F.monitoringSummary({},{id:8,role:'affairs'});
  assert.equal(result.read_only,true);
  assert.equal(result.items[0].score_integrity_issue,true);
  assert.equal(result.items[1].score_integrity_issue,false);
  assert.equal(result.score_integrity_alerts,1);
  assert.equal(result.items[0].behavior_remaining,0,
   'published rounded balance remains stable for original consumers');
  assert.ok(calls.every(({sql})=>sql.startsWith('SELECT ')));
  await assert.rejects(()=>F.monitoringSummary({},{id:18,role:'guardian'}),
   {status:403,code:'forbidden'});
 }finally{D.rows=original}
});
test('score monitoring card warns staff, uses no extra SQL and preserves original immutable file',()=>{
 const root=path.resolve(__dirname,'../legacy-original-web/teacher-score-monitor.js');
 const original=fs.readFileSync(root,'utf8');
 const patched=UI.cleanLiveUi('teacher-score-monitor.js',original);
 assert.match(patched,/RD_SCORE_INTEGRITY_MONITOR_V1/);
 assert.match(patched,/score_integrity_issue/);
 assert.match(patched,/role="alert"/);
 assert.match(patched,/จะไม่แก้ไขคะแนนโดยอัตโนมัติ/);
 assert.equal(UI.cleanLiveUi('teacher-score-monitor.js',patched),patched);
 assert.doesNotMatch(original,/RD_SCORE_INTEGRITY_MONITOR_V1/);
 assert.doesNotThrow(()=>new Function(patched.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
});
test('schoolwide score monitor alert requires selected rows with actual imbalance',()=>{
 const root=path.resolve(__dirname,'../legacy-original-web/teacher-score-monitor.js');
 const source=UI.cleanLiveUi('teacher-score-monitor.js',fs.readFileSync(root,'utf8'));
 assert.match(source,/bySelection\.some\(row=>Boolean\(row.score_integrity_issue\)\)/);
 assert.match(source,/score-monitor-notice/);
 assert.doesNotMatch(source,/INSERT INTO score_entries|UPDATE score_entries/);
});
