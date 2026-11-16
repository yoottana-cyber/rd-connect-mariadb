'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process');
const {preview}=require('../src/legacy-preview.cjs');
const fs=require('node:fs'),path=require('node:path');
function served(name,mode='live'){
 const r={status:0,body:'',headers:{}};
 const res={writeHead(status,headers){r.status=status;r.headers=headers;},end(bytes){r.body=String(bytes||'')}};
 const cfg={mount:'/web/rd-care',env:{RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 assert.equal(preview({method:'GET',url:'/web/rd-care/'+name},res,
  {pathname:'/original-ui/'+name},cfg,()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; img-src 'self' data:"}),
  (_,status,value)=>{r.status=status;r.body=JSON.stringify(value);return true}),true);
 return r;
}
test('LIVE student and guardian login disables the actual submit button instead of password toggle',()=>{
 const r=served('portal-ui.js');
 assert.equal(r.status,200);
 assert.match(r.body,/application\/json|portal\/auth\/login/);
 const loginStart=r.body.indexOf("select('#portalLoginForm').addEventListener('submit'");
 const loginEnd=r.body.indexOf('function showPasswordChange()',loginStart);
 assert.ok(loginStart>=0&&loginEnd>loginStart);
 const handler=r.body.slice(loginStart,loginEnd);
 assert.ok(handler.includes("form.querySelector('button[type=\"submit\"]')"));
 assert.ok(handler.includes('if(!button||button.disabled)return'));
 assert.ok(handler.includes("button.textContent='กำลังตรวจสอบบัญชี…'"));
 assert.ok(handler.includes('button.textContent=buttonLabel'));
 assert.ok(!handler.includes("form.querySelector('button')"));
 assert.ok(handler.includes("code==='invalid_credentials'"));
 assert.ok(handler.includes('login_temporarily_locked'));
 assert.ok(handler.includes('message(label,true)'));
});
test('LIVE login POST has explicit timeout, is not automatically repeated, and JS parses',()=>{
 const js=served('portal-ui.js').body;
 assert.ok(js.includes("path==='/api/portal/auth/login'"));
 assert.ok(js.includes('loginAbort.abort(),15000'));
 assert.ok(js.includes("throw Error('portal_login_timeout')"));
 assert.ok(js.includes('clearTimeout(loginTimer)'));
 const parsed=cp.spawnSync(process.execPath,['--input-type=module','--check'],{input:js,encoding:'utf8'});
 assert.equal(parsed.status,0,parsed.stderr||'LIVE portal script syntax invalid');
});
test('changes apply to served LIVE output only and keep original source untouched',()=>{
 const raw=fs.readFileSync(path.join(__dirname,'..','legacy-original-web','portal-ui.js'),'utf8');
 assert.ok(raw.includes("form.querySelector('button');button.disabled=true;"));
 assert.ok(!raw.includes('portal_login_timeout'));
 assert.ok(served('portal-ui.js').body.includes('portal_login_timeout'));
});
