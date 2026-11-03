'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pool,settings,rows,one}=require('../src/database.cjs');
const C=require('../src/core.cjs');
const SQL=fs.readFileSync(path.join(__dirname,'../db/001_schema.sql'),'utf8');
const TABLES=[...SQL.matchAll(/CREATE TABLE\s+([a-z_]+)\s*\(/g)].map(x=>x[1]);
const FK=(SQL.match(/FOREIGN KEY\s*\(/g)||[]).length;
const SHA=crypto.createHash('sha256').update(SQL).digest('hex');
const STATEMENTS=SQL.split(/;\s*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean);
const ALLOW='CREATE_NEW_EMPTY_RD_CONNECT_LAB_ONLY';
function guard(env,mode){const cfg=settings(env);if(!/_lab$/.test(cfg.database))throw Error('schema_lab_database_required');if(mode!=='--verify'&&env.RD_SCHEMA_CONFIRM!==ALLOW)throw Error('schema_lab_confirmation_required');return cfg}
async function count(p){const [a,b]=await Promise.all([
 rows(p,"SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME"),
 rows(p,"SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='FOREIGN KEY'")]);return {tables:a.map(x=>x.TABLE_NAME),fks:Number(b[0]?.n||0)}}
async function verify(p){
 const actual=await count(p);
 const state=await one(p,"SELECT setting_value FROM app_settings WHERE setting_key='schema_sha256'");
 if(state?.setting_value!==SHA)throw Error('schema_checksum_mismatch');
 const marker=await one(p,"SELECT setting_value FROM app_settings WHERE setting_key='phase2_staff_monitor_v1'");
 const stage=marker?.setting_value||null;
 if(stage!==null&&stage!=='complete')throw Error('unknown_phase2_marker');
 const phase2d=await one(p,"SELECT setting_value FROM app_settings WHERE setting_key='phase2d_push_receipts_v1'");
 const ready=phase2d?.setting_value||null;
 if(ready!==null&&ready!=='complete')throw Error('unknown_phase2d_marker');
 if(ready==='complete'&&stage!=='complete')throw Error('phase2d_requires_phase2');
 const extra=stage==='complete'?['staff_affairs_assignments','grade_level_heads','attendance_reminder_runs','school_non_attendance_days']:[];
 const expected=[...TABLES,...extra,...(ready==='complete'?['push_delivery_receipts']:[])];const fkExpected=FK+(stage==='complete'?7:0)+(ready==='complete'?2:0);
 if(actual.tables.length!==expected.length||expected.some(x=>!actual.tables.includes(x))||actual.fks!==fkExpected)throw Error('schema_inventory_mismatch');
 return {tables:actual.tables.length,fks:actual.fks,checksum_valid:true,phase2_migration:stage==='complete',phase2d_migration:ready==='complete'};
}
async function run(mode,env=process.env){guard(env,mode);const p=pool(env);const db=await p.getConnection();let gotLock=false;try{
 const a=await one(db,"SELECT GET_LOCK(CONCAT('rd_rebuild_schema_',DATABASE()),5) AS acquired");if(Number(a?.acquired)!==1)throw Error('schema_install_lock_busy');gotLock=true;
 if(mode==='--verify'){const r=await verify(db);console.log('RD_REBUILD_SCHEMA_VERIFY_PASS '+JSON.stringify({...r,production:'NO_GO'}));return}
 const inventory=await count(db);if(inventory.tables.length>0)throw Error('new_database_not_empty_refused');const collation=await one(db,'SELECT DEFAULT_CHARACTER_SET_NAME AS charset FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=DATABASE()');if(collation?.charset!=='utf8mb4')throw Error('utf8mb4_database_required');
 if(mode==='--check'){console.log('RD_REBUILD_SCHEMA_PREFLIGHT_PASS '+JSON.stringify({database:settings(env).database,planned_tables:TABLES.length,planned_fks:FK,production:'NO_GO'}));return}
 if(mode!=='--install')throw Error('invalid_mode');
 // CREATE TABLE auto-commits on MariaDB. On failure preserve partial schema and STOP.
 for(const statement of STATEMENTS){if(!/^\s*(?:--[^\n]*\n\s*)*CREATE TABLE\s+[a-z_]+\s*\(/.test(statement))throw Error('unexpected_schema_statement');await db.query(statement)}
 // School's standard 48 room catalog: M1-M3 nine rooms each, M4-M6 seven each.
 for(let grade=1;grade<=6;grade++)for(let room=1;room<=(grade<=3?9:7);room++)await db.execute('INSERT INTO classrooms(grade,room,label) VALUES(?,?,?)',[grade,room,`ม.${grade}/${room}`]);
 await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)',['schema_sha256',SHA]);
 const ready=await verify(db);const room=await one(db,'SELECT COUNT(*) AS n FROM classrooms');if(Number(room.n)!==48)throw Error('room_seed_failed');
 console.log('RD_REBUILD_SCHEMA_INSTALLED '+JSON.stringify({...ready,rooms:48,production:'NO_GO'}));
 }finally{if(gotLock)try{await db.query("SELECT RELEASE_LOCK(CONCAT('rd_rebuild_schema_',DATABASE()))")}catch{}db.release();await p.end()}}
if(require.main===module){run(process.argv[2]).catch(e=>{console.error('RD_REBUILD_SCHEMA_STOPPED ('+(e.message&&/^[a-z0-9_]+$/.test(e.message)?e.message:'db_or_sql_error')+'). DO NOT RETRY INSTALL ON PARTIAL SCHEMA.');process.exitCode=1})}
module.exports={TABLES,FK,SHA,STATEMENTS,ALLOW,guard,count,verify,run};
