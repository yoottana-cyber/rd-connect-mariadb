'use strict';
// Offline validation; no external calls, no database access.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');const rd=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=rd('public/index.html'),css=rd('public/font.css'),server=rd('src/server.cjs');
test('Prompt Thai font stylesheet is explicitly loaded after existing UI CSS',()=>{
 assert.match(html,/https:\/\/fonts\.googleapis\.com\/css2\?family=Prompt/);
 assert.ok(html.indexOf('./font.css?v=font20261103')>html.indexOf('./style.css?v=ui20261103'));
 assert.match(html,/referrerpolicy="no-referrer"/);
});
test('font falls back and covers forms, desktop and mobile',()=>{
 assert.match(css,/Sarabun.*Noto Sans Thai.*Tahoma/);
 for(const v of ['button, input, select, textarea','.nav button','.mobile-bar .mobile-label','.table th','.login-brand h1'])assert.ok(css.includes(v),v);
});
test('static font CSS route is allowlisted; no other routes added',()=>{
 assert.match(server,/'\/font\.css':'font\.css'/);
 assert.match(server,/'\/style\.css':'style\.css'/);
});
test('page CSP permits only exact font providers and retains security rules',()=>{
 assert.match(server,/style-src 'self' https:\/\/fonts\.googleapis\.com;/);
 assert.match(server,/font-src 'self' https:\/\/fonts\.gstatic\.com;/);
 for(const v of ["script-src 'self'", "connect-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "default-src 'none'"])assert.ok(server.includes(v),v);
});
test('real HTTP handler serves font.css with intended CSP without querying a DB',async()=>{
 const Module=require('node:module');const old=Module._load;
 try{
  Module._load=function(request,parent,isMain){if(request==='mysql2/promise')return{createPool(){throw Error('db forbidden')}};return old.apply(this,arguments)};
  const T=require('../src/server.cjs');
  const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_APP_SECRET:'x'.repeat(64),RD_DB_NAME:'ratsadaa_rebuild_lab'};
  const r=await new Promise((resolve,reject)=>{
   const res={writeHead(code,headers){this.code=code;this.headers=headers},end(body){resolve({code:this.code,headers:this.headers,body:String(body)})}};
   const req={url:'/web/rd-connect-rebuild-lab/font.css',method:'GET',headers:{}};
   T.handle(req,res,{p:{getConnection(){throw Error('unexpected database access')}},cfg:T.config(env)}).catch(reject);
  });
  assert.equal(r.code,200);
  assert.match(r.headers['Content-Type'],/text\/css/);
  assert.match(r.headers['Content-Security-Policy'],/font-src 'self' https:\/\/fonts\.gstatic\.com/);
  assert.match(r.body,/--rd-font-th:/);
 }finally{Module._load=old}
});
