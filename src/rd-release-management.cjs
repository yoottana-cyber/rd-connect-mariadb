'use strict';
// Release fingerprint covers the *whole* runtime tree, not a short arbitrary
// list of files. It never reads DB, .env, credentials, logs, or backups.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const FOLDERS=['src','public','legacy-original-web'];
const TOP_FILES=['app.js','package.json'];
const MANIFEST='src/rd-release-build.json';
const SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function runtimeFiles(root=path.resolve(__dirname,'..')){
 const files=[];
 function visit(rel){
  const filename=path.join(root,rel),stat=fs.lstatSync(filename);
  if(stat.isSymbolicLink())throw Error('release_symlink_not_allowed');
  if(stat.isDirectory()){
   for(const entry of fs.readdirSync(filename).sort()){
    if(entry.startsWith('.'))continue;
    visit(rel+'/'+entry);
   }
  }else if(stat.isFile()){
   if(rel!==MANIFEST)files.push(rel.split(path.sep).join('/'));
  }else throw Error('release_nonregular_file');
 }
 for(const f of TOP_FILES)visit(f);
 for(const f of FOLDERS)visit(f);
 return files.sort();
}
function inventory(root=path.resolve(__dirname,'..')){
 return runtimeFiles(root).map(name=>({path:name,sha256:hash(fs.readFileSync(path.join(root,name)))}));
}
function fingerprintFrom(items){
 const state=crypto.createHash('sha256');
 for(const entry of items){state.update(entry.path+'\0'+entry.sha256+'\n');}
 return state.digest('hex').slice(0,20);
}
function fingerprint(root=path.resolve(__dirname,'..')){
 return fingerprintFrom(inventory(root));
}
function build(root,{commit,base=null,created_at=new Date().toISOString()}={}){
 if(!COMMIT.test(String(commit||''))||(base!==null&&!COMMIT.test(String(base))))
  throw Error('invalid_release_git_commit');
 const files=inventory(root);
 return {schema:1,commit,base,created_at,fingerprint:fingerprintFrom(files),
  files};
}
function safeManifest(raw){
 if(!raw||raw.schema!==1||!COMMIT.test(raw.commit)||
    (raw.base!==null&&raw.base!==undefined&&!COMMIT.test(raw.base))||
    !/^[a-f0-9]{20}$/.test(raw.fingerprint)||!Array.isArray(raw.files)||
    !raw.files.length||raw.files.length>5000)return false;
 const allowed=(name)=>typeof name==='string'&&
  (TOP_FILES.includes(name)||FOLDERS.some(p=>name.startsWith(p+'/')))&&
  !name.split('/').some(part=>!part||part==='.'||part==='..'||part.startsWith('.'))&&
  name!==MANIFEST;
 const seen=new Set();
 for(const x of raw.files){
  if(!x||!allowed(x.path)||!SHA.test(x.sha256)||seen.has(x.path))return false;
  seen.add(x.path);
 }
 return raw.files.every((x,i)=>i===0||raw.files[i-1].path<x.path)&&
  raw.fingerprint===fingerprintFrom(raw.files);
}
function readBuild(root=path.resolve(__dirname,'..')){
 try{
  const raw=JSON.parse(fs.readFileSync(path.join(root,MANIFEST),'utf8'));
  return safeManifest(raw)?raw:null;
 }catch{return null}
}
function diagnose(root=path.resolve(__dirname,'..'),startupFingerprint){
 const build=readBuild(root);
 const current=inventory(root),fingerprintNow=fingerprintFrom(current);
 const started=startupFingerprint||fingerprintNow;
 if(!build)return {status:'UNVERIFIED',reason:'build_manifest_missing_or_invalid',
  startup_fingerprint:started,current_fingerprint:fingerprintNow,file_count:current.length,
  restart_required:started!==fingerprintNow};
 const expected=new Map(build.files.map(e=>[e.path,e.sha256]));
 const observed=new Map(current.map(e=>[e.path,e.sha256]));
 const missing=[],changed=[],extra=[];
 for(const [name,digest] of expected){
  if(!observed.has(name))missing.push(name);
  else if(observed.get(name)!==digest)changed.push(name);
 }
 for(const name of observed.keys())if(!expected.has(name))extra.push(name);
 // Files that exist only on the server (e.g. locally managed Push modules)
 // must never be deleted automatically or silently counted as a verified build.
 // Distinguish their warning from missing/changed tracked runtime files.
 const trackedMatch=!missing.length&&!changed.length;
 const restartRequired=started!==fingerprintNow;
 const status=!trackedMatch||restartRequired?'MISMATCH':
  extra.length?'EXTRA_FILES':'VERIFIED';
 return {status,
  commit:build.commit,base:build.base,created_at:build.created_at,
  expected_fingerprint:build.fingerprint,startup_fingerprint:started,
  current_fingerprint:fingerprintNow,file_count:current.length,
  expected_files:build.files.length,
  missing:missing.slice(0,30),changed:changed.slice(0,30),extra:extra.slice(0,30),
  mismatch_count:missing.length+changed.length+extra.length,
  tracked_files_match:trackedMatch,
  restart_required:restartRequired};
}
module.exports={FOLDERS,TOP_FILES,MANIFEST,hash,runtimeFiles,inventory,
 fingerprint,fingerprintFrom,build,safeManifest,readBuild,diagnose};
