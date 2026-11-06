'use strict';
// A public, opaque release ID built from code files only. Never reads .env,
// student records, passwords or database data.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const FILES=[
 'src/server.cjs','src/legacy-preview.cjs','src/legacy-live-ui.cjs',
 'legacy-original-web/app.js','legacy-original-web/portal-ui.js',
 'legacy-original-web/guardian-push.js','legacy-original-web/pwa-updates.js',
 'public/sw.js'
];
function compute(root=path.resolve(__dirname,'..')){
 const hash=crypto.createHash('sha256');
 for(const file of FILES){
  hash.update(file+'\0');
  const filename=path.resolve(root,file);
  try{hash.update(fs.readFileSync(filename))}
  catch(error){
   if(error.code!=='ENOENT')throw error;
   hash.update('missing');
  }
  hash.update('\0');
 }
 return hash.digest('hex').slice(0,20);
}
// Captured at Node startup; the server is restarted after each code release.
const version=compute();
module.exports={version,compute,FILES};
