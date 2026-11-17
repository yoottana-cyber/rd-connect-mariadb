'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Duty=require('../src/rd-care-personnel-duty-policy.cjs');
const profile=fs.readFileSync(path.join(__dirname,'../src/legacy-personnel-profile-live.cjs'),'utf8');

test('self-service refuses work-level changes, including first profile initialization',()=>{
 assert.match(profile,/const originalSourceRole=String\(original\?\.source_role\|\|/);
 assert.match(profile,/\(old\.role==='affairs'\?'4':'3'\)/);
 assert.match(profile,/if\(self&&u\.role!=='admin'&&data\.source_role!==originalSourceRole\)/);
 assert.doesNotMatch(profile,/original!==null\|\|!\['3','4'\]\.includes\(data\.source_role\)/);
});
test('self-service refuses primary-duty changes, including first profile initialization',()=>{
 assert.match(profile,/if\(self&&u\.role!=='admin'&&String\(data\.position_code\|\|''\)!==originalPosition\)/);
 assert.doesNotMatch(profile,/original!==null\|\|\['1','2','4','12'\]\.includes\(data\.position_code\)/);
});
test('only executive level plus director duty grants executive access',()=>{
 for(const p of ['1','2','4'])assert.equal(Duty.executive('5',p),true);
 for(const w of ['0','3','4'])for(const p of ['1','2','4'])
  assert.equal(Duty.executive(w,p),false);
 assert.equal(Duty.executive('5','12'),false);
});
test('affairs title follows primary duty without internal account role labels',()=>{
 assert.equal(Duty.title('5','2','teacher'),'รองผู้อำนวยการ');
 assert.equal(Duty.title('4','12','teacher'),'เจ้าหน้าที่กิจการนักเรียน');
 assert.equal(Duty.title('3','3','affairs'),'ครู');
});
