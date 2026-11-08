'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const ROOT=path.resolve(__dirname,'../legacy-original-web');
const original=fs.readFileSync(path.join(ROOT,'app.js'),'utf8');
const descriptions=fs.readFileSync(path.join(ROOT,'navigation-ui.js'),'utf8');
const rendered=Live.cleanLiveUi('app.js',original);
function menuIds(code){
 const start=code.indexOf('const navs='),end=code.indexOf('const sidebar=',start);
 assert.ok(start>0&&end>start);
 const nav=code.slice(start,end);
 return [...new Set([...nav.matchAll(/\['([a-zA-Z]+)','[^']*','[^']*'\]/g)].map(m=>m[1])
  .filter(key=>new RegExp('(?:^|\\W)'+key+':').test(descriptions)))];
}
test('each original role-visible main menu still has a real page switch handler',()=>{
 const ids=menuIds(rendered);
 assert.ok(ids.length>=22,'expected original navigation menu set');
 const start=rendered.indexOf('async function showTab(tab'),end=rendered.indexOf('async function loadDashboard()',start);
 const router=rendered.slice(start,end);
 assert.ok(end>start);
 for(const id of ids){
  const direct=router.includes("tab==='"+id+"'");
  const included=router.includes("'"+id+"'")&&router.includes('.includes(tab)');
  assert.ok(direct||included,'visible menu missing routing branch: '+id);
 }
 assert.ok(ids.includes('adminStudents'));
 assert.ok(ids.includes('studentAffairs'));
 assert.ok(ids.includes('portalGuardianLinks'));
 assert.ok(ids.includes('timetableAudit'));
 assert.ok(ids.includes('termSnapshots'));
 assert.ok(router.includes("tab==='notifications'"),'notification route must remain reachable');
});
test('Admin classroom history fallback does not mutate the immutable RAR source or remove other menu routes',()=>{
 assert.ok(!original.includes('RD_STUDENT_HISTORY_FALLBACK_V56'));
 assert.match(rendered,/RD_STUDENT_HISTORY_FALLBACK_V56/);
 assert.deepEqual(menuIds(rendered).filter(id=>id!=='notifications'),menuIds(original));
 assert.ok(menuIds(rendered).includes('notifications'),'Live notification menu stays visible');
 assert.ok(rendered.includes("plansUnavailable?'hidden'"));
 assert.ok(rendered.includes("api('/api/admin/enrollments?student_id='+id)"));
 assert.ok(rendered.includes("if(tab==='late')return lateGate.load({noticeId:null});"));
});
