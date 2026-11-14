'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Admin=require('../src/rd-care-semester-admin-ui.cjs');
const raw=fs.readFileSync(path.join(__dirname,'../legacy-original-web/school-settings.js'),'utf8');
const parse=js=>new Function(js.replace(/^import .*?;\s*$/gm,'').replace(/^export\s+(?=(function|const|let|class|async))/gm,''));
test('known school-settings source renders the complete semester manager',()=>{
 const patched=Admin.patch(raw);
 assert.match(patched,/\/\* RD_CARE_SEMESTER_MANAGEMENT_V3 \*\//);
 assert.match(patched,/data-semester-activate/);
 assert.match(patched,/data-semester-edit/);
 assert.equal(patched.includes('RD_CARE_SEMESTER_ADMIN_FALLBACK_V1'),false);
 assert.doesNotThrow(()=>parse(patched));
 assert.equal(Admin.patch(patched),patched);
});
test('production school-settings variant gets an independent admin semester manager',()=>{
 const changed=raw.replace(' let current=null,history=[],busy=false;',
  ' let current=null,history=[],busy=false,remoteNewField=false;');
 assert.notEqual(changed,raw);
 const patched=Admin.patch(changed);
 assert.match(patched,/\/\* RD_CARE_SEMESTER_MANAGEMENT_V3 \*\//);
 assert.match(patched,/\/\* RD_CARE_SEMESTER_ADMIN_FALLBACK_V1 \*\//);
 assert.match(patched,/mount=rdManageSemesterFallback\(api,mount,safeRun,toast\)/);
 assert.match(patched,/function rdManageSemesterFallback\(/);
 assert.match(patched,/api\/admin\/semester-history\/activate/);
 assert.match(patched,/data-rd-term-edit/);
 assert.match(patched,/data-rd-term-delete/);
 assert.doesNotThrow(()=>parse(patched));
 assert.equal(Admin.patch(patched),patched);
});
test('unknown school settings entry is not overwritten or tagged ready',()=>{
 const unusual='export function differentSchoolSettings(){ return null }';
 assert.equal(Admin.patch(unusual),unusual);
});
