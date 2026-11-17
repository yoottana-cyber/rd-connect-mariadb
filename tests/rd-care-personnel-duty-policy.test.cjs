'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Duty=require('../src/rd-care-personnel-duty-policy.cjs');
test('two Admin-selected fields determine school leadership classification',()=>{
 assert.equal(Duty.executive('5','2'),true,'executive + deputy director');
 assert.equal(Duty.executive('5','1'),true,'executive + director');
 assert.equal(Duty.executive('5','4'),true,'acting deputy');
 for(const level of ['0','3','4',null]){
  assert.equal(Duty.executive(level,'2'),false,'position alone is insufficient');
 }
 for(const pos of ['12','3','',null]){
  assert.equal(Duty.executive('5',pos),false,'executive work level alone is insufficient');
 }
});
test('labels follow saved work level and primary duty, not a teacher login role',()=>{
 assert.equal(Duty.title('5','2','teacher'),'รองผู้อำนวยการ');
 assert.equal(Duty.title('5','1','teacher'),'ผู้อำนวยการ');
 assert.equal(Duty.title('5','4','teacher'),'ปฏิบัติหน้าที่รองผู้อำนวยการ');
 assert.equal(Duty.title('5','','teacher'),'ผู้บริหาร');
 assert.equal(Duty.title('4','12','affairs'),'เจ้าหน้าที่กิจการนักเรียน');
 assert.equal(Duty.title('4','6','teacher'),'เจ้าหน้าที่');
 assert.equal(Duty.title('3','3','teacher'),'ครู');
 assert.equal(Duty.title('0','6','teacher'),'บุคคลทั่วไป');
 assert.equal(Duty.title('5','2','admin'),'ผู้ดูแลระบบ',
  'school classification must not replace Admin internal role');
});
test('only student-affairs primary duty grants the existing staff affairs role',()=>{
 assert.equal(Duty.affairs('12'),true);
 for(const position of ['1','2','3','4',null]){
  assert.equal(Duty.affairs(position),false);
 }
 assert.equal(Duty.workLevel('5'),'5');
 assert.equal(Duty.workLevel('9'),null);
});
