'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const S=require('../src/service.cjs'),D=require('../src/database.cjs');
const Overview=require('../src/rd-care-portal-alltime.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
test('student lifetime totals use all recorded rows without unbounded data retrieval',async()=>{
 const allow=S.studentAllowed,rows=D.rows,calls=[];
 S.studentAllowed=async(_db,u,sid)=>u.id===21&&sid==='99';
 D.rows=async(_db,sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('FROM daily_attendance'))return [
   {status:'present',total:142},{status:'late',total:6},
   {status:'leave',total:3},{status:'absent',total:4}];
  if(sql.includes('FROM period_attendance'))return [{total:558}];
  if(sql.includes('FROM behavior_incidents'))return [{total:12,truancy:5,warnings:8}];
  throw Error('unrecognized summary SQL');
 };
 try{
  const result=await Overview.overview({}, {id:21,role:'student'},99);
  assert.equal(result.scope,'all_recorded_dates');
  assert.deepEqual(result.daily,{present:142,late:6,leave:3,absent:4,total:155});
  assert.equal(result.period_records,558);
  assert.deepEqual(result.incidents,{total:12,truancy:5,warnings:8});
  assert.equal(calls.length,3);
  assert.ok(calls.every(x=>x.args.length===1&&x.args[0]==='99'));
  assert.ok(calls.every(x=>!/BETWEEN|LIMIT|INSERT|UPDATE|DELETE/i.test(x.sql)));
 }finally{S.studentAllowed=allow;D.rows=rows}
});
test('lifetime API refuses unlinked pupils and non-portal roles before any SQL',async()=>{
 const allow=S.studentAllowed,rows=D.rows;let count=0;
 S.studentAllowed=async()=>false;D.rows=async()=>{count++;return []};
 try{
  await assert.rejects(()=>Overview.overview({}, {id:21,role:'student'},99),{code:'student_link_required'});
  await assert.rejects(()=>Overview.overview({}, {id:2,role:'teacher'},99),{code:'forbidden'});
  assert.equal(count,0);
 }finally{S.studentAllowed=allow;D.rows=rows}
});
test('student V3 replaces the old Home but keeps guardian and history intact',()=>{
 const original=read('legacy-original-web/portal-ui.js');
 const served=Live.cleanLiveUi('portal-ui.js',original);
 assert.match(served,/RD_CARE_STUDENT_DASHBOARD_V3/);
 assert.match(served,/studentDashboardV3=/);
 assert.ok(served.includes('student-dashboard/summary'));
 assert.match(served,/data-v3-form/);
 assert.match(served,/studentV3Markup/);
 assert.ok(served.includes('guardian?'));
 assert.match(served,/data-portal-open="attendance"/);
 assert.match(served,/data-portal-open="behaviorHistory"/);
 assert.ok(served.includes("state.scoreScope==='term'"));
 assert.doesNotMatch(served,/RD_CARE_SEMESTER_STUDENT_HOME_V1/);
 assert.equal(Live.cleanLiveUi('portal-ui.js',served),served);
 assert.doesNotThrow(()=>new Function(served.split('\n').filter(x=>!x.startsWith('import ')).join('\n').replace(/^export /gm,'')));
 assert.doesNotMatch(original,/RD_CARE_STUDENT_DASHBOARD_V3/);
 const css=read('legacy-original-web/portal-mobile.css');
 const updated=require('../src/rd-care-student-dashboard-v3-ui.cjs').patchCss(
  require('../src/rd-care-portal-dashboard-ui.cjs').patchPortalMobileCss(css));
 assert.match(updated,/RD_CARE_STUDENT_DASHBOARD_V3_CSS/);
});
test('all-time route is GET-only and bound to the logged-in portal account',()=>{
 const server=read('src/server.cjs');
 assert.match(server,/uri\.pathname==='\/api\/portal\/all-time'&&req\.method==='GET'/);
 assert.match(server,/\.overview\(db,u,uri\.searchParams\.get\('student_id'\)\)/);
});
