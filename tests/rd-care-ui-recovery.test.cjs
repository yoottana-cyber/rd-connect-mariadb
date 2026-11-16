'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const Recovery=require('../src/rd-care-ui-recovery.cjs');
const Preview=require('../src/legacy-preview.cjs');
function request(url,method='GET'){
 const headers={},output={status:0,body:null,headers};
 const res={writeHead(status,h){output.status=status;Object.assign(headers,h);},
  end(body){output.body=body}};
 const handled=Recovery.respond({method},res,url,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'"}));
 return {handled,...output};
}
function asset(name){
 const result={status:0,body:''};
 const response={writeHead(status){result.status=status;},end(body){result.body=String(body||'')}};
 Preview.preview({method:'GET'},response,{pathname:'/original-ui/'+name},
 {mount:'/',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'}},
 ()=>({'Content-Security-Policy':"default-src 'self'"}),
 (_,status,value)=>{result.status=status;result.body=JSON.stringify(value);return true});
 return result;
}
test('recovery page is an independent, publicly reachable, no-cache HTML route',()=>{
 const r=request('/api/ui-recovery');
 assert.equal(r.handled,true);assert.equal(r.status,200);
 assert.match(r.headers['Content-Type'],/text\/html/);
 assert.match(r.headers['Cache-Control'],/no-store/);
 assert.match(r.body.toString('utf8'),/api\/ui-recovery|ui-recovery\.js/);
 assert.match(r.body.toString('utf8'),/data-role="student"/);
 assert.match(r.body.toString('utf8'),/data-role="guardian"/);
 assert.doesNotMatch(r.body.toString('utf8'),/<script(?![^>]*src=)/);
 assert.equal(request('/api/ui-recovery','HEAD').body,undefined);
 assert.equal(request('/api/ui-recovery','POST').status,405);
 assert.equal(request('/api/portal/children').handled,false);
});
test('CSP-safe recovery script cleans only app scoped shell caches, without logging out or unregistering push',()=>{
 const js=request('/api/ui-recovery.js');
 const css=request('/api/ui-recovery.css');
 assert.equal(js.status,200);assert.match(js.headers['Content-Type'],/javascript/);
 assert.equal(css.status,200);assert.match(css.headers['Content-Type'],/text\/css/);
 const source=js.body.toString('utf8');
 assert.doesNotThrow(()=>new Function(source));
 assert.match(source,/startsWith\(base\.href\)/);
 assert.match(source,/name\.startsWith\('rd-care-shell-'\)/);
 assert.match(source,/getRegistration\(base\.href\)/);
 assert.match(source,/rd_repair/);
 assert.match(source,/api\/ui-build/);
 assert.doesNotMatch(source,/\.unregister\(|localStorage\.clear|sessionStorage\.clear|document\.cookie/);
});
test('main live root routes recovery before authenticated API handlers',()=>{
 const server=read('src/server.cjs');
 const recovery=server.indexOf("require('./rd-care-ui-recovery.cjs').respond");
 const api=server.indexOf("if(uri.pathname.startsWith('/api/'))",recovery);
 assert.ok(recovery>0&&api>recovery);
 const html=asset('index.html').body;
 assert.match(html,/ui-portal-recovery\.js/);
 const portal=asset('portal-ui.js').body;
 assert.match(portal,/href="\.\/api\/ui-recovery"/);
});
test('update controls never await indefinite service worker registration, and version checks are bounded',()=>{
 const v3=read('src/rd-care-student-dashboard-v3-ui.cjs');
 const recovery=read('src/rd-care-portal-recovery.js');
 assert.match(v3,/rdUpdateTimer=setTimeout\(\(\)=>rdUpdateAbort\.abort\(\),8000\)/);
 assert.match(v3,/void navigator\.serviceWorker\?\.getRegistration/);
 assert.doesNotMatch(v3,/await \(await navigator\.serviceWorker\?\.getRegistration/);
 assert.doesNotMatch(recovery,/await reg\.update\(/);
 assert.match(recovery,/location\.replace/);
});
test('the active root PWA service worker does not precache 100 optional assets',()=>{
 const active=read('public/sw.js');
 assert.doesNotMatch(active,/cache\.addAll\(ASSETS/);
 assert.match(active,/self\.addEventListener\('push'/);
 const archived=read('legacy-original-web/sw.js');
 assert.match(archived,/cache\.addAll\(ASSETS/);
});
