'use strict';
const t=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
const old=Module._load;Module._load=function(r,p,m){if(r==='mysql2/promise')return {createPool(){throw Error('offline_only')}};return old.apply(this,arguments)};
const Phase=require('../scripts/phase2-migrate.cjs'),Base=require('../scripts/schema.cjs');Module._load=old;
const ENV={RD_DB_HOST:'localhost',RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_USER:'synthetic',RD_DB_PASSWORD:'synthetic',RD_PHASE2_CONFIRM:Phase.CONFIRM};
function harness(failOnTable){
 const state={names:[...Base.TABLES],fks:Base.FK,marker:null,ddl:0,closed:false,queries:[]};
 const conn={
  async execute(sql,args=[]){state.queries.push(sql);if(sql.includes('GET_LOCK('))return [[{acquired:1}]];
   if(sql.includes('TABLE_NAME FROM information_schema.TABLES'))return [state.names.map(TABLE_NAME=>({TABLE_NAME}))];
   if(sql.includes('COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS'))return [[{n:state.fks}]];
   if(sql.includes("setting_key='schema_sha256'"))return [[{setting_value:Base.SHA}]];
   if(sql.includes("setting_key='phase2_staff_monitor_v1'"))return [state.marker?[{setting_value:state.marker}]:[]];
   if(sql.includes("setting_key='phase2d_push_receipts_v1'"))return [[]];
   if(sql.includes('setting_value FROM app_settings WHERE setting_key=?'))return [state.marker?[{setting_value:state.marker}]:[]];
   if(sql.startsWith('INSERT INTO app_settings(')){state.marker=args[1];return [{affectedRows:1}]}
   throw Error('unsupported_query '+sql.slice(0,70));
  },
  async query(sql){state.queries.push(sql);if(sql.includes('RELEASE_LOCK('))return [[]];
   const table=sql.match(/CREATE TABLE\s+([a-z_]+)\s*\(/)?.[1];if(!table)throw Error('unexpected_query');
   if(table===failOnTable)throw Error('injected_ddl_failure');
   state.ddl++;state.names.push(table);state.fks+=(sql.match(/FOREIGN KEY\s*\(/g)||[]).length;return [{}]
  },release(){}
 };
 return {state,pool:{async getConnection(){return conn},async end(){state.closed=true}}};
}
t('read-only phase2 preflight leaves schema unchanged',async()=>{
 const h=harness(),print=console.log;console.log=()=>{};
 try{await Phase.run('--preflight',ENV,{pool:()=>h.pool})}finally{console.log=print}
 assert.equal(h.state.ddl,0);assert.equal(h.state.marker,null);assert.equal(h.state.closed,true);
 assert.equal(h.state.queries.some(q=>q.startsWith('CREATE TABLE')),false);
});
t('explicit phase2 migration adds exactly four tables, seven foreign keys, verifies marker',async()=>{
 const h=harness(),print=console.log;console.log=()=>{};
 try{await Phase.run('--apply',ENV,{pool:()=>h.pool});await Phase.run('--verify',ENV,{pool:()=>h.pool})}finally{console.log=print}
 assert.equal(h.state.ddl,4);assert.equal(h.state.names.length,25);assert.equal(h.state.fks,36);assert.equal(h.state.marker,'complete');
});
t('migration refuses a partial install and never replays DDL',async()=>{
 const h=harness('grade_level_heads');
 await assert.rejects(()=>Phase.run('--apply',ENV,{pool:()=>h.pool}),/injected_ddl_failure/);
 assert.equal(h.state.ddl,1);assert.equal(h.state.marker,null);
 await assert.rejects(()=>Phase.run('--apply',ENV,{pool:()=>h.pool}),/baseline_required_or_partial_schema/);
 assert.equal(h.state.ddl,1);
});
