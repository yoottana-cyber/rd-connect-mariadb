'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Ready=require('../src/rd-care-face-readiness.cjs');
const Server=require('../src/server.cjs');

function config(flag='1',version='v3'){
 return Server.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_OPERATION_MODE:'live',RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',
  RD_CARE_UI_VERSION:version,RD_FACE_PILOT_ENABLED:flag
 });
}
async function request(cfg,url){
 const out={};
 const req={url:'/web/rd-connect-rebuild-lab/original-ui/'+url,method:'GET',headers:{}};
 const res={
  writeHead(status,headers){out.status=status;out.headers=headers},
  end(val){out.body=Buffer.isBuffer(val)?val.toString('utf8'):String(val||'')}
 };
 await Server.handle(req,res,{cfg,p:{
  getConnection(){throw Error('diagnostic may not access school MariaDB')}
 }});
 return out;
}
test('readiness reports exactly which local assets are missing',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'rd-face-readiness-'));
 try{
  const state=Ready.inspect(root);
  assert.equal(state.ready,false);
  assert.equal(state.version,'1.2.3');
  assert.equal(state.missing.length,6);
  assert.deepEqual(state.invalid,['manifest.json']);
  assert.equal(state.message,'missing_model_files');
  const folder=path.join(root,'rd-care-face-assets');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder,'manifest.json'),
   JSON.stringify({version:'1.2.3',files:[]}));
  fs.writeFileSync(path.join(folder,'vision_bundle.mjs'),'broken');
  const next=Ready.inspect(root);
  assert.ok(next.invalid.includes('manifest.json'));
  assert.ok(next.invalid.includes('vision_bundle.mjs'));
  assert.equal(next.ready,false);
 }finally{fs.rmSync(root,{force:true,recursive:true})}
});
test('status JSON and JS module never disclose student information or access DB',async()=>{
 const cfg=config();
 const json=await request(cfg,'face-pilot-ready.json');
 const mod=await request(cfg,'face-pilot-ready.mjs');
 assert.equal(json.status,200);
 assert.equal(mod.status,200);
 assert.match(json.headers['Content-Type'],/application\/json/);
 assert.match(mod.headers['Content-Type'],/text\/javascript/);
 const obj=JSON.parse(json.body);
 assert.equal(typeof obj.ready,'boolean');
 assert.deepEqual(Object.keys(obj).sort(),['invalid','message','missing','ready','version']);
 assert.ok(mod.body.startsWith('export default Object.freeze('));
 assert.ok(mod.body.includes('"ready":'+obj.ready));
 assert.equal(json.headers['Cache-Control'],'no-store');
 assert.doesNotMatch(json.body,/student_no|password|student_name|secret|cookie|database/i);
});
test('status routes disabled when pilot OFF or runtime is V2',async()=>{
 for(const cfg of [config('0'),config('1','v2')]){
  assert.equal((await request(cfg,'face-pilot-ready.json')).status,404);
  assert.equal((await request(cfg,'face-pilot-ready.mjs')).status,404);
 }
});
test('pilot differentiates unavailable files from Safari WASM startup errors without uploading frames',()=>{
 const script=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.js'),'utf8');
 const preview=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
 assert.match(script,/await import\('\.\/face-pilot-ready\.mjs\?rd_face=mp02'\)/);
 assert.match(script,/ไฟล์โมเดลบนเซิร์ฟเวอร์ขาดหรือไม่ถูกต้อง/);
 assert.match(script,/ไฟล์โมเดลครบ แต่ Safari เริ่มระบบไม่ได้/);
 assert.match(script,/src\/rd-care-face-assets ทั้งโฟลเดอร์/);
 assert.match(preview,/face-pilot\.js\?rd_face=pilot_09_recognition_candidates/);
 assert.match(preview,/face-pilot\.css\?rd_face=pilot_09_recognition_candidates/);
 assert.doesNotMatch(script,/\bfetch\s*\(|XMLHttpRequest|sendBeacon|MediaRecorder|toDataURL|toBlob/);
});
