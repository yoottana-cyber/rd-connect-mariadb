'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs'),Preview=require('../src/legacy-preview.cjs');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('real portal compatibility pipeline serves the semester student home, not archived RAR home',()=>{
 const original=read('legacy-original-web/portal-ui.js');
 const compatibility=Preview.patchPortalUi(original).text;
 const live=Live.cleanLiveUi('portal-ui.js',compatibility);
 assert.match(live,/RD_CARE_SEMESTER_STUDENT_HOME_V1/);
 assert.match(live,/data-rd-student-home-release="semester-20261113-v3"/);
 assert.match(live,/studentSemesterHome\(\)/);
 assert.match(live,/data-portal-semester-scope/);
 assert.match(live,/data-portal-student-update/);
 assert.match(live,/querySelector\('\[data-portal-student-update\]'\)/);
 assert.match(live,/rd_ui_refresh/);
 assert.match(live,/ตรวจสอบอัปเดต/);
 assert.match(live,/api\/portal\/semester-summary/);
 assert.doesNotMatch(live,/RD_CARE_STUDENT_ALLTIME_HOME_V1/);
 assert.doesNotThrow(()=>new Function(live.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
});
test('mobile entry imports use release fingerprint and service worker changes with deployment',()=>{
 const js=Live.cleanLiveUi('app.js',read('legacy-original-web/app.js'));
 const version=require('../src/web-release.cjs').version;
 assert.match(js,/portal-ui\.js\?rd_late_qr=20261113_v3/);
 assert.match(js,/rd_build=/);
 assert.ok(js.includes('rd_build='+version));
 const preview=read('src/legacy-preview.cjs');
 assert.match(preview,/freshEntry=.*rd_build=.*WebRelease\.version/);
 assert.match(preview,/RD_CARE_BUILD/);
 const server=read('src/server.cjs');
 assert.match(server,/api\/ui-build/);
 assert.match(server,/student_dashboard:active&&exists\?'semester':'inactive'/);
 assert.match(server,/Buffer\.concat\(\[fs\.readFileSync\(file\),Buffer\.from/);
 assert.match(server,/RD_CARE_BUILD/);
});

test('LIVE school checks for updates even when Push delivery is disabled',()=>{
 const config={mount:'/web/rd-connect-rebuild-lab',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
  RD_OPERATION_MODE:'live',RD_PUSH_DELIVERY_ENABLED:'0'
 }};
 const res={status:null,body:''};
 const handled=Preview.preview({method:'GET'},{
  writeHead(status){res.status=status},
  end(bytes){res.body=String(bytes||'')}
 },{pathname:'/original-ui/pwa-updates.js'},config,
 ()=>({'Content-Security-Policy':"script-src 'self'"}),
 (_r,status,value)=>{res.status=status;res.body=JSON.stringify(value);return true});
 assert.equal(handled,true);
 assert.equal(res.status,200);
 assert.match(res.body,/RD_PWA_RELEASE_V50/);
 assert.match(res.body,/api\/app-version/);
 assert.match(res.body,/serviceWorker\.register/);
 assert.doesNotMatch(res.body,/return null; \/\/ Disable service-worker installation inside the read-only LAB preview/);
 const lab={...config,env:{...config.env,RD_OPERATION_MODE:'lab'}};
 const blocked={status:null,body:''};
 Preview.preview({method:'GET'},{
  writeHead(status){blocked.status=status},
  end(bytes){blocked.body=String(bytes||'')}
 },{pathname:'/original-ui/pwa-updates.js'},lab,
 ()=>({'Content-Security-Policy':"script-src 'self'"}),
 (_r,status,value)=>{blocked.status=status;blocked.body=JSON.stringify(value);return true});
 assert.equal(blocked.status,200);
 assert.match(blocked.body,/Disable service-worker installation inside the read-only LAB preview/);
});
