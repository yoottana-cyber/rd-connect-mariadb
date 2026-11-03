'use strict';
// LAB ONLY: four additive InnoDB tables; explicit human confirmation. DDL auto-commits.
// Does NOT run on application boot. Never blindly retry a partial schema.
const fs=require('node:fs'),path=require('node:path'),D=require('../src/database.cjs'),Base=require('./schema.cjs');
const SQL=fs.readFileSync(path.join(__dirname,'../db/002_phase2_staff_monitor.sql'),'utf8');
const TABLES=['staff_affairs_assignments','grade_level_heads','attendance_reminder_runs','school_non_attendance_days'];
const FK=7; // two staff + two grade + two reminder + one dayoff
const MARKER='phase2_staff_monitor_v1';
const CONFIRM='APPLY_PHASE2_TO_RATSADAA_REBUILD_LAB_ONLY';
const STATEMENTS=SQL.split(/;\s*(?:\r?\n|$)/).map(x=>x.trim()).filter(Boolean);
function guard(env,mode){const cfg=D.settings(env);if(cfg.database!=='ratsadaa_rebuild_lab')throw Error('not_exact_rebuild_lab');if(!['--preflight','--apply','--verify'].includes(mode))throw Error('invalid_mode');if(mode==='--apply'&&env.RD_PHASE2_CONFIRM!==CONFIRM)throw Error('explicit_migration_confirmation_required');return cfg}
function matches(v,expanded){const names=expanded?[...Base.TABLES,...TABLES]:Base.TABLES;return v.tables.length===names.length&&names.every(x=>v.tables.includes(x))&&v.fks===Base.FK+(expanded?FK:0)}
async function run(mode,env=process.env,deps={}){
 guard(env,mode);const p=(deps.pool||D.pool)(env);const db=await p.getConnection();let locked=false;
 try{
  const lk=await D.one(db,"SELECT GET_LOCK(CONCAT('rd_rebuild_schema_',DATABASE()),5) AS acquired");if(Number(lk?.acquired)!==1)throw Error('schema_lock_busy');locked=true;
  const base=await D.one(db,"SELECT setting_value FROM app_settings WHERE setting_key='schema_sha256'");if(base?.setting_value!==Base.SHA)throw Error('base_schema_checksum_mismatch');
  const current=await Base.count(db);
  const marker=await D.one(db,'SELECT setting_value FROM app_settings WHERE setting_key=?',[MARKER]);
  const state=marker?.setting_value||null;
  if(mode==='--verify'){
   if(state!=='complete'||!matches(current,true))throw Error('phase2_not_complete');
   console.log('RD_PHASE2_VERIFY_PASS '+JSON.stringify({tables:current.tables.length,fks:current.fks,production:'NO_GO'}));return;
  }
  if(mode==='--preflight'){
   if(!(state===null&&matches(current,false))&&!(state==='complete'&&matches(current,true)))throw Error('unexpected_partial_or_foreign_schema');
   console.log('RD_PHASE2_PREFLIGHT_PASS '+JSON.stringify({stage:state==='complete'?'installed':'baseline',tables:current.tables.length,fks:current.fks,sql_writes:false,production:'NO_GO'}));return;
  }
  if(state!==null||!matches(current,false))throw Error('baseline_required_or_partial_schema');
  if(STATEMENTS.length!==4||!STATEMENTS.every((s,i)=>new RegExp('CREATE TABLE\\s+'+TABLES[i]+'\\s*\\(').test(s))||(SQL.match(/FOREIGN KEY\s*\(/g)||[]).length!==FK)throw Error('migration_sql_inventory_mismatch');
  // These CREATE TABLEs auto-commit. If anything fails, stop and inspect; no retry.
  for(const stmt of STATEMENTS)await db.query(stmt);
  const after=await Base.count(db);if(!matches(after,true))throw Error('partial_schema_stop_and_inspect');
  await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)',[MARKER,'complete']);
  const verified=await Base.verify(db);if(!verified.phase2_migration)throw Error('postcheck_failed');
  console.log('RD_PHASE2_APPLY_PASS '+JSON.stringify({tables:verified.tables,fks:verified.fks,production:'NO_GO'}));
 }finally{if(locked)try{await db.query("SELECT RELEASE_LOCK(CONCAT('rd_rebuild_schema_',DATABASE()))")}catch{}db.release();await p.end()}
}
if(require.main===module)run(process.argv[2]).catch(e=>{console.error('RD_PHASE2_BLOCKED '+(/^[a-z0-9_]+$/.test(e.message)?e.message:'migration_or_db_error')+' — DO NOT REPEAT APPLY IF PARTIAL');process.exitCode=1});
module.exports={SQL,TABLES,FK,MARKER,CONFIRM,STATEMENTS,guard,matches,run};
