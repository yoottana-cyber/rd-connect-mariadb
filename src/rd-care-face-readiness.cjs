'use strict';
// Server-side readiness check for public, locally served camera detector binaries.
// Checks files/manifest only; never reads sessions, school records, photos or DB.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const files={
 'vision_bundle.mjs':10000,
 'vision_wasm_internal.js':300000,
 'vision_wasm_internal.wasm':14000000,
 'vision_wasm_module_internal.js':300000,
 'vision_wasm_module_internal.wasm':14000000,
 'blaze_face_short_range.tflite':229746
};
const VERSION='1.2.3';
function inspect(srcRoot=__dirname){
 const root=path.join(srcRoot,'rd-care-face-assets');
 const missing=[],invalid=[];
 let manifest;
 try{
  const file=path.join(root,'manifest.json');
  if(fs.statSync(file).size>16384)throw Error('invalid_manifest');
  manifest=JSON.parse(fs.readFileSync(file,'utf8'));
  if(manifest.version!==VERSION||!Array.isArray(manifest.files)||manifest.files.length!==6)
   throw Error('invalid_manifest');
 }catch{invalid.push('manifest.json')}
 const entries=new Map(Array.isArray(manifest?.files)?manifest.files.map(f=>[f.file,f]):[]);
 for(const [name,minBytes] of Object.entries(files)){
  const filepath=path.join(root,name);
  let st;
  try{st=fs.statSync(filepath)}catch{missing.push(name);continue}
  if(!st.isFile()||st.size<minBytes||st.size>20000000){
   invalid.push(name);continue;
  }
  const record=entries.get(name);
  if(!record||record.bytes!==st.size||!/^[a-f0-9]{64}$/.test(String(record.sha256))){
   invalid.push(name);continue;
  }
  try{
   const hash=crypto.createHash('sha256').update(fs.readFileSync(filepath)).digest('hex');
   if(hash!==record.sha256)invalid.push(name);
  }catch{invalid.push(name)}
 }
 return Object.freeze({ready:missing.length===0&&invalid.length===0,
  version:VERSION,missing,invalid,
  message:missing.length?'missing_model_files':invalid.length?'invalid_or_incomplete_model_assets':'ready'});
}
module.exports={inspect,files,VERSION};
