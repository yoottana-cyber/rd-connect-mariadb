'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const diag=require('../scripts/rd-db-diagnose.cjs');
const cfg={RD_DB_HOST:'localhost',RD_DB_PORT:'3306',RD_DB_NAME:'ratsadaa_rdconnect_rebuild_lab',RD_DB_USER:'new_lab_user',RD_DB_PASSWORD:'PRIVATE-PASSWORD-DO-NOT-LEAK',RD_SCHEMA_CONFIRM:'CREATE_NEW_EMPTY_RD_CONNECT_LAB_ONLY'};
function fake({n=0,fk=0,charset='utf8mb4',failStage}={}){
 const history=[];const conn={async execute(sql){history.push(sql);assert.match(sql,/^SELECT /i);assert.doesNotMatch(sql,/\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|COMMIT)\b/i);
 if(failStage&&sql.includes(failStage))throw {code:'ER_TABLEACCESS_DENIED_ERROR',message:'password PRIVATE-PASSWORD-DO-NOT-LEAK'};
 if(sql.includes('SELECT DATABASE()'))return [[{current_database:cfg.RD_DB_NAME}]];
 if(sql.includes('information_schema.TABLES'))return [[{n}]];
 if(sql.includes('information_schema.TABLE_CONSTRAINTS'))return [[{n:fk}]];
 if(sql.includes('information_schema.SCHEMATA'))return [[{charset}]];
 throw Error('unknown');},async end(){this.ended=true}};
 return {history,conn,connect:async ()=>conn};
}
function fakeSettings(env){
 for(const k of ['RD_DB_HOST','RD_DB_NAME','RD_DB_USER','RD_DB_PASSWORD'])if(!env[k])throw Error('missing_'+k);
 if(/(^|_)(prod|production|connect_lab|connect)$/.test(env.RD_DB_NAME))throw Error('legacy_or_live_database_refused');
 return {host:env.RD_DB_HOST,port:Number(env.RD_DB_PORT||3306),database:env.RD_DB_NAME,user:env.RD_DB_USER,password:env.RD_DB_PASSWORD};
}
async function run({env=cfg,connect}={}){let output='';const code=await diag.diagnose({env,connect,getSettings:fakeSettings,write:x=>output+=x});const x=JSON.parse(output.slice('RD_REBUILD_DB_DIAG_REPORT='.length));assert.equal(x.schema_write,false);assert.equal(x.production,'NO_GO');assert.doesNotMatch(output,/PRIVATE-PASSWORD-DO-NOT-LEAK|new_lab_user/);return {code,x,output}}
test('accepted empty new LAB only SELECT and ready',async()=>{const x=fake();const r=await run({connect:x.connect});assert.equal(r.code,0);assert.equal(r.x.result,'READY_FOR_DB_CHECK');assert.equal(x.history.length,4);assert.equal(x.conn.ended,true)});
test('missing credential blocked before connecting',async()=>{const r=await run({env:{...cfg,RD_DB_PASSWORD:''},connect:async()=>{throw Error('should not connect')}});assert.equal(r.x.error_category,'MISSING_DATABASE_ENV_VARIABLE')});
test('wrong schema confirmation blocked before connecting',async()=>{const r=await run({env:{...cfg,RD_SCHEMA_CONFIRM:'incorrect'},connect:async()=>{throw Error('should not connect')}});assert.equal(r.x.error_category,'SCHEMA_CONFIRMATION_MISSING_OR_WRONG')});
test('production or old database name blocked',async()=>{const r=await run({env:{...cfg,RD_DB_NAME:'ratsadaa_connect_lab'},connect:async()=>{throw Error('should not connect')}});assert.equal(r.code,2);assert.equal(r.x.error_category,'UNSAFE_DATABASE_NAME_REFUSED')});
test('nonempty database blocked without modifications',async()=>{const f=fake({n:1,fk:0});const r=await run({connect:f.connect});assert.equal(r.x.error_category,'DATABASE_NOT_EMPTY');assert.equal(f.conn.ended,true)});
test('incorrect charset blocked',async()=>{const f=fake({charset:'latin1'});const r=await run({connect:f.connect});assert.equal(r.x.error_category,'DATABASE_CHARSET_NOT_UTF8MB4')});
test('authentication failure category contains no secret',async()=>{const r=await run({connect:async()=>{throw {code:'ER_ACCESS_DENIED_ERROR',message:'password PRIVATE-PASSWORD-DO-NOT-LEAK'}}});assert.equal(r.x.error_category,'DB_AUTH_DENIED')});
test('privilege failure category contains no secret',async()=>{const r=await run({connect:fake({failStage:'information_schema.TABLES'}).connect});assert.equal(r.x.error_category,'DATABASE_PRIVILEGES_DENIED')});
test('missing schema produces correct category',async()=>{const r=await run({connect:async()=>{throw {code:'ER_BAD_DB_ERROR'}}});assert.equal(r.x.error_category,'DATABASE_NOT_FOUND')});
test('read-only source contains no database write statements',()=>{const s=fs.readFileSync(path.join(__dirname,'../scripts/rd-db-diagnose.cjs'),'utf8');const q=[...s.matchAll(/client\.execute\((['"])(.*?)\1/g)].map(m=>m[2]);assert.ok(q.length>=3);assert.ok(q.every(x=>/^SELECT\b/.test(x)))});
