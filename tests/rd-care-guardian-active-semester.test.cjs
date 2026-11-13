'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const StudentUI=require('../src/rd-care-student-dashboard-v3-ui.cjs');
const AdminUI=require('../src/rd-care-semester-admin-ui.cjs');
const Dashboard=require('../src/rd-care-student-dashboard-v3.cjs');

test('student and guardian dashboards automatically request current full semester',()=>{
 const output=StudentUI.patch(read('legacy-original-web/portal-ui.js'));
 assert.match(output,/state\.studentDashboardV3=\{scope:'current'/);
 assert.match(output,/range_mode:'full'/);
 assert.match(output,/\['student','guardian'\]\.includes\(state\.account\?\.role\)&&state\.studentId/);
 assert.match(output,/void studentV3Load\(\)/);
 assert.match(output,/guardian\?guardianV3Markup\(\):studentV3Markup\(\)/);
 assert.equal(StudentUI.patch(output),output,'idempotent');
 const plan=Dashboard.queryPlan({now:'2026-11-14',current_available:true,
  current:{academic_year:2569,semester:2,start:'2026-10-28',end:'2027-03-31'},history:[]});
 assert.equal(plan.scope,'current');
 assert.equal(plan.range_mode,'full');
 assert.equal(plan.from,'2026-10-28');
 assert.equal(plan.to,'2026-11-14');
});

test('guardian V3 keeps child selector, notifications and guardian-only shortcuts',()=>{
 const output=StudentUI.patch(read('legacy-original-web/portal-ui.js'));
 const start=output.indexOf('function studentV3Markup(){');
 const end=output.indexOf(' function renderDashboard(){',start);
 assert.ok(start>0&&end>start,'home helper source installed');
 const guardian={role:'guardian',id:12,display_name:'ผู้ปกครอง'};
 const state={account:guardian,studentId:8,view:'home',
  children:[{id:8,full_name:'ผู้เรียน 1',student_no:'1234',classroom_label:'ม.1/1'},
   {id:9,full_name:'ผู้เรียน 2',student_no:'1235',classroom_label:'ม.1/2'}],
  focus:{kind:'late',school_date:'2026-11-13',arrived_at:'08:12',full_name:'ผู้เรียน 1',classroom_label:'ม.1/1'},
  focusUnavailable:false,messageUnread:0,
  studentDashboardV3:{scope:'current',academic_year:'2569',semester:'',range_mode:'full',studentId:'8',accountId:'12',
   result:{student_id:8,available:true,options:{academic_years:[2569],semesters:[{academic_year:2569,semester:2,is_current:true}]},
    selection:{scope:'current',from:'2026-10-28',to:'2026-11-14'},
    daily:{present:9,late:2,leave:1,absent:0,total:12},period_records:30,
    incidents:{total:2,truancy:1,warnings:0},scores:{behavior_deducted:10,behavior_adjusted:0,behavior_remaining:10,good_total:5},recent:[]}}
 };
 const make=new Function('state','esc','portalDate','statusLabel','today',
  output.slice(start,end)+';return guardianV3Markup;');
 const html=make(state,v=>String(v??''),v=>String(v),v=>String(v),()=>'2026-11-14')();
 assert.match(html,/rd-v3-child-picker/);
 assert.match(html,/ผู้เรียน 2/);
 assert.match(html,/pushNoticeFocus/);
 assert.match(html,/data-portal-open="truancyHistory"/);
 assert.match(html,/data-portal-open="alerts"/);
 assert.doesNotMatch(html,/data-portal-open="late"/);
 assert.doesNotMatch(html,/data-portal-open="messages"/);
 assert.match(html,/ภาคเรียนที่ 2 \/ 2569/);
});

test('academic management is accessible from existing admin settings',()=>{
 const output=AdminUI.patch(read('legacy-original-web/school-settings.js'));
 assert.match(output,/RD_CARE_SEMESTER_MANAGEMENT_V3/);
 assert.match(output,/data-semester-edit/);
 assert.match(output,/data-semester-activate/);
 assert.match(output,/api\/admin\/semester-history\/activate/);
 assert.match(output,/schoolSettingsForm/);
 assert.equal(AdminUI.patch(output),output);
});
