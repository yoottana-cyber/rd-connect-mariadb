'use strict';
// Build a FULL runtime archive staging folder. No DB, secrets, symlinks, or
// GitHub dependency required. Git diff is informational only, never used to
// decide which production files to omit.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const Release=require('../src/rd-release-management.cjs');
const COMMIT=/^[a-f0-9]{40}$/;
function gitDiff(root,base,commit){
 if(!base)return null;
 const result=cp.execFileSync('git',['diff','--name-only','--no-renames',base,commit,
  '--','src/','public/','legacy-original-web/','app.js','package.json'],{
  cwd:root,encoding:'utf8',timeout:30000,maxBuffer:2*1024*1024});
 return result.split(/\r?\n/).filter(Boolean).sort();
}
function make({root=path.resolve(__dirname,'..'),out,commit,base=null,now}={}){
 if(!COMMIT.test(String(commit||''))||
    (base!==null&&!COMMIT.test(String(base)))||!path.isAbsolute(String(out||'')))
  throw Error('invalid_release_build_arguments');
 root=path.resolve(root);out=path.resolve(out);
 if(out===root||out.startsWith(root+path.sep))
  throw Error('release_stage_must_be_outside_repository');
 // Never erase preexisting files/backup folders; release staging must be new.
 fs.mkdirSync(out,{recursive:false});
 const manifest=Release.build(root,{commit,base,
  created_at:now||new Date().toISOString()});
 for(const {path:relative} of manifest.files){
  const destination=path.join(out,relative);
  fs.mkdirSync(path.dirname(destination),{recursive:true});
  fs.copyFileSync(path.join(root,relative),destination);
 }
 fs.writeFileSync(path.join(out,Release.MANIFEST),
  JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 const changed=gitDiff(root,base,commit);
 fs.writeFileSync(path.join(out,'CHANGED_RUNTIME_FILES.txt'),
  changed===null?'ไม่ระบุ Base Commit จึงยังไม่ทราบว่าชุดไหนเปลี่ยนจากเวอร์ชันที่ Deploy อยู่จริง\n':
  changed.join('\n')+'\n',{flag:'wx'});
 const readme=[
  'RD Care — FULL runtime bundle',
  'Commit: '+commit,'Fingerprint: '+manifest.fingerprint,
  'Base comparison: '+(base||'UNKNOWN — cannot assume last deployed version'),
  'This ZIP contains the complete tracked runtime, not just files in the last commit.',
  'Do NOT upload to server before taking a backup of current runtime files.',
  'Before uploading: inspect existing modified/untracked server files and save them.',
  'WinSCP Local -> Remote; Preview ON; Delete OFF. Never sync .env or MariaDB.',
  'Restart Node.js. Then Admin Dashboard -> Release Status; require VERIFIED.',
  'Also validate /api/health and /api/app-version; read-only DB check.',
  'If verification fails: restore backed-up runtime files, restart Node.js,',
  'and verify the previous version. This does NOT roll back MariaDB data.',
  'Never claim GitHub CI means school server deployed. See repository docs.',
  ''
 ].join('\n');
 fs.writeFileSync(path.join(out,'DEPLOY_INSTRUCTIONS.txt'),readme,{flag:'wx'});
 const rollback=[
  'RD CARE — ROLLBACK PLAN (manual, runtime files only)',
  '1) BEFORE Deploy, download a dated copy of CURRENT server runtime via WinSCP:',
  '   src/, public/, legacy-original-web/, app.js and package.json.',
  '   Keep this backup off-server and outside the public web directory.',
  '   DO NOT rely on a GitHub old commit as an exact server backup.',
  '2) Record the previous /api/app-version, Admin Release Status commit,',
  '   and list of server-only files. Keep .env and DB backups separately.',
  '3) Upload the FULL new runtime ZIP contents using WinSCP Preview ON, Delete OFF.',
  '   Do not delete server-only or custom Push files.',
  '4) If live check fails: restore the saved PRE-DEPLOY runtime snapshot using',
  '   WinSCP Local -> Remote, Preview ON, Delete OFF. Restart Node.js.',
  '5) Check previous app version, health, Admin Release Status, and normal login.',
  '6) This rollback does NOT revert student scores, attendance, accounts or MariaDB;',
  '   database recovery requires a separate approved procedure.',
  '7) Never restore or overwrite .env automatically; check credentials separately.',
  ''
 ].join('\\n');
 fs.writeFileSync(path.join(out,'ROLLBACK_PLAN_TH.txt'),rollback,{flag:'wx'});
 const count=manifest.files.length;
 return {commit,base,fingerprint:manifest.fingerprint,file_count:count,
  compared_files:changed?.length??null,manifest:Release.MANIFEST,out};
}
function cli(argv=process.argv.slice(2),env=process.env){
 const args={};for(let i=0;i<argv.length;i+=2){
  const key=argv[i];if(!['--out','--commit','--base'].includes(key)||!argv[i+1])
   throw Error('usage: --out ABSOLUTE_NEW_DIR --commit FULL_SHA [--base FULL_SHA]');
  args[key]=argv[i+1];
 }
 return make({out:args['--out'],commit:args['--commit'],base:args['--base']||env.RD_RELEASE_BASE||null});
}
if(require.main===module)try{
 console.log('RD_RELEASE_BUNDLE='+JSON.stringify(cli()));
}catch(error){
 console.error('RD_RELEASE_BUNDLE_FAILED='+(
  /^(invalid_release_|release_stage_must_be_outside_repository|EEXIST)/.test(error.message)?
   error.message:'build_input_or_git_error'));
 process.exitCode=1;
}
module.exports={make,cli,gitDiff};
