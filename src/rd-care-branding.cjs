'use strict';
// RD Care is presentation-only branding. The byte-for-byte original web files
// remain verifiable against legacy-original-manifest.sha256. Application IDs,
// SQL, API routing, cookie names, storage keys and service worker scopes do not
// change when the public name changes.
const SHOW_NAME='RD Care';
const FULL_NAME='RD Care โรงเรียนรัษฎา';
const BRAND='RD CONNECT';
const FILES=new Set([
 'index.html','app.js','portal-ui.js','mobile-nav.js','navigation-ui.js',
 'pwa-role.js','pwa-client.js','pwa-updates.js','sw.js','push-intro.js',
 'notification-settings.js','guardian-push.js','portal-admin.js',
 'school-settings.js','student-affairs.js','student-message-ui.js',
 'late-gate.js','teacher-daily-work.js','score-recording.js',
 'teacher-score-monitor.js','score-history.js','student-statistics.js'
]);
const ROLES=Object.freeze({
 'manifest-staff.webmanifest':{name:FULL_NAME+' • ครูและบุคลากร',short_name:'RD Care ครู'},
 'manifest-student.webmanifest':{name:FULL_NAME+' • นักเรียน',short_name:'RD Care นร.'},
 'manifest-guardian.webmanifest':{name:FULL_NAME+' • ผู้ปกครอง',short_name:'RD Care ผปค.'},
 'manifest.webmanifest':{name:FULL_NAME,short_name:SHOW_NAME}
});
function branding(name,source){
 const input=String(source);
 if(Object.hasOwn(ROLES,name)){
  const obj=JSON.parse(input);
  const before={id:obj.id,start_url:obj.start_url,scope:obj.scope};
  obj.name=ROLES[name].name;
  obj.short_name=ROLES[name].short_name;
  if(typeof obj.description==='string')
   obj.description=obj.description.replaceAll(BRAND,SHOW_NAME);
  if(obj.id!==before.id||obj.start_url!==before.start_url||obj.scope!==before.scope)
   throw Error('rd_care_manifest_identity_changed');
  return JSON.stringify(obj,null,2)+'\n';
 }
 if(!FILES.has(name))return input;
 let output=input.replaceAll(BRAND,SHOW_NAME);
 if(name==='index.html'){
  // Bust only the portal stylesheet URL; preserve PWA IDs, app.js and signed originals.
  output=output.replace('href="./portal-mobile.css"',
   'href="./portal-mobile.css?rd_dashboard=20261113_qr_v1&rd_semester=20261113_v1&rd_student_v3=20261113_v1"');
  // Keep the visible product title concise without editing original markup.
  output=output.replace(
   /<title>RD Care — ระบบสารสนเทศเพื่อการติดตาม ดูแล และส่งเสริมนักเรียน โรงเรียนรัษฎา<\/title>/,
   '<title>'+FULL_NAME+'</title>');
 }
 return output;
}
module.exports={branding,SHOW_NAME,FULL_NAME,FILES,ROLES};
