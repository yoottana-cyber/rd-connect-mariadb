'use strict';
// READ ONLY: analysis of the isolated MariaDB LAB ahead of the proposed duties migration.
// No DDL, DML, or requests to the public web app.
const D=require('../src/database.cjs');
const S=require('./schema.cjs');
const BASE='ratsadaa_rebuild_lab';
function guard(env=process.env){
 const c=D.settings(env);
 if(c.database!==BASE)throw Error('unexpected_lab_target');
 return c;
}
async function run(env=process.env,deps={}){
 guard(env);
 const pool=(deps.pool||D.pool)(env);
 let count,verify,rooms;
 try{
  verify=await S.verify(pool);
  const x=await D.one(pool,"SELECT COUNT(*) AS n FROM classrooms WHERE active=1");
  rooms=Number(x?.n||0);
  count=await S.count(pool);
 }finally{await pool.end()}
 if(verify.tables!==21||verify.fks!==29||rooms!==48)throw Error('baseline_schema_or_school_catalog_mismatch');
 const result={status:'PASS_PREP_ONLY',database:BASE,baseline_tables:count.tables.length,baseline_fks:count.fks,active_rooms:rooms,ddl:false,dml:false,production:'NO_GO'};
 return result;
}
if(require.main===module)run().then(x=>console.log('RD_DUTIES_PREFLIGHT_REPORT='+JSON.stringify(x))).catch(e=>{console.error('RD_DUTIES_PREFLIGHT_BLOCKED '+(/^[a-z0-9_]+$/.test(e.message)?e.message:'database_or_schema'));process.exitCode=1});
module.exports={guard,run};
