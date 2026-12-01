'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const R=require('../src/rd-care-face-recognition.cjs');
const F=require('../src/rd-care-face-enrollment.cjs');
const source=name=>fs.readFileSync(path.resolve(__dirname,'../src',name),'utf8');
const MODEL='human-faceres-3.3.6-1024-v2';
const env={RD_FACE_ENROLLMENT_ENABLED:'1',RD_FACE_RECOGNITION_ENABLED:'1',
 RD_FACE_ENROLLMENT_KEY:crypto.randomBytes(32).toString('hex')};
const admin={id:900001,role:'admin'},teacher={id:900002,role:'teacher'};
const hash='c'.repeat(64);
const Core=require('../src/core.cjs');
const permission=()=>{
 const day=Date.parse(Core.bkkNow().day+'T00:00:00Z');
 const stamp=ms=>new Date(ms).toISOString().slice(0,10);
 return {recognition_consent_reference:'RECOG-2026-001',
  recognition_consent_date:stamp(day-86400000),
  recognition_expires_on:stamp(day+30*86400000),
  recognition_guardian_consent_verified:true,
  recognition_student_assent_verified:true,
  recognition_purpose_acknowledged:true};
};

const valid=()=>Array.from({length:1024},(_,i)=>Math.sin(i*0.07)*0.04+i*0.00001);
const request=v=>({model_version:MODEL,embedding:v});
function gallery(rows){
 const calls=[];
 const db={calls,async execute(sql,args){calls.push({sql,args});return [rows]}};
 return db;
}
test('strict model/dimensions/finite values, and never treat an arbitrary identifier as a scan',()=>{
 assert.equal(R.MODEL,MODEL);
 assert.equal(R.DIMS,1024);
 assert.equal(R.descriptor(request(valid())).length,1024);
 for(const x of [
  {model_version:'face-api-128',embedding:valid()},
  {model_version:MODEL,embedding:[1,2,3]},
  request(Array(1024).fill(0)),
  request(valid().map((n,i)=>i===20?Number.NaN:n)),
  request(valid().map((n,i)=>i===20?99999:n))
 ])assert.throws(()=>R.descriptor(x),/face_descriptor_invalid/);
});
test('registration refuses image reading or training without separate recognition consent',async()=>{
 const db=gallery([]);
 await assert.rejects(()=>R.reference(db,admin,env,{student_id:42}),
  e=>e.code==='face_recognition_specific_consent_required');
 await assert.rejects(()=>R.enroll(db,admin,{student_id:42,...request(valid())},env),
  e=>e.code==='face_recognition_specific_consent_required');
 assert.equal(db.calls.length,0,'no biometric image or gallery read before recognition consent');
});
test('descriptor encryption roundtrip is key- and student-bound; no plaintext in the blob',()=>{
 const v=valid();
 const box=R.seal(v,'42',hash,env);
 assert.notEqual(box.ciphertext.toString('utf8'),JSON.stringify(v));
 assert.equal(box.nonce.length,12);
 assert.equal(box.tag.length,16);
 const row={student_id:'42',source_sample_sha256:hash,
  descriptor_cipher:box.ciphertext,descriptor_nonce:box.nonce,descriptor_tag:box.tag};
 assert.deepEqual(R.unseal(row,env),v);
 assert.throws(()=>R.unseal({...row,student_id:'43'},env));
 assert.throws(()=>R.unseal(row,{...env,RD_FACE_ENROLLMENT_KEY:crypto.randomBytes(32).toString('hex')}));
});
test('unapproved pictures never become templates and reject teacher access',async()=>{
 const db={
  begun:0,committed:0,rolledBack:0,
  async beginTransaction(){this.begun++},
  async commit(){this.committed++},
  async rollback(){this.rolledBack++},
  async execute(sql){if(sql.includes('SELECT sample_sha256'))return [[]];throw Error('unexpected write')}
 };
 await assert.rejects(()=>R.enroll(db,teacher,{student_id:42,...request(valid()),...permission()},env),
  e=>e.status===403);
 await assert.rejects(()=>R.enroll(db,admin,{student_id:42,...request(valid()),...permission()},env),
  e=>e.status===409);
 assert.equal(db.begun,1);
 assert.equal(db.committed,0);assert.equal(db.rolledBack,1);
});
test('Admin trains only from an approved, unexpired source and audits the encrypted template',async()=>{
 const calls=[];
 const db={beginTransaction:async()=>calls.push('begin'),
  commit:async()=>calls.push('commit'),rollback:async()=>calls.push('rollback'),
  execute:async(sql,args)=>{
   calls.push({sql,args});
   if(sql.includes('SELECT sample_sha256,DATE_FORMAT(expires_on'))
    return [[{sample_sha256:hash,expires_on:'2099-12-31'}]];
   return [{affectedRows:1}];
  }};
 const res=await R.enroll(db,admin,{student_id:42,...request(valid()),...permission()},env);
 assert.equal(res.trained,true);
 assert.equal(res.attendance_write,false);
 const statement=calls.find(x=>x.sql?.startsWith('INSERT INTO face_recognition_templates'));
 assert.ok(statement);
 assert.equal(statement.args[0],'42');
 assert.equal(statement.args[4],hash);
 assert.equal(statement.args[5],MODEL);
 assert.ok(Buffer.isBuffer(statement.args[1]));
 assert.ok(!statement.sql.includes('attendance'));
 assert.ok(calls.some(x=>x.sql?.includes('face_enrollment_audit')&&x.args[2]==='descriptor_registered'));
 assert.equal(calls.at(-1),'commit');
});
test('schoolwide read-only match returns only candidate, never writes attendance',async()=>{
 const v=valid(),box=R.seal(v,'42',hash,env);
 const row={
  student_id:'42',descriptor_cipher:box.ciphertext,descriptor_nonce:box.nonce,
  descriptor_tag:box.tag,source_sample_sha256:hash,
  student_no:'19460',full_name:'นักเรียนตัวอย่าง',roll_no:3,classroom_label:'ม.3/8'
 };
 const db=gallery([row]);
 const result=await R.match(db,{id:910001,role:'admin'},request(v),env);
 assert.equal(result.outcome,'candidate');
 assert.equal(result.candidate.id,42);
 assert.equal(result.candidate.full_name,'นักเรียนตัวอย่าง');
 assert.equal(result.requires_staff_confirmation,false);
 assert.equal(result.attendance_written,false);
 assert.equal(db.calls.length,1);
 assert.match(db.calls[0].sql,/f\.status='approved'/);
 assert.match(db.calls[0].sql,/f\.sample_sha256=t\.source_sample_sha256/);
 assert.doesNotMatch(db.calls[0].sql,/INSERT|UPDATE|DELETE/i);
});
test('matching uses full-resolution distances even if Human display similarity clips both to one',async()=>{
 const probe=valid();
 const near=probe.map(v=>v+0.001);
 const far=probe.map(v=>v+0.01);
 assert.equal(R.similarity(probe,near),1);
 assert.equal(R.similarity(probe,far),1);
 assert.ok(R.distanceSquared(probe,near)<R.distanceSquared(probe,far));
 const one=R.seal(near,'61',hash,env),two=R.seal(far,'62',hash,env);
 const db=gallery([
  {student_id:'62',descriptor_cipher:two.ciphertext,descriptor_nonce:two.nonce,
   descriptor_tag:two.tag,source_sample_sha256:hash,
   full_name:'ตัวเลือกที่ไกลกว่า',student_no:'62',roll_no:2,classroom_label:'ม.3/1'},
  {student_id:'61',descriptor_cipher:one.ciphertext,descriptor_nonce:one.nonce,
   descriptor_tag:one.tag,source_sample_sha256:hash,
   full_name:'ตัวเลือกที่ใกล้กว่า',student_no:'61',roll_no:1,classroom_label:'ม.3/1'}
 ]);
 const result=await R.match(db,{id:910055,role:'admin'},request(probe),env);
 assert.equal(result.outcome,'candidate');
 assert.equal(result.candidate.id,61);
 assert.equal(result.students_compared,2);
 assert.ok(result.relative_distance_margin>=0.08);
 assert.equal(result.requires_staff_confirmation,false);
 assert.equal(result.attendance_written,false);
});
test('ambiguous identical templates are unknown; no name leaks for ties',async()=>{
 const v=valid(),box42=R.seal(v,'42',hash,env),box43=R.seal(v,'43',hash,env);
 const db=gallery([
  {student_id:'42',descriptor_cipher:box42.ciphertext,descriptor_nonce:box42.nonce,
   descriptor_tag:box42.tag,source_sample_sha256:hash,
   full_name:'หนึ่ง',student_no:'1',classroom_label:'ม.3/1'},
  {student_id:'43',descriptor_cipher:box43.ciphertext,descriptor_nonce:box43.nonce,
   descriptor_tag:box43.tag,source_sample_sha256:hash,
   full_name:'สอง',student_no:'2',classroom_label:'ม.3/1'}
 ]);
 const result=await R.match(db,{id:910002,role:'admin'},request(v),env);
 assert.equal(result.outcome,'unknown');
 assert.equal(result.reason,'ambiguous_match');
 assert.equal(result.candidate,null);
});
test('Admin learns why an empty gallery cannot propose any student (without name leaks)',async()=>{
 const cases=[
  {approved_photos:1,incompatible_templates:1,expected:'model_migration_needed'},
  {approved_photos:1,incompatible_templates:0,expected:'descriptor_not_registered'},
  {approved_photos:0,incompatible_templates:0,expected:'no_approved_faces'}
 ];
 for(const [index,x] of cases.entries()){
  let calls=0;
  const db={async execute(sql,args){
   calls++;
   if(sql.includes('COUNT(*) AS approved_photos')){
    assert.match(sql,/AND s.active=1/);
    assert.match(sql,/source_sample_sha256=f.sample_sha256/);
    return [[{approved_photos:x.approved_photos,
     incompatible_templates:x.incompatible_templates}]];
   }
   assert.match(sql,/t.model_version=\?/);
   return [[]];
  }};
  const result=await R.match(db,{
   id:912000+index,
   role:'admin'},request(valid()),env);
  assert.equal(result.reason,x.expected);
  assert.equal(result.outcome,'unknown');
  assert.equal(result.candidate,null,'never disclose a name without a match');
  assert.equal(result.students_compared,0);
  assert.equal(result.approved_photos,x.approved_photos);
  assert.equal(result.incompatible_templates,x.incompatible_templates);
  assert.equal(result.attendance_written,false);
  assert.equal(calls,2);
 }
});
test('even a nonempty gallery cannot reveal a name if score is below threshold',async()=>{
 const probe=valid(),far=probe.map(n=>n+10),box=R.seal(far,'52',hash,env);
 const db=gallery([{
  student_id:'52',descriptor_cipher:box.ciphertext,descriptor_nonce:box.nonce,
  descriptor_tag:box.tag,source_sample_sha256:hash,
  student_no:'52',full_name:'ห้ามเปิดเผย',roll_no:1,classroom_label:'ม.1/1'
 }]);
 const result=await R.match(db,{id:999911,role:'admin'},request(probe),env);
 assert.equal(result.outcome,'unknown');
 assert.equal(result.reason,'below_threshold');
 assert.equal(result.candidate,null);
 assert.equal(result.students_compared,1);
 assert.equal(result.attendance_written,false);
});
test('recognition disabled never reads biometric data; unknown teacher blocked',async()=>{
 const db=gallery([]);
 await assert.rejects(()=>R.match(db,teacher,request(valid()),env),e=>e.status===403);
 await assert.rejects(()=>R.match(db,admin,request(valid()),
  {...env,RD_FACE_RECOGNITION_ENABLED:'0'}),e=>e.status===403);
 assert.equal(db.calls.length,0);
});
test('preview of an approved source is Admin-only and validates authenticated JPEG',async()=>{
 const id='42',bytes=crypto.randomBytes(5000);
 bytes[0]=255;bytes[1]=216;bytes[bytes.length-2]=255;bytes[bytes.length-1]=217;
 const box=F.seal(bytes,id,env);
 const row={sample_cipher:box.ciphertext,sample_nonce:box.nonce,
  sample_tag:box.tag,sample_sha256:box.sha256,expires_on:'2099-12-31'};
 const db=gallery([row]);
 await assert.rejects(()=>R.reference(db,teacher,env,{student_id:id,...permission()}),e=>e.status===403);
 const response=await R.reference(db,admin,env,{student_id:id,...permission()});
 assert.equal(response.temporary,true);
 assert.deepEqual(Buffer.from(response.sample_base64,'base64'),bytes);
 assert.match(db.calls[0].sql,/status='approved'/);
});
test('Admin can revoke only the descriptor while preserving the registered face photo',async()=>{
 const events=[];
 const db={
  async beginTransaction(){events.push('begin')},
  async commit(){events.push('commit')},
  async rollback(){events.push('rollback')},
  async execute(sql,args){
   events.push({sql,args});
   if(sql.startsWith('DELETE FROM face_recognition_templates'))return [{affectedRows:1}];
   return [{affectedRows:1}];
  }
 };
 await assert.rejects(()=>R.revoke(db,teacher,{student_id:42}),e=>e.status===403);
 const outcome=await R.revoke(db,admin,{student_id:42});
 assert.equal(outcome.trained,false);
 assert.equal(outcome.attendance_write,false);
 assert.ok(events.some(x=>x.sql?.startsWith('DELETE FROM face_recognition_templates')));
 assert.ok(events.some(x=>x.sql?.includes('face_enrollment_audit')&&
  x.args[2]==='descriptor_revoked'));
 assert.ok(!events.some(x=>x.sql?.startsWith('DELETE FROM face_enrollments')));
 assert.equal(events.at(-1),'commit');
});
test('separate recognition consent expiration purges only matching templates',async()=>{
 const events=[];
 const db={
  async beginTransaction(){events.push('begin')},
  async commit(){events.push('commit')},
  async rollback(){events.push('rollback')},
  async execute(sql,args){
   events.push({sql,args});
   if(sql.startsWith('SELECT t.student_id'))return [[{student_id:42}]];
   return [{affectedRows:1}];
  }
 };
 const outcome=await R.pruneExpired(db,200);
 assert.equal(outcome.expired,1);
 assert.ok(events.some(x=>x.sql?.startsWith('DELETE FROM face_recognition_templates')));
 assert.ok(events.some(x=>x.sql?.includes('face_enrollment_audit')&&
  x.args[1]==='descriptor_expired'));
 assert.ok(!events.some(x=>x.sql?.includes('DELETE FROM face_enrollments')));
 assert.equal(events.at(-1),'commit');
});
test('gallery model not linked to regular student check-in or pushed to public browsers',()=>{
 const server=source('server.cjs'),bridge=source('legacy-compat-preview.js');
 const pilot=source('rd-care-face-pilot.js'),client=source('rd-care-face-recognition-ui.js');
 const adapter=source('rd-care-face-pilot-adapter.cjs');
 assert.match(server,/R\.match\(db,u/);
 assert.match(server,/R\.enroll\(db,u/);
 assert.match(server,/R\.reference\(db,u/);
 assert.match(bridge,/face-recognition\/match/);
 assert.match(bridge,/face-recognition\/enroll/);
 assert.match(adapter,/productionRecognition/);
 assert.match(pilot,/RDFaceRecognitionUI/);
 assert.match(client,/ไม่ใช่หลักฐานยืนยันตัวตน/);
 assert.match(client,/ไม่บันทึกการมาเรียน/);
 assert.doesNotMatch(client,/data-face-ai-confirm|confirmCandidate/);
 assert.doesNotMatch(client,/\/api\/attendance\/|\/api\/late\/|MediaRecorder|localStorage|sessionStorage/);
 const migration=fs.readFileSync(path.resolve(__dirname,'../db/020_face_recognition_optin.sql'),'utf8');
 assert.match(migration,/CREATE TABLE IF NOT EXISTS face_recognition_templates/);
 assert.match(migration,/tr_rd_face_recognition_clear/);
});
