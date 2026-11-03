'use strict';
// RD CONNECT REBUILD — Read-only live acceptance check against the REAL LAB MariaDB + HTTPS application.
// No INSERT/UPDATE/DELETE/DDL, no login attempt, no credentials printed, no student PII returned.
const D = require('../src/database.cjs');
const Schema = require('./schema.cjs');
const {config} = require('../src/server.cjs');
const TARGET_DB = 'ratsadaa_rebuild_lab';
const TARGET_ORIGIN = 'https://ratsada.ac.th';
const TARGET_MOUNT = '/web/rd-connect-rebuild-lab';
const timeoutMs=8000;
function safety(env=process.env){
 const cfg=config(env);const db=D.settings(env);
 if(db.database!==TARGET_DB || cfg.origin!==TARGET_ORIGIN || cfg.mount!==TARGET_MOUNT)throw Error('unexpected_lab_target');
 return {cfg,db};
}
const check=(id,ok,detail)=>({check:id,result:ok?'PASS':'FAIL',...(detail?{detail}:{} )});
async function probe(url,opts={}){
 const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(timeoutMs),headers:{'User-Agent':'RD-CONNECT-REBUILD-LAB-READONLY-CHECK',...(opts.headers||{})},method:opts.method||'GET'});
 const contentType=(r.headers.get('content-type')||'').toLowerCase();
 let body={};if((contentType.includes('application/json')||contentType.includes('+json'))&&opts.method!=='HEAD')try{body=await r.json()}catch{};
 return {status:r.status,contentType,body,cacheControl:(r.headers.get('cache-control')||'').toLowerCase(),nosniff:(r.headers.get('x-content-type-options')||'').toLowerCase()};
}
async function run(env=process.env, deps={}){
 const report={suite:'RD_CONNECT_REBUILD_REAL_LAB_CHECK_V1',mode:'LIVE_MARIADB_AND_PUBLIC_HTTPS_READ_ONLY',database:TARGET_DB,origin:TARGET_ORIGIN,mount:TARGET_MOUNT,sql_writes:false,auth_attempts:false,production:'NO_GO',checks:[]};
 let p;
 try{
  safety(env);report.checks.push(check('TARGET_GUARD',true));
  p=(deps.pool||D.pool)(env);
  const conn=await p.getConnection();
  try{
   const [c]=await conn.query('SELECT DATABASE() AS selected, @@character_set_database AS charset');
   report.checks.push(check('DB_TARGET_AND_CHARSET',c[0]?.selected===TARGET_DB&&c[0]?.charset==='utf8mb4'));
   const [a]=await conn.query("SELECT COUNT(*) AS total, SUM(CASE WHEN role='admin' AND active=1 THEN 1 ELSE 0 END) AS admins FROM accounts");
   report.account_count=Number(a[0]?.total||0);report.active_admin_count=Number(a[0]?.admins||0);
   report.checks.push(check('ADMIN_EXISTS',report.active_admin_count>=1));
   const [r]=await conn.query('SELECT COUNT(*) AS n FROM classrooms');
   report.room_count=Number(r[0]?.n||0);report.checks.push(check('ROOM_CATALOG_48',report.room_count===48));
   const [s]=await conn.query('SELECT COUNT(*) AS n FROM students');
   report.student_count=Number(s[0]?.n||0); // aggregate only: no names, identifiers or birthdays
   const [links]=await conn.query('SELECT (SELECT COUNT(*) FROM student_account_links) AS student_links, (SELECT COUNT(*) FROM guardian_student_links) AS guardian_links');
   report.student_links=Number(links[0]?.student_links||0);report.guardian_links=Number(links[0]?.guardian_links||0);
   report.checks.push(check('DB_COUNTS_READABLE',true));
  }finally{conn.release();}
  try{const x=await Schema.verify(p);report.checks.push(check('SCHEMA_BASE_PHASE2_OR_PUSH_RECEIPTS',x.checksum_valid===true&&((x.tables===21&&x.fks===29&&!x.phase2_migration)||(x.tables===25&&x.fks===36&&x.phase2_migration&&!x.phase2d_migration)||(x.tables===26&&x.fks===38&&x.phase2d_migration))))}
  catch{report.checks.push(check('SCHEMA_BASE_PHASE2_OR_PUSH_RECEIPTS',false,'schema_verify_failed'))}
 }catch(e){report.checks.push(check('REAL_DB_READ',false,e.message==='unexpected_lab_target'?'unexpected_lab_target':'connection_or_sql_failed'))}
 finally{if(p)try{await p.end()}catch{}}
 const base=TARGET_ORIGIN+TARGET_MOUNT;
 const endpointChecks=[
  ['HTTPS_HOME',base+'/',{method:'HEAD'},r=>r.status===200&&r.contentType.includes('text/html')],
  ['HTTPS_HEALTH',base+'/api/health',{},r=>r.status===200&&r.body?.ok===true&&r.body?.production_ready===false&&r.nosniff==='nosniff'],
  ['ANONYMOUS_ME_DENIED',base+'/api/me',{},r=>r.status===401&&r.body?.ok===false],
  ['ANONYMOUS_ADMIN_DENIED',base+'/api/admin/accounts',{},r=>r.status===401&&r.body?.ok===false],
  ['CROSS_ORIGIN_DENIED',base+'/api/health',{headers:{Origin:'https://not-ratsada.invalid'}},r=>r.status===403&&r.body?.error==='origin_denied']
 ];
 const fetcher=deps.fetcher||probe;
 const completed=await Promise.all(endpointChecks.map(async ([name,url,options,validate])=>{
  try{const reply=await fetcher(url,options);return check(name,validate(reply),validate(reply)?undefined:`status_${reply.status}_unexpected`)}
  catch{return check(name,false,'https_unreachable_or_timeout')}
 }));
 report.checks.push(...completed);
 report.passed=report.checks.filter(x=>x.result==='PASS').length;
 report.failed=report.checks.filter(x=>x.result==='FAIL').length;
 report.result=report.failed?'BLOCKED':'PASS';
 return report;
}
if(require.main===module)run().then(r=>{console.log('RD_REBUILD_LIVE_CHECK_REPORT='+JSON.stringify(r));if(r.failed)process.exitCode=2}).catch(()=>{console.log('RD_REBUILD_LIVE_CHECK_REPORT='+JSON.stringify({suite:'RD_CONNECT_REBUILD_REAL_LAB_CHECK_V1',result:'BLOCKED',error:'unexpected_error',production:'NO_GO'}));process.exitCode=2});
module.exports={safety,probe,run};
