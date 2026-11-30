
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const original=read('legacy-original-web/app.js');
const service=read('src/service.cjs');
const preview=read('src/legacy-preview.cjs');
const nav=require('../src/rd-care-navigation-categories.cjs');
const pilot=require('../src/rd-care-face-pilot-adapter.cjs');
const Guard=require('../src/rd-care-navigation-guard.cjs');
const Dashboard=require('../src/rd-care-dashboard-ui.cjs');
const copy=require('../src/rd-care-admin-attendance-label.cjs');
test('Admin daily attendance permission exists already without expanding regular teachers',()=>{
 assert.ok(service.includes("if(u.role==='admin')return rooms(db,u);"));
 assert.ok(service.includes("if(u.role==='admin')return true;"));
 assert.ok(service.includes("if(!['teacher','affairs'].includes(u.role))throw C.err(403,'forbidden');"));
 assert.ok(original.includes("!['teacher','staff'].includes(state.user?.role)"));
});
test('V3 admin daily page labels existing all-room access correctly',()=>{
 const patched=copy.patch('app.js',original);
 assert.ok(patched.includes('RD_CARE_ADMIN_DAILY_ATTENDANCE_LABEL_V1'));
 assert.ok(patched.includes("state.user?.role==='admin'?'สำหรับผู้ดูแลระบบ • เลือกห้องเช็กชื่อได้ทุกห้อง'"));
 assert.ok(patched.includes("state.user?.role==='admin'?'ห้องเรียนทั้งหมด'"));
 assert.ok(patched.includes('confirmAttendanceExit()'));
 assert.equal(copy.patch('app.js',patched),patched);
 assert.equal(copy.patch('portal-entry.js',original),original);
 assert.ok(preview.includes("require('./rd-care-admin-attendance-label.cjs')"));
});
test('V3 pilot is admin-protected and positioned immediately after daily attendance',()=>{
 const guarded=Guard.patchStaffNavigation(Dashboard.patchDashboard(original));
 const patched=pilot.patch('app.js',guarded,'admin');
 assert.ok(patched.includes('RD_CARE_FACE_CAMERA_PILOT_V1'));
 assert.ok(patched.includes("if(!(state.user?.role==='admin'))"));
 assert.ok(patched.includes("requested==='facePilot'"));
 assert.ok(patched.includes("if(tab==='facePilot')return (state.user?.role==='admin')"));
 const group=nav.GROUPS.find(g=>g.id==='attendance');
 assert.deepEqual(group.pages.slice(0,2),['attendance','facePilot']);
 assert.equal(nav.GROUPS.filter(g=>g.pages.includes('facePilot')).length,1);
 assert.equal(pilot.patch('app.js',patched,'admin'),patched);
});
test('V3 pilot environment gate preserves deliberate OFF setting',()=>{
 assert.ok(preview.includes("if(value===undefined||value==='')return 'admin';"));
 assert.ok(preview.includes("if(value==='1')return 'all';"));
 assert.ok(preview.includes("return 'off'; // unknown values fail closed"));
 assert.ok(preview.includes("facePilotMode(cfg.env)!=='off'"));
});
