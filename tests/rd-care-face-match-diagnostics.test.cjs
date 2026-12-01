'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,
 '../src/rd-care-face-recognition-ui.js'),'utf8');
const begin=source.indexOf('  function explainUnknown(result){');
const end=source.indexOf('  function hideCandidate(){',begin);
assert.ok(begin>=0&&end>begin,'scanner diagnostics functions are present');
const {explainUnknown,explainScanError}=new Function(
 source.slice(begin,end)+'\nreturn {explainUnknown,explainScanError};')();

test('an old 128D gallery receives a migration instruction, not a guessed identity',()=>{
 const notice=explainUnknown({reason:'model_migration_needed',
  students_compared:0,approved_photos:1,incompatible_templates:1});
 assert.match(notice,/1,024/);
 assert.match(notice,/โมเดลเก่า/);
 assert.doesNotMatch(notice,/ชื่อที่ AI เสนอ|ยืนยันว่าเป็นคนนี้/);
});
test('approved photos without templates display a single actionable fix',()=>{
 const notice=explainUnknown({reason:'descriptor_not_registered',
  students_compared:0,approved_photos:2,incompatible_templates:0});
 assert.match(notice,/มีภาพใบหน้าที่อนุมัติแล้ว 2 ราย/);
 assert.match(notice,/สร้างข้อมูลจำหน้าจากภาพเดิม/);
});
test('a poor match and ambiguous gallery never leak identities',()=>{
 for(const reason of ['below_threshold','ambiguous_match']){
  const notice=explainUnknown({reason,students_compared:4,candidate:null,
   similarity:0.4,second_similarity:0.39});
  assert.match(notice,/4 ราย/);
  assert.doesNotMatch(notice,/candidate|student_no|full_name/);
 }
 assert.match(explainUnknown({reason:'below_threshold',students_compared:4}),/ไม่ควรลดเกณฑ์/);
});
test('below-threshold status shows the actual score and chosen threshold, not a pupil name',()=>{
 const msg=explainUnknown({
  reason:'below_threshold',students_compared:1,
  similarity:0.65341,threshold:0.78,
  candidate:null,full_name:'ห้ามแสดงชื่อนักเรียน'
 });
 assert.match(msg,/1 ราย/);
 assert.match(msg,/0\.653 \/ เกณฑ์ 0\.780/);
 assert.match(msg,/ไม่ใช่ความน่าจะเป็น/);
 assert.doesNotMatch(msg,/ห้ามแสดงชื่อนักเรียน/);
 assert.doesNotMatch(msg,/undefined|NaN/);
});
test('never invent a numeric similarity when the API response is old or incomplete',()=>{
 const msg=explainUnknown({reason:'below_threshold',students_compared:1});
 assert.match(msg,/1 ราย/);
 assert.doesNotMatch(msg,/คะแนนล่าสุด|NaN|undefined/);
});
test('scanner errors explain camera, model and rate-limit problems in Thai',()=>{
 for(const reason of ['face_camera_not_running','face_camera_not_ready',
  'face_count_not_one','face_descriptor_missing','face_descriptor_dimension_mismatch',
  'face_scan_rate_limited']){
  assert.ok(explainScanError({message:reason}).length>=24,reason);
 }
 assert.match(source,/message\(explainUnknown\(matched\),'info'\)/);
 assert.match(source,/message\(explainScanError\(error\),'warn'\)/);
});
