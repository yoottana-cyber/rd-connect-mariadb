'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const Preview=require('../src/legacy-preview.cjs');
const Guard=require('../src/rd-care-score-history-ui.cjs');
const original=name=>fs.readFileSync(path.resolve(__dirname,'../legacy-original-web',name),'utf8');
const strip=code=>code.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'');

test('LIVE score popup warns about malformed totals and uncertain historical dates, idempotently',()=>{
 const archived=original('score-history-popup.js');
 const html=Live.cleanLiveUi('score-history-popup.js',archived);
 assert.match(html,/RD_CARE_SCORE_HISTORY_INTEGRITY_V1/);
 assert.match(html,/scores\.score_integrity_issue/);
 assert.match(html,/scores\.history_details_partial/);
 assert.match(html,/ความผิดคงเหลือ/);
 assert.match(html,/กรุณาตรวจสอบประวัติกับฝ่ายกิจการนักเรียน/);
 assert.match(html,/วันของบางรายการอาจเป็นวันที่บันทึกเข้าระบบ/);
 assert.equal(Guard.patchPopup(html),html);
 assert.equal(Live.cleanLiveUi('score-history-popup.js',html),html);
 assert.doesNotThrow(()=>new Function(strip(html)));
 assert.doesNotMatch(archived,/RD_CARE_SCORE_HISTORY_INTEGRITY_V1/);
 assert.match(html,/ยกเลิกรายการและคำนวณยอดคะแนนใหม่แล้ว/);
});
test('student/guardian score history is unchanged by staff popup warning patch',()=>{
 const src=original('portal-ui.js');
 const clean=Live.cleanLiveUi('portal-ui.js',src);
 assert.match(clean,/RD_CARE_PORTAL_DASHBOARD_V2/);
 assert.doesNotMatch(clean,/RD_CARE_SCORE_HISTORY_INTEGRITY_V1/);
});
test('live static server serves patched score popup from the unchanged RAR bundle',()=>{
 const cfg={mount:'/web/rd-connect-rebuild-lab',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'
 }};
 let status=0,body='';
 Preview.preview({method:'GET'},{writeHead(n){status=n},end(bytes){body=String(bytes||'')}},
  {pathname:'/original-ui/score-history-popup.js'},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  ()=>{throw Error('unexpected')});
 assert.equal(status,200);
 assert.match(body,/RD_CARE_SCORE_HISTORY_INTEGRITY_V1/);
 assert.doesNotThrow(()=>new Function(strip(body)));
});
test('deducted conduct remains a negative score; only zero-point warnings are labeled warning-only',()=>{
 const patched=Preview.patchScoreHistoryUi(original('score-history.js'));
 assert.equal(patched.enabled,true);
 const table=new Function(strip(patched.text)+'\nreturn scoreHistoryTables;')();
 const html=table({items:[
  {id:'1',score_type:'conduct',points:-10,reason:'ความผิด',created_at:'2026-11-10 08:00:00',warning_no:3,
   action_name:'ความผิด',record_date:'2026-11-10',can_delete:0},
  {id:'warning-2',score_type:'conduct',points:0,reason:'ตักเตือน',created_at:'2026-11-10 08:02:00',warning_no:2,
   action_name:'ตักเตือน',record_date:'2026-11-10',can_delete:0}
 ],mode:'behavior',esc:x=>String(x)});
 assert.match(html,/-10/);
 assert.match(html,/0 \(ตักเตือน\)/);
 assert.match(html,/ตักเตือนครั้งที่ 2/);
 assert.doesNotMatch(html,/ตักเตือนครั้งที่ 3/);
});
