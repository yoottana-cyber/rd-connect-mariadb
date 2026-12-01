'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const R=require('../src/rd-care-face-recognition.cjs');
const C=require('../src/core.cjs');
const env={RD_FACE_ENROLLMENT_ENABLED:'1',RD_FACE_RECOGNITION_ENABLED:'1',
 RD_FACE_ENROLLMENT_KEY:crypto.randomBytes(32).toString('hex')};
const actor={id:8,role:'admin'};
const ready=async()=>({enabled:true,dimensions:1024,model_version:R.MODEL});
function validBody(){
 const today=C.bkkNow().day;
 const day=ms=>new Date(ms).toISOString().slice(0,10);
 const start=Date.parse(today+'T00:00:00Z');
 const signed=day(start-86400000),expires=day(start+30*86400000);
 const photo=crypto.randomBytes(6500);
 photo[0]=255;photo[1]=216;photo[photo.length-2]=255;photo[photo.length-1]=217;
 const vector=Array.from({length:1024},(_,i)=>i*0.001+0.001);
 return {
  student_id:42,sample_base64:photo.toString('base64'),
  consent_reference:'COMBINED-2026-001',consent_date:signed,expires_on:expires,
  guardian_consent_verified:true,student_assent_verified:true,purpose_acknowledged:true,
  recognition_consent_reference:'COMBINED-2026-001',
  recognition_consent_date:signed,recognition_expires_on:expires,
  recognition_guardian_consent_verified:true,
  recognition_student_assent_verified:true,recognition_purpose_acknowledged:true,
  operator_identity_verified:true,combined_purpose_document_verified:true,
  model_version:R.MODEL,embedding:vector
 };
}
function db({failAt=null,missingStudent=false}={}){
 const calls=[];
 const connection={calls,committed:0,rolledBack:0,begun:0,
  async beginTransaction(){this.begun++;calls.push({sql:'begin'})},
  async commit(){this.committed++;calls.push({sql:'commit'})},
  async rollback(){this.rolledBack++;calls.push({sql:'rollback'})},
  async execute(sql,args){
   calls.push({sql,args});
   if(sql.includes('SELECT id FROM students'))return [missingStudent?[]:[{id:42}]];
   if(failAt&&sql.includes(failAt))throw Object.assign(new Error('db_failure'),{code:'ER_LOCK_WAIT_TIMEOUT'});
   return [{affectedRows:1}];
  }
 };
 return connection;
}
test('one Admin submit persists approved photo and descriptor atomically with audit',async()=>{
 const d=db(),body=validBody();
 const result=await R.registerReady(d,actor,body,env,ready);
 assert.equal(result.ok,true);
 assert.equal(result.status,'approved');
 assert.equal(result.trained,true);
 assert.equal(result.attendance_written,false);
 assert.equal(result.requires_staff_confirmation,true);
 assert.equal(d.begun,1);assert.equal(d.committed,1);assert.equal(d.rolledBack,0);
 const photo=d.calls.find(x=>x.sql.startsWith('INSERT INTO face_enrollments'));
 const template=d.calls.find(x=>x.sql.startsWith('INSERT INTO face_recognition_templates'));
 assert.ok(photo);assert.ok(template);
 assert.match(photo.sql,/status/);
 assert.match(photo.sql,/approved/);
 assert.match(photo.sql,/ON DUPLICATE KEY UPDATE/);
 assert.match(template.sql,/ON DUPLICATE KEY UPDATE/);
 assert.equal(template.args[0],'42');
 assert.equal(template.args[5],R.MODEL);
 assert.equal(template.args[6],1024);
 assert.equal(template.args[7],body.recognition_consent_reference);
 assert.equal(template.args[9],body.recognition_expires_on);
 assert.ok(Buffer.isBuffer(photo.args[1]));
 assert.ok(Buffer.isBuffer(template.args[1]));
 assert.equal(d.calls.filter(x=>x.sql.startsWith('INSERT INTO face_enrollment_audit')).length,3);
 assert.deepEqual(d.calls.filter(x=>x.sql.startsWith('INSERT INTO face_enrollment_audit'))
  .map(x=>x.args[2]),['sample_registered','sample_approved','descriptor_registered']);
});
test('invalid or recognition-unrelated consent cannot create either record',async()=>{
 const variants=[
  {combined_purpose_document_verified:false},
  {operator_identity_verified:false},
  {recognition_consent_reference:'DIFFERENT-CONSENT'},
  {recognition_guardian_consent_verified:false},
  {recognition_student_assent_verified:false},
  {recognition_purpose_acknowledged:false}
 ];
 for(const patch of variants){
  const d=db();
  await assert.rejects(()=>R.registerReady(d,actor,{...validBody(),...patch},env,ready),
   error=>error.status===400);
  assert.equal(d.begun,0);
  assert.equal(d.calls.length,0);
 }
});
test('no partial registration when encrypted descriptor insert fails',async()=>{
 const d=db({failAt:'INSERT INTO face_recognition_templates'});
 await assert.rejects(()=>R.registerReady(d,actor,validBody(),env,ready),
  e=>e.code==='ER_LOCK_WAIT_TIMEOUT');
 assert.equal(d.begun,1);assert.equal(d.committed,0);assert.equal(d.rolledBack,1);
 assert.ok(d.calls.some(x=>x.sql.startsWith('INSERT INTO face_enrollments')));
 assert.ok(d.calls.some(x=>x.sql==='rollback'));
});
test('missing pupil, unavailable model and non-Admin all fail closed',async()=>{
 const missing=db({missingStudent:true});
 await assert.rejects(()=>R.registerReady(missing,actor,validBody(),env,ready),e=>e.status===404);
 assert.equal(missing.committed,0);assert.equal(missing.rolledBack,1);
 const notReady=db();
 await assert.rejects(()=>R.registerReady(notReady,actor,validBody(),env,
  async()=>({enabled:false,reason:'model_assets_missing'})),e=>e.status===409);
 assert.equal(notReady.begun,0);
 await assert.rejects(()=>R.registerReady(db(),{id:99,role:'teacher'},
  validBody(),env,ready),e=>e.status===403);
 await assert.rejects(()=>R.registerReady(db(),actor,validBody(),
  {...env,RD_FACE_RECOGNITION_ENABLED:'0'},ready),e=>e.status===403);
});
test('the page captures one fresh face and checks both DB readbacks',()=>{
 const read=name=>fs.readFileSync(path.resolve(__dirname,'../src',name),'utf8');
 const frontend=read('rd-care-face-enrollment-ui.js');
 const recognitionUI=read('rd-care-face-recognition-ui.js');
 const server=read('server.cjs'),bridge=read('legacy-compat-preview.js');
 const adapter=read('rd-care-face-pilot-adapter.cjs');
 assert.match(frontend,/capture\(before\)/);
 assert.match(frontend,/extractFromJpeg/);
 assert.match(frontend,/current\.registerReady\(payload\)/);
 assert.match(frontend,/kind:oneStep\?'ready':'register'/);
 assert.match(frontend,/ai\?\.trained===true/);
 assert.match(frontend,/data-enroll-ready-confirm/);
 assert.match(recognitionUI,/extractFromJpeg:sample/);
 assert.match(recognitionUI,/integratedRegistration/);
 assert.ok(recognitionUI.indexOf('data-face-ai-status')<recognitionUI.indexOf('<details data-face-ai-existing'),
  'recognition readiness must remain visible outside the collapsed legacy tools');
 assert.match(server,/R\.registerReady\(db,u/);
 assert.match(bridge,/face-recognition\/register-ready/);
 assert.match(adapter,/registerReady:body=>api/);
 const preview=read('legacy-preview.cjs');
 assert.match(preview,/enroll_05_faceres_1024/);
 assert.match(preview,/recognition_07_score_diagnostics/);
});
