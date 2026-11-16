'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const probe=require('../src/rd-care-student-ui-runtime-check.cjs');
const Preview=require('../src/legacy-preview.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const Branding=require('../src/rd-care-branding.cjs');
test('V3 deployment indicator verifies the LIVE served module, not a file alone',()=>{
 const raw=fs.readFileSync(path.join(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const served=Branding.branding('portal-ui.js',
  Live.cleanLiveUi('portal-ui.js',Preview.patchPortalUi(raw).text));
 assert.deepEqual(probe.inspectText(served),{
  student_dashboard:'v3',student_dashboard_rendered:true,
  guardian_dashboard:'v3',guardian_dashboard_rendered:true,
  portal_ui_status:'ready'
 });
 const runtime=probe.inspectRuntime();
 const observed=probe.inspectText(served);
 for(const key of Object.keys(observed)){
  assert.equal(runtime[key],observed[key],'LIVE runtime mismatch: '+key);
 }
 // Runtime may expose additional independent feature signals for semesters
 // and affairs reporting; these do not weaken the student/guardian V3 check.
});
test('runtime probe never accepts an old or partially adapted portal',()=>{
 for(const source of [
  '', 'const MODULE = "rd-care-student-dashboard-v3-ui.cjs";',
  '/* RD_CARE_STUDENT_DASHBOARD_V3 */',
  'data-student-dashboard="v3"'
 ]){
  assert.deepEqual(probe.inspectText(source),{
   student_dashboard:'legacy',student_dashboard_rendered:false,
   guardian_dashboard:'legacy',guardian_dashboard_rendered:false,
   portal_ui_status:'renderer_not_applied'
  });
 }
});
test('student V3 does not falsely claim guardian V3 without the guardian renderer',()=>{
 const raw=fs.readFileSync(path.join(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const served=Branding.branding('portal-ui.js',
  Live.cleanLiveUi('portal-ui.js',Preview.patchPortalUi(raw).text));
 const withoutGuardian=served.replace('function guardianV3Markup()',
  'function retiredGuardianMarkup()');
 assert.deepEqual(probe.inspectText(withoutGuardian),{
  student_dashboard:'v3',student_dashboard_rendered:true,
  guardian_dashboard:'legacy',guardian_dashboard_rendered:false,
  portal_ui_status:'ready'
 });
});
test('the public UI status is read-only and never reports V3 from file existence',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const route=server.slice(server.indexOf("if(uri.pathname==='/api/ui-build'"),
  server.indexOf("if(uri.pathname==='/api/auth/login'"));
 assert.ok(route.includes('inspectRuntime()'));
 assert.ok(route.includes('student_dashboard_rendered'));
 assert.ok(!route.includes('existsSync('));
 assert.ok(!route.includes('student_id'));
});
