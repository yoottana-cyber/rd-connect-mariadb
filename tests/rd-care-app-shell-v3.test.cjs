'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base=path.resolve(__dirname,'..');
const raw=fs.readFileSync(path.join(base,'legacy-original-web/app.js'),'utf8');
const dashboard=require('../src/rd-care-dashboard-ui.cjs');
const v3=require('../src/rd-care-app-shell-v3.cjs');
const preview=fs.readFileSync(path.join(base,'src/legacy-preview.cjs'),'utf8');

test('V3 transforms real served staff shell exactly once without changing role-filtered menu IDs',()=>{
 const source=dashboard.patchDashboard(raw);
 assert.match(source,/RD_CARE_DASHBOARD_V1/);
 for(const pair of v3.PAIRS){
  const anchor=pair[0];
  assert.equal(source.split(anchor).length,2,'expected guarded anchor: '+anchor.slice(0,45));
 }
 const next=v3.patch(source);
 assert.match(next,/RD_CARE_APP_SHELL_V3/);
 assert.match(next,/class="shell rd-shell rd-v3-app" data-rd-ui="v3"/);
 assert.match(next,/id="rdSidebarNav"/);
 assert.match(next,/id="rdWorkspace"/);
 assert.match(next,/rd-v3-dashboard-grid/);
 assert.match(next,/rd-v3-dashboard-aside/);
 assert.match(next,/rd-v3-kpis/);
 assert.equal(v3.patch(next),next);
 for(const route of ['attendance','periodAttendance','advisorCenter','alerts']){
  assert.ok(next.includes("['"+route+"'"),'existing authorized menu must remain: '+route);
 }
 assert.doesNotMatch(raw,/RD_CARE_APP_SHELL_V3/);
 assert.equal((next.match(/id="rdWorkspace"/g)||[]).length,1);
 assert.equal((next.match(/id="rdSidebarNav"/g)||[]).length,1);
});
test('V3 accepts the real earlier Tailwind staff shell without dropping its classes',()=>{
 const source=dashboard.patchDashboard(raw);
 const prior=require('../src/rd-care-tailwind-shell.cjs').patch('app.js',source);
 assert.match(prior,/RD_CARE_TAILWIND_SHELL_V2/);
 assert.match(prior,/class="shell rd-shell rd-tw-polished tw:font-sarabun tw:min-w-0"/);
 const actual=v3.patch(prior);
 assert.match(actual,/RD_CARE_APP_SHELL_V3/);
 assert.match(actual,/class="shell rd-shell rd-v3-app rd-tw-polished tw:font-sarabun tw:min-w-0" data-rd-ui="v3"/);
 assert.match(actual,/class="rd-workspace rd-v3-content" id="rdWorkspace"/);
 assert.equal(v3.patch(actual),actual);
 const extra=prior.replace('<div class="rd-workspace">','<div class="rd-workspace tw:!min-w-0">');
 const adapted=v3.patch(extra);
 assert.match(adapted,/class="rd-workspace rd-v3-content tw:!min-w-0" id="rdWorkspace"/);
 const duplicate=extra.replace('<main class="shell rd-shell rd-tw-polished',
  '<main class="shell rd-shell rd-tw-polished').replace('const state=',
  'const rdDuplicated="<main class=\\"shell rd-shell fake\\">";\nconst state=');
 assert.equal(v3.patch(duplicate),duplicate,'ambiguous shell variants must not partially patch');
});
test('V3 bridge fails closed if a served template anchor changes',()=>{
 const source=dashboard.patchDashboard(raw);
 const broken=source.replace('<div class="rd-workspace">','<div class="changed-workspace">');
 assert.equal(v3.patch(broken),broken);
 assert.equal(v3.patch('unrelated source'),'unrelated source');
});
test('V3 assets require a LIVE env flag and staff safe UI still bypasses the new skin',()=>{
 assert.match(preview,/RD_CARE_UI_VERSION==='v3'/);
 assert.match(preview,/const v3=live&&!portalRoute&&!staffSafe&&/);
 assert.match(preview,/const staffSafe=live&&!portalRoute&&/);
 assert.match(preview,/get\('rd_safe'\)==='1'/);
 assert.match(preview,/if\(v3\)output=output\.replace\('<html'/);
 for(const name of ['app-shell-v3.css','dashboard-v3.css','components-v3.css','mobile-v3.css','ui-v3.js']){
  assert.ok(preview.includes('./'+name+'?rd_design=20261130_v3_'),name+' not linked');
 }
 assert.match(preview,/live&&!v3&&!staffSafe/);
 assert.match(preview,/rd-care-app-shell-v3\.cjs/);
});
