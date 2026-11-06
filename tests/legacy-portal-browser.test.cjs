'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const base='/web/rd-connect-rebuild-lab/',url='https://ratsada.ac.th'+base;
const marker='0'.repeat(64);
function setup(role='student'){
 const calls=[],csrf='f'.repeat(64);
 const native=async(target,init={})=>{
  const apiRoute=String(target).slice((base+'api/').length);
  calls.push({route:apiRoute,method:init.method||'GET',headers:new Headers(init.headers||{}),credentials:init.credentials,body:init.body});
  let data={ok:true};
  if(apiRoute==='portal/auth/login'||apiRoute==='portal/auth/me')
   data={ok:true,account:{id:8,username:'demo-student',display_name:'LAB STUDENT',role},csrf};
  if(apiRoute==='portal/children')data={items:[{id:15,student_no:'1234',full_name:'LAB child'}]};
  if(apiRoute.startsWith('portal/records'))data={daily:[{school_date:'2026-11-04',status:'present'}],period:[],late:[],good_total:0};
  if(apiRoute.startsWith('portal/truancy'))data={items:[]};
  return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const w={fetch:native};
 const ctx={window:w,document:{currentScript:{src:url+'compat-preview.js'}},
  location:{href:url+'?login='+role,origin:'https://ratsada.ac.th'},URL,Headers,Response,console};
 vm.runInNewContext(src,ctx,{filename:'legacy-compat-preview.js'});
 return {fetch:w.fetch,calls,csrf};
}
test('guardian/student portal uses HttpOnly cookie, nonsecret placeholder and role-specific endpoints',async()=>{
 const {fetch,calls}=setup('guardian');
 const signed=await fetch(base+'api/portal/auth/login',{method:'POST',body:JSON.stringify({
  username:'demo-guardian',password:'demo-password',role:'guardian',remember:true
 })});
 assert.equal(signed.status,200);
 const json=await signed.json();
 assert.equal(json.account.role,'guardian');
 assert.equal(json.token,marker);
 assert.equal(json.expires_in,2592000);
 const children=await fetch(base+'api/portal/children',{headers:{Authorization:'Bearer old-secret'}});
 assert.equal(children.status,200);
 assert.equal((await children.json()).items.length,1);
 const records=await fetch(base+'api/portal/records?student_id=15&from=2026-11-04&to=2026-11-04');
 assert.equal(records.status,200);
 assert.equal((await records.json()).daily[0].status,'present');
 const notices=await fetch(base+'api/portal/truancy?from=2026-11-04&to=2026-11-04');
 assert.equal(notices.status,200);
 assert.deepEqual(calls.map(x=>x.route),[
  'portal/auth/login','portal/children','portal/records?student_id=15&from=2026-11-04&to=2026-11-04',
  'portal/truancy?from=2026-11-04&to=2026-11-04'
 ]);
 assert.ok(calls.every(x=>x.credentials==='same-origin'&&!x.headers.has('authorization')));
});
test('portal login must specify the correct role and protected logout sends CSRF',async()=>{
 const {fetch,calls,csrf}=setup('student');
 const bad=await fetch(base+'api/portal/auth/login',{method:'POST',body:'{"role":"admin"}'});
 assert.equal(bad.status,400);assert.equal(calls.length,0);
 const login=await fetch(base+'api/portal/auth/login',{method:'POST',body:'{"role":"student","username":"x","password":"y"}'});
 assert.equal(login.status,200);
 const info=await fetch(base+'api/portal/auth/me');
 assert.equal((await info.json()).account.role,'student');
 const logout=await fetch(base+'api/portal/auth/logout',{method:'POST',body:'{}'});
 assert.equal(logout.status,200);
 assert.equal(calls.at(-1).route,'portal/auth/logout');
 assert.equal(calls.at(-1).headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls.length,3);
});
test('old portal UI keeps original 108-file source and bypasses disabled Push logout safely',()=>{
 const root=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 assert.ok(root.includes("await guardianPush.disable({silent:true})"));
 let sent='',status;
 const preview=require('../src/legacy-preview.cjs').preview;
 const res={writeHead(n){status=n},end(body){sent=String(body)}};
 preview({method:'GET'},res,{pathname:'/original-ui/portal-ui.js'},
  {mount:'/web/rd-connect-rebuild-lab',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'}},
  ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),
  ()=>{throw Error('unexpected error')});
 assert.equal(status,200);
 assert.equal(sent.includes("await guardianPush.disable({silent:true})"),false);
 assert.equal(sent.includes("await studentPush.disable({silent:true})"),false);
 assert.equal(sent.includes('not_supported:true'),false);
 assert.ok(sent.includes('ออกจากระบบยังไม่สำเร็จ'));
 assert.equal(sent.includes('ระบบข้อความนักเรียนยังไม่รองรับ'),false);
});
test('student inbox now loads through MariaDB while unsupported POST stays blocked and QR stays validated',async()=>{
 const {fetch,calls}=setup('student');
 const inbox=await fetch(base+'api/portal/messages');
 assert.equal(inbox.status,200);
 assert.equal(calls[0].route,'legacy-preview/portal/messages');
 const unsupported=await fetch(base+'api/portal/messages',{method:'POST',body:'{}'});
 assert.equal(unsupported.status,501);
 const missingToken=await fetch(base+'api/portal/late/qr',{method:'POST',body:'{}'});
 assert.equal(missingToken.status,400);
 assert.equal((await missingToken.json()).error_code,'invalid_late_qr');
 assert.equal(calls.length,1);
});

test('older portal-ui.js variants never trigger an HTTP 500 in static module loader',()=>{
 const {patchPortalUi}=require('../src/legacy-preview.cjs');
 const older=[
  "export const olderPortal = true;",
  "if(state.account?.role==='guardian') try { await guardianPush.disable({silent:true}) } catch {}",
  "state.account?.role==='student' ? call('/api/portal/messages') : Promise.resolve({ items: [], unread: 0 })"
 ].join('\n');
 const p=patchPortalUi(older);
 assert.equal(p.complete,false);
 assert.ok(p.text.includes('export const olderPortal = true'));
 assert.doesNotMatch(p.text,/await guardianPush\.disable/);
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const current=patchPortalUi(original);
 assert.equal(current.complete,true);
 assert.match(current.text,/ออกจากระบบยังไม่สำเร็จ/);
 assert.doesNotMatch(current.text,/not_supported:true/);
 assert.doesNotMatch(current.text,/ระบบข้อความนักเรียนยังไม่รองรับ/);
 assert.doesNotMatch(current.text,/await guardianPush\.disable/);
 assert.doesNotMatch(current.text,/await studentPush\.disable/);
});
test('portal-ui.js served at main URL carries compatibility diagnostic and never alters original disk file',()=>{
 const src=require('../src/legacy-preview.cjs');
 let status,headers,body;
 src.preview({method:'GET'},{
  writeHead(code,h){status=code;headers=h},
  end(data){body=String(data)}
 },{pathname:'/original-ui/portal-ui.js'},
 {mount:'/web/rd-connect-rebuild-lab',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'}},
 ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),
 ()=>{throw Error('unexpected response')});
 assert.equal(status,200);
 assert.equal(headers['X-RD-Portal-Compat'],'complete');
 assert.equal(headers['Content-Type'],'application/javascript; charset=utf-8');
 assert.ok(body.length>200);
 assert.ok(fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8').includes('await guardianPush.disable({silent:true})'));
});


test('guardian/student account menus expose the existing secure password-change flow in LIVE UI',()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const served=Live.cleanLiveUi('portal-ui.js',original);
 assert.match(served,/RD_PORTAL_SELF_PASSWORD_V53/);
 assert.equal(Live.cleanLiveUi('portal-ui.js',served),served);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
 assert.match(served,/id="portalChangePasswordOpen"/);
 assert.match(served,/data-portal-panel="account"/);
 assert.match(served,/select\('#portalChangePasswordOpen'\)\?\.addEventListener\('click',\(\)=>showPasswordChange\(\)\)/);
 assert.match(served,/portalChangeForm/);
 assert.match(served,/name="current_password"/);
 assert.match(served,/name="new_password" minlength="8"/);
 assert.match(served,/name="confirm" minlength="8"/);
 assert.match(served,/id="portalChangeCancel"/);
 assert.match(served,/select\('#portalChangeCancel'\)\?\.addEventListener\('click',\(\)=>renderDashboard\(\)\)/);
 assert.match(served,/\/api\/portal\/auth\/change-password/);
 assert.match(served,/clearAuthSession\(activeTokenKey\);showLogin\(state.role\)/);
 assert.match(original,/minlength="4"/,
  'immutable original portal reference must remain untouched');
 const app=Live.cleanLiveUi('app.js',
  fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8'));
 assert.match(app,/portal-ui\.js\?rd_password=20261106_v55/);
});

test('self password changes remain bound to current session and password verification',()=>{
 const Server=require('../src/server.cjs');
 const content=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const bridge=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 assert.match(bridge,/portal\/auth\/change-password/);
 assert.match(bridge,/const target=isLogout\?'portal\/auth\/logout':'auth\/change-password'/);
 assert.match(content,/uri.pathname==='\/api\/auth\/change-password'/);
 assert.match(content,/password_minimum_8/);
 assert.match(content,/C.verifyPassword\(b.current_password,a.password_salt,a.password_hash\)/);
 assert.match(content,/DELETE FROM sessions WHERE account_id=\?/);
 assert.equal(typeof Server.handle,'function');
});


test('LIVE portal-ui.js returns HTTP 200 with latest password adapter and preserves login',()=>{
 const Preview=require('../src/legacy-preview.cjs');
 const Live=require('../src/legacy-live-ui.cjs');
 let status=0,headers={},body='';
 const result=Preview.preview({method:'GET'},{
  writeHead(code,h){status=code;headers=h},
  end(data){body=String(data)}
 },{pathname:'/original-ui/portal-ui.js'},
 {mount:'/web/rd-connect-rebuild-lab',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'
 }},
 ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),
 ()=>{throw Error('must not return error for portal module')});
 assert.equal(result,true);
 assert.equal(status,200);
 assert.equal(headers['Content-Type'],'application/javascript; charset=utf-8');
 assert.match(body,/function showPasswordChange\(\)/);
 assert.match(body,/portalChangePasswordOpen/);
 assert.match(body,/portalLoginForm/);
 assert.doesNotThrow(()=>new Function(body.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
 const variant=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8')
  .replace(' • โรงเรียนรัษฎา</p></section>',' — โรงเรียนรัษฎา</p></section>');
 assert.ok(variant.includes(' — โรงเรียนรัษฎา</p></section>'));
 const transformed=Live.cleanLiveUi('portal-ui.js',variant);
 assert.match(transformed,/portalLoginForm/);
 assert.match(transformed,/showPasswordChange/);
 assert.match(transformed,/ensurePortalPasswordButton\(\)/,
  'older source variant still mounts a password action without a brittle HTML replacement');
 assert.match(transformed,/button\.id='portalChangePasswordOpen'/,
  'fallback button is generated only for authenticated guardian/student account panels');
 assert.doesNotThrow(()=>new Function(transformed.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
});


test('older portal markup still inserts password button into rendered account and opens form safely',()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8')
  .replace(' • โรงเรียนรัษฎา</p></section>',' — โรงเรียนรัษฎา</p></section>');
 const live=Live.cleanLiveUi('portal-ui.js',original);
 assert.doesNotThrow(()=>new Function(live.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
 assert.match(live,/RD_PORTAL_PASSWORD_RUNTIME_V55/);
 assert.equal(Live.cleanLiveUi('portal-ui.js',live),live);
 // Exercise exactly the injected DOM helper in isolation. The original RAR
 // markup intentionally differs, so the optional V53 string patch is skipped.
 const start=live.indexOf(' function ensurePortalPasswordButton(){');
 const end=live.indexOf(' function showLogin(role=state.role){',start);
 assert.ok(start>=0&&end>start);
 const helper=live.slice(start,end);
 const clicks=[];
 const elements=[];
 const doc={createElement(tag){
  const element={tag,children:[],textContent:'',className:'',id:'',
   addEventListener(name,cb){if(name==='click')this.click=cb},
   append(...nodes){this.children.push(...nodes)},
   insertAdjacentElement(_pos,node){this.inserted=node}};
  elements.push(element);
  return element;
 }};
 const profile={insertAdjacentElement(_pos,panel){this.panel=panel}};
 const account={
  appended:[],
  querySelector(sel){
   if(sel==='#portalChangePasswordOpen')return null;
   if(sel==='.rd-portal-profile')return profile;
   return null
  },
  append(el){this.appended.push(el)}
 };
 const root={ownerDocument:doc,querySelector(sel){
  return sel==='[data-portal-panel="account"]'?account:null
 }};
 const state={account:{id:4,role:'guardian'}};
 const test= new Function('state','root','document','console','showPasswordChange',
  helper+'; return ensurePortalPasswordButton');
 const ensure=test(state,root,doc,console,()=>clicks.push('password form'));
 ensure();
 assert.equal(profile.panel?.className,'rd-portal-card rd-portal-password-settings');
 const button=profile.panel.children[2];
 assert.equal(button.id,'portalChangePasswordOpen');
 assert.equal(button.textContent,'เปลี่ยนรหัสผ่าน');
 button.click();
 assert.deepEqual(clicks,['password form']);
 assert.ok(elements.length>=4);
 const nothing=test({account:null},root,doc,console,()=>clicks.push('wrong')) ;
 nothing();
 assert.deepEqual(clicks,['password form'],'anonymous/login pages never expose button');
});
