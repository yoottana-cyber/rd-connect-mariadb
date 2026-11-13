'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Student=require('../src/rd-care-student-dashboard-v3.cjs');
const V3=require('../src/rd-care-student-dashboard-v3-ui.cjs');
const AdminUi=require('../src/rd-care-semester-admin-ui.cjs');
const School=require('../src/legacy-school-settings-live.cjs');
const root=path.resolve(__dirname,'..');

test('student dashboard selects active school semester by default and stops at today',()=>{
 const c={now:'2026-11-14',current_available:true,
  current:{academic_year:2569,semester:2,start:'2026-11-01',end:'2027-03-31'},history:[]};
 const result=Student.queryPlan(c);
 assert.equal(result.scope,'current');
 assert.equal(result.range_mode,'full');
 assert.equal(result.academic_year,2569);
 assert.equal(result.semester,2);
 assert.equal(result.from,'2026-11-01');
 assert.equal(result.to,'2026-11-14');
});
test('student dashboard never falls back to all years when current term is unconfigured',()=>{
 const missing=Student.queryPlan({now:'2026-11-14',current_available:false,current:null,history:[]});
 assert.equal(missing.scope,'current');
 assert.equal(missing.available,false);
 assert.equal(missing.reason,'semester_dates_not_configured');
});
test('school settings validate actual date ranges before storing active term',()=>{
 const good={...School.defaults(),academic_year:2569,semester:2,
  semester_start_date:'2026-11-01',semester_end_date:'2027-03-31'};
 assert.equal(School.validate(good).semester,2);
 assert.throws(()=>School.validate({...good,semester_end_date:'2028-02-01'}),/invalid_semester_date_range/);
});
test('admin uses existing school settings to display and edit the current term',()=>{
 const src=fs.readFileSync(path.join(root,'legacy-original-web/school-settings.js'),'utf8');
 const output=AdminUi.patch(src);
 assert.match(output,/RD_CARE_CURRENT_SEMESTER_ADMIN_V2/);
 assert.match(output,/ปีการศึกษาและภาคเรียนปัจจุบัน/);
 assert.match(output,/schoolSetting_academic_year/);
 assert.match(output,/schoolSettingsForm/);
 assert.equal(AdminUi.patch(output),output);
});
test('student V3 initial filter is current term and full semester, not today',()=>{
 const src=fs.readFileSync(path.join(root,'legacy-original-web/portal-ui.js'),'utf8');
 const output=V3.patch(src);
 assert.match(output,/RD_CARE_STUDENT_DASHBOARD_V3/);
 assert.match(output,/state.studentDashboardV3=\{scope:'current'/);
 assert.match(output,/range_mode:'full'/);
 assert.match(output,/rd-v3-current-term/);
});
