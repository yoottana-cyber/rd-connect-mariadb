'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const Preview=require('../src/legacy-preview.cjs');
const Guard=require('../src/rd-care-portal-read-timeout.cjs');
const V3=require('../src/rd-care-student-dashboard-v3-ui.cjs');
function asset(name,mode='live'){
 const result={status:0,body:'',headers:{}};
 const res={writeHead(status,headers){result.status=status;result.headers=headers},
  end(payload){result.body=String(payload||'')}};
 const cfg={mount:'/',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const reply=(res,status,data)=>{result.status=status;result.body=JSON.stringify(data);return true};
 assert.equal(Preview.preview({method:'GET'},res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'"}),reply),true);
 return result;
}
test('student/guardian GET now times out but never cancels or retries POST writes',()=>{
 const raw=read('legacy-original-web/portal-ui.js');
 const guarded=Guard.patch('portal-ui.js',raw);
 assert.notEqual(guarded,raw);
 assert.equal(Guard.patch('portal-ui.js',guarded),guarded);
 assert.equal(Guard.patch('app.js',raw),raw);
 assert.match(guarded,/const abort=method==='GET'/);
 assert.match(guarded,/setTimeout\(\(\)=>abort\.abort\(\),15000\)/);
 assert.match(guarded,/if\(abort\?\.signal\.aborted\)/);
 assert.match(guarded,/clearTimeout\(timeout\)/);
 assert.match(guarded,/if\(!response\.ok\)/);
 assert.doesNotMatch(guarded,/setInterval\(\(\)=>call\(/);
});
test('served original portal keeps sign-in and V3, includes guarded read-only loading',()=>{
 const served=asset('portal-ui.js');
 assert.equal(served.status,200);
 assert.match(served.body,/RD_CARE_PORTAL_READ_TIMEOUT_V1/);
 assert.match(served.body,/function studentV3FallbackMarkup\(\)/);
 assert.match(served.body,/data-v3-retry/);
 assert.match(served.body,/studentV3Load\(\)/);
 assert.match(served.body,/function createPortalUi\(/);
 assert.equal((served.body.match(/data-student-dashboard="v3"/g)||[]).length,1);
 assert.doesNotThrow(()=>new Function(served.body.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
});
test('V3 failure returns a real menu rather than trapping guardian and student on a spinner',()=>{
 const code=read('src/rd-care-student-dashboard-v3-ui.cjs');
 assert.match(code,/if\(v\?\.error&&!v\.loading\)return studentV3FallbackMarkup\(\)/);
 assert.match(code,/data-portal-open=/);
 assert.match(code,/data-v3-retry/);
 assert.match(code,/data-v3-fallback/);
 assert.match(code,/state\.records\?\.daily/);
 assert.equal((code.match(/data-student-dashboard=\\?"v3\\?"/g)||[]).length,1);
 const html=asset('index.html').body;
 assert.match(html,/ui-portal-recovery\.js\?rd_portal=/);
});
test('separate same-origin startup recovery script handles stale bootstrap without forcing logout',()=>{
 const recovery=asset('ui-portal-recovery.js');
 assert.equal(recovery.status,200);
 assert.match(recovery.headers['Content-Type'],/javascript/);
 assert.match(recovery.headers['Cache-Control'],/no-store/);
 assert.match(recovery.body,/querySelector\('\.loading'\)/);
 assert.match(recovery.body,/getRegistration/);
 assert.match(recovery.body,/replaceChildren/);
 assert.doesNotMatch(recovery.body,/localStorage\.clear|sessionStorage\.clear|unregister\(/);
 assert.doesNotThrow(()=>new Function(recovery.body));
 assert.equal(asset('ui-portal-recovery.js','lab').status,404);
});
