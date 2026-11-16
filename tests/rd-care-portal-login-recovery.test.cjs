'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.resolve(root,p),'utf8');
const Preview=require('../src/legacy-preview.cjs');
const Login=require('../src/rd-care-portal-login-feedback.cjs');
const Timeout=require('../src/rd-care-portal-read-timeout.cjs');
function served(name){
 const result={status:0,body:'',headers:{}};
 const res={writeHead(status,headers){result.status=status;result.headers=headers;},
  end(payload){result.body=String(payload||'');}};
 const cfg={mount:'/web/rd-care',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
  RD_OPERATION_MODE:'live'}};
 assert.equal(Preview.preview({method:'GET'},res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'"}),
  (res,status,data)=>{result.status=status;result.body=JSON.stringify(data);return true;}),true);
 return result;
}
test('live student and guardian login uses actual submit button and explicit progress',()=>{
 const source=read('legacy-original-web/portal-ui.js');
 const corrected=Login.patch('portal-ui.js',source);
 assert.notEqual(corrected,source);
 assert.equal(Login.patch('portal-ui.js',corrected),corrected);
 assert.equal(Login.patch('app.js',source),source);
 assert.match(corrected,/button=form\.querySelector\('button\[type="submit"\]'\)/);
 assert.match(corrected,/button\.disabled=true/);
 assert.match(corrected,/กำลังตรวจสอบบัญชี/);
 assert.match(corrected,/login_temporarily_locked/);
 assert.match(corrected,/invalid_credentials/);
 assert.match(corrected,/button\.textContent=originalLabel/);
 assert.doesNotMatch(corrected,/console\.log\(.*password/);
});
test('bounded portal login cannot spin forever and never replays a failed POST',()=>{
 const source=Timeout.patch('portal-ui.js',read('legacy-original-web/portal-ui.js'));
 assert.match(source,/const abort=method==='GET'/);
 assert.match(source,/const loginAbort=method==='POST'&&path==='\/api\/portal\/auth\/login'/);
 assert.match(source,/setTimeout\(\(\)=>loginAbort\.abort\(\),20000\)/);
 assert.match(source,/if\(loginAbort\?\.signal\.aborted\)/);
 assert.match(source,/clearTimeout\(timeout\)/);
 assert.doesNotMatch(source,/setInterval\(\(\)=>call\(/);
});
test('actual served portal compiles with both protections and retains login flow',()=>{
 const resource=served('portal-ui.js');
 assert.equal(resource.status,200);
 assert.match(resource.body,/RD_CARE_PORTAL_READ_TIMEOUT_V1/);
 assert.match(resource.body,/RD_CARE_PORTAL_LOGIN_FEEDBACK_V1/);
 assert.match(resource.body,/function showLogin\(/);
 assert.match(resource.body,/\/api\/portal\/auth\/login/);
 assert.match(resource.body,/function studentV3Markup\(\)/);
 assert.match(resource.body,/function guardianV3Markup\(\)/);
 assert.doesNotThrow(()=>new Function(resource.body.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
});
function bridge(role,status=200){
 const file=read('src/legacy-compat-preview.js');
 const prefix='/web/rd-care/',calls=[];
 const native=async(url,init={})=>{
  calls.push({url:String(url),method:init.method||'GET',
   credentials:init.credentials,headers:new Headers(init.headers||{})});
  return new Response(JSON.stringify(status===200?
   {ok:true,account:{id:17,role,username:'sample',display_name:'test'},csrf:'a'.repeat(64)}:
   {ok:false,error:'invalid_credentials'}),{
   status,headers:{'Content-Type':'application/json'}});
 };
 const window={fetch:native};
 vm.runInNewContext(file,{window,document:{currentScript:{src:'https://ratsada.ac.th'+prefix+'compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+prefix+'?login='+role,origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console},{filename:'legacy-compat-preview.js'});
 return {fetch:window.fetch,calls,prefix};
}
test('student and guardian login bridge preserves role and cookie-bound same-origin API',async()=>{
 for(const role of ['student','guardian']){
  const b=bridge(role);
  const response=await b.fetch(b.prefix+'api/portal/auth/login',{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({role,username:'sample',password:'not-real-test-secret',remember:false})});
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.account.role,role);
  assert.equal(data.token,'0'.repeat(64));
  assert.equal(b.calls[0].url,b.prefix+'api/portal/auth/login');
  assert.equal(b.calls[0].credentials,'same-origin');
  assert.equal(b.calls[0].headers.has('Authorization'),false);
 }
});
test('invalid credentials from real auth endpoint are shown as login errors, never masked as success',async()=>{
 const b=bridge('student',401);
 const response=await b.fetch(b.prefix+'api/portal/auth/login',{method:'POST',
  body:JSON.stringify({role:'student',username:'sample',password:'wrong'})});
 assert.equal(response.status,401);
 assert.equal((await response.json()).error,'invalid_credentials');
 assert.equal(b.calls.length,1);
});
