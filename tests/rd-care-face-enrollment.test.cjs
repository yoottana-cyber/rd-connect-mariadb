'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const F=require('../src/rd-care-face-enrollment.cjs');
const env={RD_FACE_ENROLLMENT_ENABLED:'1',RD_FACE_ENROLLMENT_KEY:crypto.randomBytes(32).toString('hex')};
const admin={id:1,role:'admin'},teacher={id:2,role:'teacher'};
const isoDay=offset=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
function sample(){
 const bytes=crypto.randomBytes(5000);
 bytes[0]=255;bytes[1]=216;bytes[bytes.length-2]=255;bytes[bytes.length-1]=217;
 return bytes;
}
function payload(){
 return {student_id:42,consent_reference:'CONSENT-2026-42',
  consent_date:isoDay(0),expires_on:isoDay(30),
  guardian_consent_verified:true,student_assent_verified:true,purpose_acknowledged:true,
  sample_base64:sample().toString('base64')};
}
function fakeDb(){
 const calls=[];
 const db={calls,started:0,committed:0,rolled:0,
  async beginTransaction(){this.started++},
  async commit(){this.committed++},
  async rollback(){this.rolled++},
  async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql.startsWith('SELECT id FROM students'))return [[{id:42}],[]];
   if(sql.startsWith('SELECT student_id,status'))return [[{student_id:42,status:'pending_review',consent_reference:'CONSENT-2026-42'}],[]];
   if(sql.startsWith('SELECT student_id FROM face_enrollments'))return [[{student_id:42}],[]];
   if(sql.startsWith('UPDATE face_enrollments'))return [{affectedRows:1},[]];
   return [{affectedRows:1,insertId:1},[]];
  }};
 return db;
}
test('enrollment is administrator-only and separately disabled by default',()=>{
 assert.equal(F.enabled({}),false);
 assert.throws(()=>F.guard(teacher,env),e=>e.status===403);
 assert.throws(()=>F.guard(admin,{}),e=>e.status===403);
 assert.throws(()=>F.guard(admin,{RD_FACE_ENROLLMENT_ENABLED:'1'}),e=>e.status===503);
 assert.equal(F.enabled(env),true);
 assert.doesNotThrow(()=>F.guard(admin,env));
});
test('written guardian consent, student assent, purpose and dates are mandatory',()=>{
 const b=payload();
 assert.equal(F.validate(b).studentId,'42');
 for(const field of ['guardian_consent_verified','student_assent_verified','purpose_acknowledged']){
  assert.throws(()=>F.validate({...b,[field]:false}),e=>e.status===400,field);
 }
 assert.throws(()=>F.validate({...b,consent_reference:'a'}));
 assert.throws(()=>F.validate({...b,expires_on:isoDay(-1)}));
 assert.throws(()=>F.validate({...b,consent_date:'2026-02-31'}));
 assert.throws(()=>F.validate({...b,sample_base64:'AAAA'}));
 assert.throws(()=>F.validate({...b,sample_base64:crypto.randomBytes(200000).toString('base64')}));
});
test('AES-GCM camera sample is encrypted, authenticated and bound to student id',()=>{
 const plain=sample(),v=F.seal(plain,42,env);
 assert.equal(v.nonce.length,12);assert.equal(v.tag.length,16);
 assert.notDeepEqual(v.ciphertext,plain);
 assert.equal(v.sha256,crypto.createHash('sha256').update(plain).digest('hex'));
 const decipher=crypto.createDecipheriv('aes-256-gcm',Buffer.from(env.RD_FACE_ENROLLMENT_KEY,'hex'),v.nonce);
 decipher.setAAD(Buffer.from('rd-care-face-enrollment-v1:42'));
 decipher.setAuthTag(v.tag);
 assert.deepEqual(Buffer.concat([decipher.update(v.ciphertext),decipher.final()]),plain);
 const wrong=crypto.createDecipheriv('aes-256-gcm',Buffer.from(env.RD_FACE_ENROLLMENT_KEY,'hex'),v.nonce);
 wrong.setAAD(Buffer.from('rd-care-face-enrollment-v1:43'));wrong.setAuthTag(v.tag);
 assert.throws(()=>Buffer.concat([wrong.update(v.ciphertext),wrong.final()]));
 assert.notDeepEqual(F.seal(plain,42,env).nonce,v.nonce);
});
test('register only stores ciphertext, audits minimally, and remains pending-review',async()=>{
 const db=fakeDb(),input=payload();
 const result=await F.register(db,admin,input,env);
 assert.deepEqual(result,{ok:true,student_id:'42',status:'pending_review',recognition_enabled:false});
 assert.equal(db.started,1);assert.equal(db.committed,1);assert.equal(db.rolled,0);
 const insert=db.calls.find(x=>x.sql.startsWith('INSERT INTO face_enrollments'));
 assert.ok(insert);assert.ok(Buffer.isBuffer(insert.args[1]));
 assert.ok(!insert.args.some(v=>v===input.sample_base64));
 assert.match(insert.sql,/pending_review/);
 assert.ok(db.calls.some(x=>x.sql.startsWith('INSERT INTO face_enrollment_audit')&&
  x.args[2]==='sample_registered'));
 const reader=await F.status(db,admin,env,42);
 assert.equal(reader.record.student_id,42);
 assert.equal(reader.record.sample_cipher,undefined,'never include biometric bytes in GET');
 assert.equal(reader.recognition_enabled,false);
 await assert.rejects(()=>F.register(fakeDb(),teacher,input,env),e=>e.status===403);
 await assert.rejects(()=>F.register(fakeDb(),admin,input,{}),e=>e.status===403);
});
test('revoke destroys live encrypted sample columns and audits action',async()=>{
 const db=fakeDb(),result=await F.revoke(db,admin,{student_id:42},env);
 assert.equal(result.status,'revoked');
 const update=db.calls.find(x=>x.sql.startsWith('UPDATE face_enrollments'));
 assert.match(update.sql,/sample_cipher=NULL/);
 assert.match(update.sql,/sample_tag=NULL/);
 assert.ok(db.calls.some(x=>x.sql.startsWith('INSERT INTO face_enrollment_audit')&&x.args[2]==='sample_revoked'));
 assert.equal(db.committed,1);
});
test('expiration task removes samples, never activates recognition',async()=>{
 const db=fakeDb();
 const result=await F.pruneExpired(db,200);
 assert.deepEqual(result,{expired:1});
 const update=db.calls.find(x=>x.sql.startsWith('UPDATE face_enrollments'));
 assert.match(update.sql,/sample_cipher=NULL/);
 assert.match(update.sql,/status='expired'/);
 assert.ok(db.calls.some(x=>x.sql.includes('sample_expired')||x.args?.includes('sample_expired')));
});
test('server route is cookie-authenticated, CSRF guarded and never exports images',()=>{
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const start=server.indexOf("const u=await activeAccount(db,req);if(req.method==='POST')csrf(req,u);");
 const route=server.indexOf("if(uri.pathname.startsWith('/api/face-enrollment/'))");
 assert.ok(start>=0&&route>start);
 assert.match(server,/reqBody\(req,400000\)/);
 assert.match(server,/F\.status\(db,u,cfg\.env/);
 assert.match(server,/F\.register\(db,u/);
 assert.match(server,/F\.revoke\(db,u/);
 assert.doesNotMatch(server,/\/api\/face-enrollment\/image|\/api\/face-enrollment\/decrypt/);
});
test('pilot captures only after selection and a fresh single face, never automatically',()=>{
 const pilot=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.js'),'utf8');
 const ui=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-enrollment-ui.js'),'utf8');
 const patch=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot-adapter.cjs'),'utf8');
 assert.match(ui,/candidate\.count!==1/);
 assert.match(ui,/Date\.now\(\)-candidate\.detectedAt>1100/);
 assert.match(ui,/consent_reference/);
 assert.match(ui,/guardian_consent_verified/);
 assert.match(ui,/canvas\.toDataURL\('image\/jpeg'/);
 assert.match(ui,/addEventListener\('submit'/);
 assert.match(patch,/enrollment:state\.user\?\.role==='admin'\?/);
 assert.match(pilot,/getCandidate:\(\)=>state===active/);
 assert.doesNotMatch(pilot,/\bfetch\s*\(|toDataURL|toBlob|MediaRecorder/);
});
