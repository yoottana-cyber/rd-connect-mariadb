'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
let fake;
const oldLoad=Module._load;
Module._load=function(request,parent,main){if(request==='mysql2/promise')return {createPool:()=>fake};return oldLoad.apply(this,arguments)};
const tool=require('../scripts/schema.cjs');Module._load=oldLoad;
const env={RD_DB_HOST:'localhost',RD_DB_PORT:'3306',RD_DB_NAME:'ratsadaa_rdconnect_rebuild_lab',RD_DB_USER:'new_user',RD_DB_PASSWORD:'synthetic',RD_SCHEMA_CONFIRM:tool.ALLOW};
function mock(){let names=[],fks=0,rooms=0,sha=null,closed=false,ddl=0;
 const connection={
  async execute(sql,params){
   if(sql.includes('GET_LOCK('))return [[{acquired:1}]];
   if(sql.includes('TABLE_NAME FROM information_schema.TABLES'))return [names.map(TABLE_NAME=>({TABLE_NAME}))];
   if(sql.includes('COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS'))return [[{n:fks}]];
   if(sql.includes('DEFAULT_CHARACTER_SET_NAME'))return [[{charset:'utf8mb4'}]];
   if(sql.includes("setting_key='phase2_staff_monitor_v1'"))return [[]];
   if(sql.includes("setting_key='phase2d_push_receipts_v1'"))return [[]];
   if(sql.includes('setting_value FROM app_settings'))return [[{setting_value:sha}]];
   if(sql.includes('COUNT(*) AS n FROM classrooms'))return [[{n:rooms}]];
   if(sql.startsWith('INSERT INTO classrooms(')){rooms++;return [{insertId:rooms}]}
   if(sql.startsWith('INSERT INTO app_settings(')){sha=params[1];return [{affectedRows:1}]}
   throw Error('unexpected SQL: '+sql.slice(0,65));
  },
  async query(sql){
   if(sql.includes('RELEASE_LOCK'))return [[]];
   if(sql.includes('CREATE TABLE')){names.push(/CREATE TABLE\s+([a-z_]+)\s*\(/.exec(sql)[1]);fks+=(sql.match(/FOREIGN KEY\(/g)||[]).length;ddl++;return [{}]}
   throw Error('unexpected query');
  },
  release(){}
 };
 return {db:connection,async getConnection(){return connection},async end(){closed=true},state(){return {names,fks,rooms,sha,ddl,closed}}};
}
test('preflight on separate empty LAB performs no DDL',async()=>{fake=mock();const old=console.log;console.log=()=>{};try{await tool.run('--check',env)}finally{console.log=old}assert.equal(fake.state().ddl,0);assert.equal(fake.state().closed,true)});
test('fresh install writes only 21 tables and 48 synthetic room labels',async()=>{fake=mock();const old=console.log;console.log=()=>{};try{await tool.run('--install',env)}finally{console.log=old}assert.deepEqual({tables:fake.state().names.length,fks:fake.state().fks,rooms:fake.state().rooms,sha:fake.state().sha},{tables:21,fks:29,rooms:48,sha:tool.SHA});const console2=console.log;console.log=()=>{};try{await tool.run('--verify',{...env,RD_SCHEMA_CONFIRM:''})}finally{console.log=console2}});
test('installer refuses nonempty database without further DDL',async()=>{fake=mock();fake.db.query('CREATE TABLE existing (id INT)');const count=fake.state().ddl;await assert.rejects(()=>tool.run('--install',env),/new_database_not_empty_refused/);assert.equal(fake.state().ddl,count)});
test('installer refuses old and production DB names',async()=>{fake=mock();await assert.rejects(()=>tool.run('--install',{...env,RD_DB_NAME:'ratsadaa_connect_lab'}));await assert.rejects(()=>tool.run('--install',{...env,RD_DB_NAME:'ratsadaa_prod'}));await assert.rejects(()=>tool.run('--install',{...env,RD_SCHEMA_CONFIRM:'wrong'}));});
