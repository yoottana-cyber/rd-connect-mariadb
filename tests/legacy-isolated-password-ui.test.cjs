'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Preview=require('../src/legacy-preview.cjs');
const original=path.resolve(__dirname,'../legacy-original-web/portal-ui.js');
const addon=path.resolve(__dirname,'../src/legacy-account-password-addon.js');
function request(name,mode='live'){
 const got={status:0,headers:{},body:''};
 const served=Preview.preview({method:'GET'},{writeHead(code,headers){
  got.status=code;got.headers=headers;},end(data){
  got.body=Buffer.isBuffer(data)?data.toString('utf8'):String(data||'');
 }},{pathname:'/original-ui/'+name},{mount:'/web/rd-connect-rebuild-lab',
 env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}},
 ()=>({'Content-Security-Policy':"script-src 'self'; img-src 'self' data:"}),
 (res,code,payload)=>{got.status=code;got.body=JSON.stringify(payload);return true});
 assert.equal(served,true);
 return got;
}
test('password add-on is independent from login UI and only loaded in LIVE portal HTML',()=>{
 const live=request('index.html');
 assert.equal(live.status,200);
 assert.match(live.body,/script type="module" src="\.\/app\.js(?:\?[^"]*)?"/);
 assert.match(live.body,/<script defer src="\.\/account-password-addon\.js\?rd_pwd=20261106_iso1"><\/script>/);
 assert.ok(live.body.indexOf('<script type="module" src="./app.js')<
  live.body.indexOf('account-password-addon.js'));
 const lab=request('index.html','lab');
 assert.equal(lab.status,200);
 assert.doesNotMatch(lab.body,/account-password-addon\.js/);
 const js=request('account-password-addon.js');
 assert.equal(js.status,200);
 assert.equal(js.headers['Cache-Control'],'no-store');
 assert.equal(js.headers['Content-Type'],'application/javascript; charset=utf-8');
 assert.match(js.body,/MutationObserver/);
 assert.match(js.body,/portal\/auth\//);
 assert.doesNotThrow(()=>new Function(js.body));
 const unauthorized=request('account-password-addon.js','lab');
 assert.equal(unauthorized.status,404);
 const src=fs.readFileSync(original,'utf8');
 assert.doesNotMatch(src,/account-password-addon|rdStandalonePasswordForm/,
  'historical original RAR files remain immutable');
 const oldPortal=request('portal-ui.js');
 assert.equal(oldPortal.status,200);
 assert.doesNotMatch(oldPortal.body,/account-password-addon/);
});
function fakeNode(tag){
 const node={tag,children:[],dataset:{},style:{},isConnected:true,
  value:'',disabled:false,hidden:false,textContent:'',events:{},
  append(...nodes){this.children.push(...nodes)},
  prepend(n){this.children.unshift(n)},
  addEventListener(name,fn){this.events[name]=fn},
  setAttribute(name,value){this[name]=value},
  focus(){this.focused=true},
  reset(){
   function clear(n){if(n.tag==='input')n.value='';n.children.forEach(clear)}
   clear(this);
  }
 };
 return node;
}
test('guardian standalone add-on shows a button, verifies login and changes password via the existing bridge',async()=>{
 const src=fs.readFileSync(addon,'utf8');
 const requests=[];
 const doc={currentScript:{src:'https://ratsada.ac.th/web/rd-connect-rebuild-lab/account-password-addon.js'},
  createElement:fakeNode};
 const panel=fakeNode('section'),profile=fakeNode('section');
 const account=fakeNode('section');
 account.closest=()=>({dataset:{role:'guardian'}});
 account.querySelector=key=>{
  if(key==='.rd-portal-profile')return profile;
  if(key==='#portalChangePasswordOpen')return null;
  if(key==='[data-rd-self-password]')return profile.passwordPanel||null;
  return null;
 };
 profile.insertAdjacentElement=(_position,n)=>{profile.passwordPanel=n};
 const app={querySelector:()=>account};
 doc.querySelector=key=>key==='#app'?app:null;
 const fetch=async (url,options={})=>{
  const uri=new URL(url);
  requests.push({route:uri.pathname,method:options.method||'GET',body:options.body});
  if(uri.pathname.endsWith('/me'))return {ok:true,json:async()=>({account:{id:4,role:'guardian'}})};
  if(uri.pathname.endsWith('/change-password'))return {ok:true,json:async()=>({ok:true})};
  throw Error('unexpected '+uri.pathname);
 };
 const ctx={document:doc,URL,MutationObserver:class{observe(){}},fetch,
  setTimeout,console,Set};
 vm.runInNewContext(src,ctx,{filename:'legacy-account-password-addon.js'});
 await new Promise(resolve=>setImmediate(resolve));
 const section=profile.passwordPanel;
 assert.ok(section,'account should receive a standalone security panel');
 const [heading,tip,toggle,form]=section.children;
 assert.equal(heading.textContent,'ความปลอดภัยบัญชี');
 assert.equal(toggle.textContent,'เปลี่ยนรหัสผ่าน');
 assert.equal(form.hidden,true);
 toggle.events.click();
 assert.equal(form.hidden,false);
 const values=[];
 for(const wrapper of form.children){
  if(wrapper.tag==='div'&&wrapper.children[1]?.tag==='input')values.push(wrapper.children[1]);
 }
 assert.equal(values.length,3);
 values[0].value='known-old-password';
 values[1].value='secure-new-password';
 values[2].value='secure-new-password';
 const submit=form.children.find(n=>n.type==='submit');
 await form.events.submit({preventDefault(){}});
 assert.equal(requests.filter(x=>x.route.endsWith('/change-password')).length,1);
 const post=requests.find(x=>x.route.endsWith('/change-password'));
 assert.equal(post.method,'POST');
 assert.deepEqual(JSON.parse(post.body),{
  current_password:'known-old-password',new_password:'secure-new-password'});
 assert.equal(form.hidden,true);
 assert.ok(section.children.some(n=>String(n.textContent).includes('เปลี่ยนรหัสผ่านสำเร็จ')));
 assert.ok(section.children.some(n=>n.href==='./?login=guardian'));
 assert.equal(values[0].value,'');
 assert.equal(values[1].value,'');
});
test('standalone password UI never mounts for staff or anonymous login',async()=>{
 const src=fs.readFileSync(addon,'utf8');
 const account=fakeNode('section');
 account.closest=()=>({dataset:{role:'staff'}});
 account.querySelector=()=>null;
 const app={querySelector:()=>account};
 let calls=0;
 const doc={currentScript:{src:'https://ratsada.ac.th/web/rd-connect-rebuild-lab/account-password-addon.js'},
  createElement:fakeNode,querySelector:()=>app};
 vm.runInNewContext(src,{document:doc,URL,
  MutationObserver:class{observe(){}},fetch:async()=>{calls++;throw Error('unexpected')},
  setTimeout,Set,console});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls,0);
});
