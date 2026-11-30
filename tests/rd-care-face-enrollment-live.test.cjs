'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Server=require('../src/server.cjs');
const Face=require('../src/rd-care-face-enrollment.cjs');
const Adapter=require('../src/rd-care-face-pilot-adapter.cjs');

const pilot=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.js'),'utf8');
const ui=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-enrollment-ui.js'),'utf8');
const preview=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
const migration=fs.readFileSync(path.resolve(__dirname,'../db/019_face_enrollment_optin.sql'),'utf8');

function config(){
 return Server.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_OPERATION_MODE:'live',RD_CARE_UI_VERSION:'v3',
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
  RD_FACE_ENROLLMENT_ENABLED:'1'
 });
}
async function request(cfg,name){
 const out={};
 const req={url:'/web/rd-connect-rebuild-lab/'+name,method:'GET',headers:{}};
 const res={
  writeHead(status,headers){out.status=status;out.headers=headers},
  end(body){out.body=Buffer.isBuffer(body)?body.toString('utf8'):String(body||'')}
 };
 const pool={getConnection(){throw Error('static face UI must not access school database')}};
 await Server.handle(req,res,{p:pool,cfg});return out;
}
test('admin live enrollment menu is a real registration screen and not a simulation',async()=>{
 const cfg=config();
 const html=await request(cfg,'index.html?login=staff');
 const app=await request(cfg,'app.js');
 const js=await request(cfg,'face-enrollment.js');
 assert.equal(html.status,200);
 assert.equal(app.status,200);
 assert.equal(js.status,200);
 assert.match(html.body,/face-enrollment\.js\?rd_face=/);
 assert.match(app.body,/\['facePilot','ลงทะเบียนใบหน้านักเรียน','📷'\]/);
 assert.match(app.body,/enrollment:state\.user\?\.role==='admin'\?/);
 assert.doesNotMatch(app.body,/\['facePilot','ทดลองกล้องสแกนใบหน้า','📷'\]/);
 assert.match(pilot,/if\(realEnrollment\)\{/);
 assert.match(pilot,/manual\.textContent='แสดงชื่อที่เจ้าหน้าที่เลือกบนกล้อง'/);
 assert.match(pilot,/host\.querySelector\('\.rd-face-pilot-session'\)\?\.remove\(\)/);
 assert.match(preview,/RD_FACE_ENROLLMENT_ENABLED==='1'/);
});
test('metadata confirms encrypted persisted sample without returning bytes, hashes or keys',async()=>{
 const calls=[];
 const db={async execute(sql,args){
  calls.push({sql,args});
  return [[{student_id:42,status:'pending_review',consent_reference:'CONSENT-2026-42',
   sample_present:1}]];
 }};
 const result=await Face.status(db,{role:'admin',id:1},{
  RD_FACE_ENROLLMENT_ENABLED:'1',
  RD_FACE_ENROLLMENT_KEY:'a'.repeat(64)
 },42);
 assert.equal(result.enabled,true);
 assert.equal(result.recognition_enabled,false);
 assert.equal(result.record.sample_present,true);
 assert.equal(result.record.sample_cipher,undefined);
 assert.equal(result.record.sample_sha256,undefined);
 assert.equal(calls.length,1);
 assert.match(calls[0].sql,/sample_cipher IS NOT NULL/);
 assert.match(calls[0].sql,/sample_nonce IS NOT NULL/);
 assert.match(calls[0].sql,/sample_tag IS NOT NULL/);
 assert.match(calls[0].sql,/WHERE student_id=\? LIMIT 1/);
 assert.deepEqual(calls[0].args,['42']);
});
test('revoked and incomplete encrypted records are never marked persisted',async()=>{
 for(const state of [{status:'revoked',sample_present:0},{status:'pending_review',sample_present:0}]){
  const db={async execute(){return [[{student_id:42,...state}]]}};
  const result=await Face.status(db,{role:'admin',id:1},{
   RD_FACE_ENROLLMENT_ENABLED:'1',RD_FACE_ENROLLMENT_KEY:'a'.repeat(64)
  },42);
  assert.equal(result.record.sample_present,false);
 }
});
test('UI verifies POST via protected GET, never automatically retries an uncertain POST',()=>{
 assert.match(ui,/await current\.register\(payload\)/);
 // Both paths must verify the POST result by a fresh protected GET:
 // legacy photo-only registration -> register; one-step photo+descriptor -> ready.
 assert.match(ui,/await current\.registerReady\(payload\)/);
 assert.match(ui,/await current\.register\(payload\)/);
 assert.match(ui,/await refresh\(\{kind:oneStep\?'ready':'register'/);
 assert.match(ui,/expected\?\.kind==='ready'/);
 assert.match(ui,/expected\?\.kind==='register'/);
 assert.match(ui,/ai\?\.trained===true/);
 assert.match(ui,/sent=true/);
 assert.doesNotMatch(ui,/catch\s*\([^)]*\)\s*\{[^}]*await current\.registerReady\(/s);
 assert.match(ui,/record\?\.sample_present===true/);
 assert.match(ui,/String\(record\.consent_reference\)===expected\.ref/);
 assert.match(ui,/await current\.revoke\(\{student_id:id\}\)/);
 assert.match(ui,/await refresh\(\{kind:'revoke'/);
 assert.match(ui,/data-enroll-check/);
 assert.ok(ui.indexOf("'</form>',")<ui.indexOf("data-enroll-check"),
  'read-only status retry remains visible even when enrollment form is hidden');
 assert.match(ui,/ตรวจสอบสถานะก่อน/);
 assert.doesNotMatch(pilot,/\bfetch\s*\(|MediaRecorder|toDataURL|toBlob/);
});
test('registration remains Admin-only, opt-in, audited and supported by additive migration',()=>{
 assert.match(migration,/CREATE TABLE IF NOT EXISTS face_enrollments/);
 assert.match(migration,/CREATE TABLE IF NOT EXISTS face_enrollment_audit/);
 assert.match(migration,/sample_cipher MEDIUMBLOB/);
 assert.match(ui,/guardian_consent_verified/);
 assert.match(ui,/student_assent_verified/);
 const source=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-enrollment.cjs'),'utf8');
 assert.match(source,/if\(u\?\.role!=='admin'\)/);
 assert.match(source,/aes-256-gcm/);
 assert.match(source,/await db\.commit\(\)/);
 assert.match(source,/sample_cipher=NULL/);
 assert.match(Adapter.patch.toString(),/productionEnrollment/);
});
