'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {inventory,normalizeRoute}=require('../scripts/legacy-ui-contract-audit.cjs');
test('original UI inventory counts missing endpoint mappings without modifying DB',()=>{
 const a=inventory();
 assert.equal(a.report,'RD_ORIGINAL_UI_API_CONTRACT_INVENTORY');
 assert.equal(a.read_only,true);
 assert.equal(a.production_ready,false);
 assert.ok(a.totals.source_js_files>=40,'expect entire original frontend modules');
 assert.ok(a.totals.referenced_routes>=30,'expect full original API inventory');
 assert.equal(a.totals.referenced_routes,a.routes.length);
 assert.equal(a.totals.referenced_routes,a.totals.path_present_contract_unverified+a.totals.requires_mapping_or_dynamic_review);
 assert.ok(a.routes.some(r=>r.route==='/api/auth/login'&&r.path_status==='path_present_contract_unverified'));
 assert.ok(a.routes.some(r=>r.route==='/api/portal/auth/login'&&r.path_status==='requires_mapping_or_dynamic_review'));
 assert.ok(a.totals.requires_mapping_or_dynamic_review>0,'No API parity may be assumed');
});
test('inventory canonicalizes dynamic route without claiming contract parity',()=>{
 assert.equal(normalizeRoute('/api/students/${studentId}/history/'),'/api/students/:param/history');
});
