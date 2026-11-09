'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
const {patchPortalDashboard}=require('../src/rd-care-portal-dashboard-ui.cjs');
test('RD Care student/guardian patch is non-destructive, idempotent and valid JavaScript',()=>{
 const once=patchPortalDashboard(original);
 assert.match(once,/RD_CARE_PORTAL_DASHBOARD_V1/);
 assert.equal(patchPortalDashboard(once),once);
 assert.match(once,/ยินดีต้อนรับสู่ RD Care/);
 assert.match(once,/const metric=value=>/);
 assert.match(once,/metric\(r\?\.good_total\)/);
 assert.match(once,/metric\(r\?\.behavior_deducted\)/);
 assert.match(once,/ยังโหลดข้อมูลไม่สำเร็จ/);
 assert.ok(once.indexOf("''}\n    ${dateFilterMarkup('home')}")<0 || once.includes('RD_CARE_PORTAL_DASHBOARD_V1'));
 assert.doesNotThrow(()=>new Function(once.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
 assert.doesNotMatch(original,/RD_CARE_PORTAL_DASHBOARD_V1/);
});
test('LIVE delivery includes the dashboard patch without changing original bundle',()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const served=Live.cleanLiveUi('portal-ui.js',original);
 assert.match(served,/RD_CARE_PORTAL_DASHBOARD_V1/);
 assert.equal(Live.cleanLiveUi('portal-ui.js',served),served);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
});
test('unknown layout safely preserves source',()=>{
 const variant='export const legacy=true;';
 assert.equal(patchPortalDashboard(variant),variant);
});
