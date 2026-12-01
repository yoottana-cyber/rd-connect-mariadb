'use strict';
const fs=require('node:fs'),path=require('node:path');
const VERSION='1.7.15';
const files=Object.freeze({
 'face-api.js':[100000,12000000],
 'tiny_face_detector_model-weights_manifest.json':[100,1000000],
 'tiny_face_detector_model.bin':[1000,5000000]
});
function inspect(root=path.join(__dirname,'rd-care-faceapi-assets')){
 const missing=[],invalid=[];
 for(const [name,[min,max]] of Object.entries(files)){
  const file=path.join(root,name);
  try{
   const stat=fs.statSync(file);
   if(!stat.isFile()||stat.size<min||stat.size>max){invalid.push(name);continue}
   if(name.endsWith('.json')){
    const groups=JSON.parse(fs.readFileSync(file,'utf8'));
    const shards=groups.flatMap(g=>g.paths);
    if(shards.length!==1||shards[0]!=='tiny_face_detector_model.bin')invalid.push(name);
   }
  }catch(e){if(e.code==='ENOENT')missing.push(name);else invalid.push(name)}
 }
 return {ready:missing.length===0&&invalid.length===0,version:VERSION,missing,invalid};
}
module.exports={inspect,VERSION,files};
