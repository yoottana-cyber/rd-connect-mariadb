'use strict';
// LAB only: one additive table (2 FK); MariaDB DDL auto-commits. No blind retry.
const fs=require('node:fs'),path=require('node:path');
const D=require('../src/database.cjs'),S=require('./schema.cjs'),P=require('./phase2-migrate.cjs');
const SQL=fs.readFileSync(path.join(__dirname,'../db/003_phase2d_push_receipts.sql'),'utf8');
const TABLE='push_delivery_receipts',FK=2,MARKER='phase2d_push_receipts_v1';
const CONFIRM='APPLY_PHASE2D_TO_RATSADAA_REBUILD_LAB_ONLY';
const STMT=SQL.trim();
function guard(env,mode){
 const c=D.settings(env);
 if(c.database!=='ratsadaa_rebuild_lab')throw Error('not_exact_rebuild_lab');
 if(!['--preflight','--apply','--verify'].includes(mode))throw Error('invalid_mode');
 if(mode==='--apply'&&env.RD_PHASE2D_CONFIRM!==CONFIRM)throw Error('explicit_phase2d_confirmation_required');
 return c;
}
async function run(mode,env=process.env,deps={}){
 guard(env,mode);
 const pool=(deps.pool||D.pool)(env),db=await pool.getConnection();
 let lock=false;
 try{
  const l=await D.one(db,"SELECT GET_LOCK(CONCAT('rd_rebuild_schema_',DATABASE()),5) AS acquired");
  if(Number(l?.acquired)!==1)throw Error('schema_lock_busy');lock=true;
  const version=await D.one(db,"SELECT setting_value FROM app_settings WHERE setting_key='schema_sha256'");
  if(version?.setting_value!==S.SHA)throw Error('base_schema_checksum_mismatch');
  const phase2=await D.one(db,"SELECT setting_value FROM app_settings WHERE setting_key='phase2_staff_monitor_v1'");
  if(phase2?.setting_value!=='complete')throw Error('phase2_not_installed');
  const prior=await D.one(db,"SELECT setting_value FROM app_settings WHERE setting_key='phase2d_push_receipts_v1'");
  const stage=prior?.setting_value||null;
  const inv=await S.count(db);
  const base=P.matches(inv,true);
  const expanded=inv.tables.length===26&&inv.tables.includes(TABLE)&&inv.fks===38;
  if(mode==='--preflight'){
   if(!((stage===null&&base)||(stage==='complete'&&expanded)))throw Error('partial_or_unknown_schema');
   console.log('RD_PHASE2D_PREFLIGHT_PASS '+JSON.stringify({stage:stage==='complete'?'installed':'baseline',tables:inv.tables.length,fks:inv.fks,sql_writes:false,production:'NO_GO'}));return;
  }
  if(mode==='--verify'){
   if(stage!=='complete'||!expanded)throw Error('phase2d_not_complete');
   const result=await S.verify(db);
   if(!result.phase2d_migration)throw Error('phase2d_verifier_mismatch');
   console.log('RD_PHASE2D_VERIFY_PASS '+JSON.stringify({tables:result.tables,fks:result.fks,production:'NO_GO'}));return;
  }
  if(stage!==null||!base)throw Error('baseline_required_or_partial_schema');
  if(!/^--[^]*?CREATE TABLE push_delivery_receipts\s*\(/.test(STMT)||!STMT.includes('ENGINE=InnoDB;')||(SQL.match(/FOREIGN KEY\s*\(/g)||[]).length!==FK||(SQL.match(/CREATE TABLE/g)||[]).length!==1)throw Error('invalid_migration_sql');
  await db.query(STMT);
  const after=await S.count(db);
  if(after.tables.length!==26||!after.tables.includes(TABLE)||after.fks!==38)throw Error('partial_ddl_stop_and_inspect');
  await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)',[MARKER,'complete']);
  const verified=await S.verify(db);
  if(!verified.phase2d_migration)throw Error('post_migration_verify_failed');
  console.log('RD_PHASE2D_APPLY_PASS '+JSON.stringify({tables:verified.tables,fks:verified.fks,production:'NO_GO'}));
 }finally{
  if(lock)try{await db.query("SELECT RELEASE_LOCK(CONCAT('rd_rebuild_schema_',DATABASE()))")}catch{}
  db.release();await pool.end();
 }
}
if(require.main===module)run(process.argv[2]).catch(e=>{console.error('RD_PHASE2D_BLOCKED '+(/^[a-z0-9_]+$/.test(e.message)?e.message:'migration_or_database_error')+' — DO NOT REPEAT APPLY AFTER A PARTIAL DDL FAILURE');process.exitCode=1});
module.exports={SQL,TABLE,FK,MARKER,CONFIRM,guard,run};
