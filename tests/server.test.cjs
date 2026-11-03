'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
// The school installs mysql2; tests are intentionally executable offline without credentials.
const original=Module._load;
Module._load=function(request,parent,main){if(request==='mysql2/promise')return {createPool(){throw Error('must_not_open_db')}};return original.apply(this,arguments)};
const T=require('../src/server.cjs');Module._load=original;
const SECRET='a-long-random-secret-value-that-is-at-least-forty-eight-characters';
const ENV={RD_DB_NAME:'ratsadaa_rdconnect_rebuild_lab',RD_DB_HOST:'localhost',RD_DB_USER:'synthetic',RD_DB_PASSWORD:'synthetic',RD_PUBLIC_ORIGIN:'https://new.test.ac.th',RD_APP_SECRET:SECRET};
test('requires isolated HTTPS origin and long secret',()=>{assert.equal(T.config(ENV).mount,'/');assert.throws(()=>T.config({...ENV,RD_PUBLIC_ORIGIN:'http://new.test.ac.th'}));assert.throws(()=>T.config({...ENV,RD_APP_SECRET:'bad'}));assert.throws(()=>T.config({...ENV,RD_DB_NAME:'ratsadaa_connect_lab'}));});
test('normalized paths refuse traversal and foreign mount',()=>{assert.equal(T.normalized('/web/new/api/me','/web/new').pathname,'/api/me');assert.throws(()=>T.normalized('/other/api/me','/web/new'));assert.throws(()=>T.normalized('/web/new/%2e%2e/api/me','/web/new'));assert.throws(()=>T.normalized('/api/%2f../a','/'));});
test('CSRF requires correct random token hash',()=>{const C=require('../src/core.cjs');const v=C.token();assert.doesNotThrow(()=>T.csrf({headers:{'x-rd-csrf':v}},{csrf_hash:C.sha(v)}));assert.throws(()=>T.csrf({headers:{'x-rd-csrf':C.token()}},{csrf_hash:C.sha(v)}));assert.throws(()=>T.csrf({headers:{}},{csrf_hash:C.sha(v)}));});
test('cookie extraction has exact token boundary',()=>{assert.equal(T.cookie({headers:{cookie:'x=a; rd_session=abcdef; y=3'}}),'abcdef');assert.equal(T.cookie({headers:{}}),null)});
async function runRequest(url,headers={}){return new Promise((resolve,reject)=>{const res={code:0,head:{},writeHead(c,h){this.code=c;this.head=h},end(v){resolve({code:this.code,body:v?JSON.parse(v):null,headers:this.head})}};const req={url,method:'GET',headers};T.handle(req,res,{p:{getConnection(){throw Error('db_not_allowed')}},cfg:T.config(ENV)}).catch(reject)})}
test('health explicitly not production ready',async()=>{const r=await runRequest('/api/health');assert.equal(r.code,200);assert.equal(r.body.production_ready,false)});
test('foreign Origin is rejected without opening DB',async()=>{const r=await runRequest('/api/me',{origin:'https://evil.test'});assert.equal(r.code,403);assert.equal(r.body.error,'origin_denied')});
