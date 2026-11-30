'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const R=require('../src/rd-care-face-recognition.cjs');
const validKey='a'.repeat(64);
const goodEnv={RD_FACE_ENROLLMENT_ENABLED:'1',
 RD_FACE_RECOGNITION_ENABLED:'1',RD_FACE_ENROLLMENT_KEY:validKey};
const completeModel=()=>({isFile:()=>true,size:200000});
function db(result=[]){
 const executed=[];
 return {executed,async execute(sql,args){executed.push({sql,args});return [result]}};
}
test('readiness distinguishes feature OFF and missing encryption key without DB reads',async()=>{
 const d=db();
 assert.deepEqual(await R.checkReadiness(d,{
  RD_FACE_ENROLLMENT_ENABLED:'1',RD_FACE_RECOGNITION_ENABLED:'0'
 }),{enabled:false,reason:'feature_disabled'});
 assert.deepEqual(await R.checkReadiness(d,{
  ...goodEnv,RD_FACE_ENROLLMENT_KEY:'invalid'
 }),{enabled:false,reason:'encryption_key_missing'});
 assert.equal(d.executed.length,0);
});
test('readiness checks the migration and separate recognition-consent column',async()=>{
 const d=db();
 const result=await R.checkReadiness(d,goodEnv,completeModel);
 assert.equal(result.enabled,true);
 assert.equal(result.model_version,R.MODEL);
 assert.equal(result.dimensions,1024);
 assert.equal(result.attendance_write,false);
 assert.match(d.executed[0].sql,/recognition_expires_on/);
});
test('missing and outdated schema return precise installation reasons',async()=>{
 const missing={async execute(){const e=new Error('missing');e.code='ER_NO_SUCH_TABLE';throw e}};
 const outdated={async execute(){const e=new Error('old');e.code='ER_BAD_FIELD_ERROR';throw e}};
 assert.deepEqual(await R.checkReadiness(missing,goodEnv),
  {enabled:false,reason:'schema_missing'});
 assert.deepEqual(await R.checkReadiness(outdated,goodEnv),
  {enabled:false,reason:'schema_outdated'});
});
test('missing local Human models are listed without exposing encryption keys',async()=>{
 const seen=[];
 const result=await R.checkReadiness(db(),goodEnv,file=>{
  seen.push(file);
  if(file.endsWith('faceres.bin'))throw Error('ENOENT');
  return completeModel();
 });
 assert.equal(result.enabled,false);
 assert.equal(result.reason,'model_assets_missing');
 assert.deepEqual(result.missing_files,['faceres.bin']);
 assert.ok(seen.length>=7);
 assert.ok(!JSON.stringify(result).includes(validKey));
});
test('database connection failure is not misreported as absent tables',async()=>{
 const disconnected={async execute(){const e=new Error('offline');e.code='ECONNREFUSED';throw e}};
 await assert.rejects(()=>R.checkReadiness(disconnected,goodEnv),
  e=>e.code==='ECONNREFUSED');
});
test('non-admins are denied readiness while feature is OFF',async()=>{
 await assert.rejects(()=>R.status(db(),{id:3,role:'teacher'},goodEnv),
  e=>e.status===403);
});
test('client lists Thai remedies and uses real digit regex for consent dates',()=>{
 const client=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-recognition-ui.js'),'utf8');
 for(const reason of ['schema_missing','schema_outdated','model_assets_missing',
  'encryption_key_missing','feature_disabled','threshold_invalid'])
  assert.ok(client.includes(reason));
 const slash=String.fromCharCode(92);
 assert.ok(client.includes('/^'+slash+'d{4}-'+slash+'d{2}-'+slash+'d{2}$/'));
 assert.ok(!client.includes('/^'+slash+slash+'d{4}'),
  'consent date regexp must not double-escape the digit class');
 assert.match(client,/state\.ready=true/);
});
