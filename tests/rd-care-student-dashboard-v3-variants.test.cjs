'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {patch,MARK}=require('../src/rd-care-student-dashboard-v3-ui.cjs');
const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
function verify(source,loadLocation){
 const result=patch(source);
 assert.ok(result.includes('/* '+MARK+' */'),'V3 installed');
 assert.ok(result.includes('data-student-dashboard="v3"'),'student-only view available');
 assert.ok(result.includes('studentV3Bind()'),'filters bound');
 assert.equal(result.includes('async function loadRecords(){\\n'),false,'source has valid newlines');
 assert.equal(result.includes('/* '+MARK+' */\n/* '+MARK+' */'),false);
 assert.equal(result.slice(result.indexOf(' async function loadRecords(){'),result.indexOf(' async function loadRecords(){')+500).includes('void studentV3Load()'),true,'V3 loads via '+loadLocation);
 assert.equal(patch(result),result,'idempotent');
}
test('V3 patches the original portal variant with entry fallback',()=>{
 verify(original,'loadRecords entry');
});
test('V3 patches the dashboard V2 records-reset variant',()=>{
 const needle='  const version=++requestVersion;\n  state.records=null;';
 assert.ok(original.includes(needle));
 const variant=original.replace(needle,needle+'state.truancy=[];');
 verify(variant,'records reset');
});
test('V3 leaves guardian panel in served file',()=>{
 const result=patch(original);
 assert.ok(result.includes('guardian?'), 'guardian layout preserved');
 assert.ok(result.includes('data-portal-panel="attendance"'), 'attendance view preserved');
});
