'use strict';
// One-time school release preparation, NOT a third-party runtime dependency.
// This downloads an explicitly pinned browser runtime and only the three
// face models used for opt-in recognition. The school hosts all files itself.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const VERSION='3.3.6';
const BASE='https://cdn.jsdelivr.net/npm/@vladmandic/human@'+VERSION+'/';
const MODEL_NAMES=['blazeface','facemesh','faceres'];
const DEST=path.resolve(__dirname,'../src/rd-care-human-assets');
const HOSTS=new Set(['cdn.jsdelivr.net']);
async function receive(relative,directory,min=100,max=15000000){
 if(!/^(?:dist\/human\.js|models\/[a-z0-9._-]+)$/.test(relative)||
    relative.includes('..'))throw Error('invalid model asset name');
 const reply=await fetch(BASE+relative,{redirect:'follow',signal:AbortSignal.timeout(120000)});
 const url=new URL(reply.url);
 if(!reply.ok||url.protocol!=='https:'||!HOSTS.has(url.hostname))
  throw Error('Model asset unavailable over approved HTTPS: '+relative+' HTTP '+reply.status);
 let size=0;const hash=crypto.createHash('sha256');
 const parts=[];
 for await(const chunk of reply.body){
  size+=chunk.length;if(size>max)throw Error('Model download exceeded size limit: '+relative);
  hash.update(chunk);parts.push(Buffer.from(chunk));
 }
 if(size<min)throw Error('Model asset unexpectedly short: '+relative);
 const bytes=Buffer.concat(parts);
 const filename=path.basename(relative);
 fs.writeFileSync(path.join(directory,filename),bytes,{flag:'wx',mode:0o644});
 return {file:filename,bytes:size,sha256:hash.digest('hex')};
}
async function main(){
 const temp=fs.mkdtempSync(path.join(path.dirname(DEST),'.human-install-'));
 let installed=false;
 try{
  const files=[];
  files.push(await receive('dist/human.js',temp,100000,12000000));
  if(!fs.readFileSync(path.join(temp,'human.js'),'utf8').includes('Human'))
   throw Error('Unexpected Human browser bundle');
  for(const model of MODEL_NAMES){
   const manifest='models/'+model+'.json';
   files.push(await receive(manifest,temp,500,1000000));
   const data=JSON.parse(fs.readFileSync(path.join(temp,model+'.json'),'utf8'));
   const paths=[...new Set((data.weightsManifest||[]).flatMap(g=>g.paths||[]))];
   if(!paths.length||paths.length>12)throw Error('Unexpected weights manifest for '+model);
   for(const shard of paths){
    if(!/^[a-z0-9._-]+\.bin$/i.test(shard)||shard.includes('..'))
     throw Error('Unapproved model weight path: '+model);
    if(!files.some(x=>x.file===shard))
     files.push(await receive('models/'+shard,temp,1000,25000000));
   }
  }
  fs.writeFileSync(path.join(temp,'manifest.json'),JSON.stringify({
   library:'@vladmandic/human',version:VERSION,
   model:'faceres',face_descriptor_dimensions:1024,
   files,created_at:new Date().toISOString()
  },null,2)+'\n',{flag:'wx'});
  const backup=DEST+'-previous';
  if(fs.existsSync(backup))throw Error('Move the previous backup first: '+backup);
  const previous=fs.existsSync(DEST);
  if(previous)fs.renameSync(DEST,backup);
  try{fs.renameSync(temp,DEST);installed=true}
  catch(error){if(previous)fs.renameSync(backup,DEST);throw error}
  process.stdout.write('READY: '+DEST+'\n');
  process.stdout.write('Deploy this entire folder into the same server src/ path.\n');
  process.stdout.write('Requires explicit school authorization, consent and the SQL migration before enabling matching.\n');
 }finally{if(!installed)fs.rmSync(temp,{recursive:true,force:true})}
}
if(require.main===module)main().catch(e=>{console.error('FACE_RECOGNITION_SETUP_FAILED: '+e.message);process.exitCode=1});
module.exports={VERSION,BASE,MODEL_NAMES,DEST,receive};
