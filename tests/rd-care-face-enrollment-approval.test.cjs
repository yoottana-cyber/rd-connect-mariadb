'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const F=require('../src/rd-care-face-enrollment.cjs');

const env={RD_FACE_ENROLLMENT_ENABLED:'1',RD_FACE_ENROLLMENT_KEY:crypto.randomBytes(32).toString('hex')};
const admin={role:'admin',id:1},teacher={role:'teacher',id:2};
const src=file=>fs.readFileSync(path.resolve(__dirname,'../src/',file),'utf8');
function jpeg(){
 const data=crypto.randomBytes(5000);
 data[0]=255;data[1]=216;data[data.length-2]=255;data[data.length-1]=217;
 return data;
}
function harness({changeNonce=false,wrongState=false}={}){
 const bytes=jpeg(),sealed=F.seal(bytes,42,env),calls=[];
 const db={
  calls,started:0,commits:0,rollbacks:0,
  async beginTransaction(){this.started++},
  async commit(){this.commits++},
  async rollback(){this.rollbacks++},
  async execute(sql,args){
   calls.push({sql,args});
   if(sql.includes('SELECT sample_cipher,sample_nonce,sample_tag,sample_sha256'))
    return [[wrongState?null:{
     sample_cipher:sealed.ciphertext,sample_nonce:sealed.nonce,
     sample_tag:sealed.tag,sample_sha256:sealed.sha256
    }].filter(Boolean)];
   if(sql.includes('SELECT sample_sha256,sample_nonce FROM face_enrollments'))
    return [[{sample_sha256:sealed.sha256,
     sample_nonce:changeNonce?crypto.randomBytes(12):sealed.nonce}]];
   if(sql.startsWith('UPDATE face_enrollments'))return [{affectedRows:1}];
   if(sql.startsWith('INSERT INTO face_enrollment_audit'))return [{affectedRows:1}];
   throw Error('unexpected SQL: '+sql);
  }
 };
 return {bytes,sealed,db,calls};
}
test('Admin explicitly previews the real encrypted JPEG and obtains a brief approval proof',async()=>{
 const h=harness();
 const result=await F.preview(h.db,admin,env,42);
 assert.equal(result.student_id,'42');
 assert.equal(result.mime,'image/jpeg');
 assert.deepEqual(Buffer.from(result.sample_base64,'base64'),h.bytes);
 assert.match(result.review_token,/^\d{10,11}\.[0-9a-f]{64}$/);
 assert.ok(result.expires_in_seconds<=300);
 assert.equal(h.db.started,0,'viewing must not start a mutation transaction');
 assert.match(h.calls[0].sql,/status='pending_review'/);
 assert.match(h.calls[0].sql,/expires_on>=\?/);
 assert.equal(h.calls[0].args[0],'42');
});
test('Only Admin can preview or approve; feature OFF refuses preview',async()=>{
 const h=harness();
 await assert.rejects(()=>F.preview(h.db,teacher,env,42),e=>e.status===403);
 await assert.rejects(()=>F.approve(h.db,teacher,{student_id:42,review_token:'x'},env),e=>e.status===403);
 await assert.rejects(()=>F.preview(h.db,admin,{},42),e=>e.status===403);
 assert.equal(h.calls.length,0);
});
test('Reviewing exactly the same saved ciphertext approves and audits a single state transition',async()=>{
 const h=harness();
 const viewed=await F.preview(h.db,admin,env,42);
 const result=await F.approve(h.db,admin,{student_id:42,review_token:viewed.review_token},env);
 assert.deepEqual(result,{ok:true,student_id:'42',status:'approved',recognition_enabled:false});
 assert.equal(h.db.started,1);assert.equal(h.db.commits,1);assert.equal(h.db.rollbacks,0);
 const update=h.calls.find(x=>x.sql.startsWith('UPDATE face_enrollments'));
 assert.match(update.sql,/status='approved'/);
 assert.match(update.sql,/status='pending_review'/);
 assert.match(update.sql,/sample_sha256=\?/);
 assert.ok(h.calls.some(x=>x.sql.startsWith('INSERT INTO face_enrollment_audit')&&x.args[2]==='sample_approved'));
});
test('A replaced image nonce cannot reuse an earlier approval and rolls back',async()=>{
 const h=harness({changeNonce:true});
 const viewed=await F.preview(h.db,admin,env,42);
 await assert.rejects(()=>F.approve(h.db,admin,{student_id:42,review_token:viewed.review_token},env),
  e=>e.status===409);
 assert.equal(h.db.started,1);assert.equal(h.db.commits,0);assert.equal(h.db.rollbacks,1);
 assert.equal(h.calls.some(x=>x.sql.startsWith('UPDATE face_enrollments')),false);
});
test('No pending image, bad token and non-admin requests cannot approve',async()=>{
 const missing=harness({wrongState:true});
 await assert.rejects(()=>F.preview(missing.db,admin,env,42),e=>e.status===409);
 await assert.rejects(()=>F.approve(missing.db,admin,{student_id:42,review_token:'invalid'},env),e=>e.status===400);
 assert.equal(missing.db.started,0);
});
test('Production routing provides protected preview and approval; no public decrypt endpoint',()=>{
 const server=src('server.cjs'),bridge=src('legacy-compat-preview.js');
 const adapter=src('rd-care-face-pilot-adapter.cjs'),ui=src('rd-care-face-enrollment-ui.js');
 assert.match(server,/F\.preview\(db,u,cfg\.env/);
 assert.match(server,/F\.approve\(db,u/);
 assert.match(bridge,/face-enrollment\/preview/);
 assert.match(bridge,/face-enrollment\/approve/);
 assert.match(adapter,/preview:id=>api/);
 assert.match(adapter,/approve:body=>api/);
 assert.match(ui,/data-enroll-preview/);
 assert.match(ui,/data-enroll-review-ack/);
 assert.match(ui,/current\.approve\(\{student_id:sid,review_token:token\}\)/);
 assert.match(ui,/await refresh\(\{kind:'approve',studentId:sid\}\)/);
 assert.match(ui,/removeAttribute\('src'\)/);
 assert.doesNotMatch(server,/\/api\/face-enrollment\/image|\/api\/face-enrollment\/decrypt/);
 assert.match(src('legacy-preview.cjs'),/face-enrollment\.js\?rd_face=enroll_03_review_approval/);
});
