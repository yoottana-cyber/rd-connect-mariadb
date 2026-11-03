'use strict';
// RD CONNECT REBUILD CLEAN V1: read-only and privacy-preserving MariaDB diagnostics.
// No write transactions, data exports, DDL, synthetic fixtures, or public routes.
const CONFIRM='CREATE_NEW_EMPTY_RD_CONNECT_LAB_ONLY';
const INPUT_KEYS=Object.freeze(['RD_DB_HOST','RD_DB_PORT','RD_DB_NAME','RD_DB_USER','RD_DB_PASSWORD','RD_SCHEMA_CONFIRM']);
const NEED_KEYS=Object.freeze(['RD_DB_HOST','RD_DB_NAME','RD_DB_USER','RD_DB_PASSWORD']);
function category(e){
 const code=String(e?.code||'').toUpperCase();
 const msg=String(e?.message||'');
 if(/^missing_RD_DB_(HOST|NAME|USER|PASSWORD)$/.test(msg))return 'MISSING_DATABASE_ENV_VARIABLE';
 if(/^invalid_db_(target|port)$/.test(msg))return 'INVALID_DATABASE_ENV_VALUE';
 if(msg==='legacy_or_live_database_refused')return 'UNSAFE_DATABASE_NAME_REFUSED';
 if(msg==='schema_lab_database_required')return 'DATABASE_NAME_NOT_LAB';
 if(msg==='schema_lab_confirmation_required')return 'SCHEMA_CONFIRMATION_MISSING_OR_WRONG';
 if(code==='MODULE_NOT_FOUND'&&/mysql2/.test(msg))return 'MYSQL2_DEPENDENCY_MISSING';
 if(code==='ER_ACCESS_DENIED_ERROR')return 'DB_AUTH_DENIED';
 if(code==='ER_BAD_DB_ERROR'||code==='ER_DB_CREATE_EXISTS')return 'DATABASE_NOT_FOUND';
 if(['ER_DBACCESS_DENIED_ERROR','ER_TABLEACCESS_DENIED_ERROR','ER_SPECIFIC_ACCESS_DENIED_ERROR','ER_COLUMNACCESS_DENIED_ERROR'].includes(code))return 'DATABASE_PRIVILEGES_DENIED';
 if(code==='ENOTFOUND'||code==='EAI_AGAIN')return 'DATABASE_HOST_NOT_FOUND';
 if(code==='ECONNREFUSED')return 'DATABASE_PORT_OR_SERVICE_UNREACHABLE';
 if(code==='ETIMEDOUT'||code==='PROTOCOL_SEQUENCE_TIMEOUT')return 'DATABASE_CONNECTION_TIMED_OUT';
 if(code==='ER_CON_COUNT_ERROR')return 'DATABASE_TOO_MANY_CONNECTIONS';
 if(code==='PROTOCOL_CONNECTION_LOST')return 'DATABASE_CONNECTION_LOST';
 if(code==='ER_PARSE_ERROR'||code==='ER_BAD_FIELD_ERROR'||code==='ER_NO_SUCH_TABLE')return 'DATABASE_QUERY_ERROR';
 if(code==='ER_LOCK_WAIT_TIMEOUT'||code==='ER_LOCK_DEADLOCK')return 'DATABASE_LOCK_ERROR';
 if(msg==='schema_inventory_not_empty')return 'DATABASE_NOT_EMPTY';
 if(msg==='schema_wrong_charset')return 'DATABASE_CHARSET_NOT_UTF8MB4';
 if(msg==='schema_wrong_database')return 'DATABASE_SELECTION_MISMATCH';
 if(msg==='schema_lab_confirmation_required')return 'SCHEMA_CONFIRMATION_MISSING_OR_WRONG';
 return 'UNCLASSIFIED_DATABASE_ERROR';
}
function presence(env){return Object.fromEntries(INPUT_KEYS.map(k=>[k,Boolean(env[k])]))}
function secureReport(info){return Object.freeze({suite:'RD_CONNECT_REBUILD_DB_DIAG_V1',operations:'READ_ONLY_SELECT',schema_write:false,production:'NO_GO',...info})}
async function diagnose({env=process.env,connect,getSettings,write=console.log}={}){
 const report={config_present:presence(env),confirmation_matches:env.RD_SCHEMA_CONFIRM===CONFIRM,stage:'CONFIG',connection:false,selected_database:false,schema_visible:false};
 let client;
 const emit=(result,next_action,extra={})=>write('RD_REBUILD_DB_DIAG_REPORT='+JSON.stringify(secureReport({...report,...extra,result,next_action})));
 try{
  const cfg=(getSettings||((e)=>require('../src/database.cjs').settings(e)))(env); // Use original app settings on the server.
  if(!cfg.database.endsWith('_lab'))throw Error('schema_lab_database_required');
  if(env.RD_SCHEMA_CONFIRM!==CONFIRM)throw Error('schema_lab_confirmation_required');
  // Driver loading deferred so offline tests run without a database or network.
  const make=connect||((options)=>require('mysql2/promise').createConnection(options));
  report.stage='CONNECT';
  client=await make({...cfg,connectTimeout:8000,multipleStatements:false});
  report.connection=true;
  report.stage='SELECT_DATABASE';
  const [[selected]]=await client.execute('SELECT DATABASE() AS current_database');
  report.selected_database=String(selected?.current_database||'')===cfg.database;
  if(!report.selected_database)throw Error('schema_wrong_database');
  report.stage='SCHEMA_INVENTORY';
  const [[counts]]=await client.execute("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()");
  const [[fks]]=await client.execute("SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='FOREIGN KEY'");
  const [[charsets]]=await client.execute("SELECT DEFAULT_CHARACTER_SET_NAME AS charset FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=DATABASE()");
  report.schema_visible=true;
  report.table_count=Number(counts?.n);
  report.foreign_key_count=Number(fks?.n);
  report.charset_utf8mb4=charsets?.charset==='utf8mb4';
  if(!Number.isSafeInteger(report.table_count)||!Number.isSafeInteger(report.foreign_key_count))throw Error('schema_inventory_unknown');
  if(report.table_count!==0)throw Error('schema_inventory_not_empty');
  if(!report.charset_utf8mb4)throw Error('schema_wrong_charset');
  report.stage='COMPLETE';
  emit('READY_FOR_DB_CHECK','RUN_DB_CHECK_NOT_DB_INSTALL');return 0;
 }catch(e){
  const error_category=category(e);
  const instruction={
   MISSING_DATABASE_ENV_VARIABLE:'CHECK_DIRECTADMIN_ENV_VARIABLES',
   INVALID_DATABASE_ENV_VALUE:'CHECK_DB_HOST_NAME_AND_PORT',
   UNSAFE_DATABASE_NAME_REFUSED:'USE_SEPARATE_NEW_LAB_DATABASE',
   DATABASE_NAME_NOT_LAB:'USE_DATABASE_NAME_ENDING_IN_LAB',
   SCHEMA_CONFIRMATION_MISSING_OR_WRONG:'CHECK_RD_SCHEMA_CONFIRM_EXACT_VALUE',
   MYSQL2_DEPENDENCY_MISSING:'RUN_NPM_INSTALL_AND_VERIFY_NODE_MODULES',
   DB_AUTH_DENIED:'CHECK_FULL_DATABASE_USERNAME_PASSWORD_AND_HOST',
   DATABASE_NOT_FOUND:'CREATE_DATABASE_OR_CHECK_FULL_NAME_IN_DIRECTADMIN',
   DATABASE_PRIVILEGES_DENIED:'GRANT_ONLY_NEW_LAB_DATABASE_USER_PERMISSIONS',
   DATABASE_HOST_NOT_FOUND:'CHECK_HOST_WITH_HOSTING_PROVIDER',
   DATABASE_PORT_OR_SERVICE_UNREACHABLE:'CHECK_DATABASE_HOST_PORT_AND_SERVICE',
   DATABASE_CONNECTION_TIMED_OUT:'CHECK_DATABASE_CONNECTIVITY',
   DATABASE_TOO_MANY_CONNECTIONS:'CONTACT_HOSTING_PROVIDER',
   DATABASE_CONNECTION_LOST:'CHECK_DATABASE_SERVICE',
   DATABASE_QUERY_ERROR:'CHECK_MYSQL_VERSION_AND_INFORMATION_SCHEMA_PERMISSION',
   DATABASE_LOCK_ERROR:'REVIEW_ACTIVE_DATABASE_CONNECTIONS',
   DATABASE_NOT_EMPTY:'STOP_DO_NOT_INSTALL_OR_CLEAR_TABLES',
   DATABASE_CHARSET_NOT_UTF8MB4:'STOP_CONFIRM_DATABASE_CHARACTER_SET_WITH_ADMIN',
   DATABASE_SELECTION_MISMATCH:'STOP_CHECK_SELECTED_DATABASE',
   UNCLASSIFIED_DATABASE_ERROR:'STOP_COLLECT_SERVER_LOG_WITH_SECRETS_REDACTED'
  }[error_category]||'STOP_COLLECT_SERVER_LOG_WITH_SECRETS_REDACTED';
  emit('BLOCKED',instruction,{error_category});return 2;
 }finally{
  if(client&&typeof client.end==='function')try{await client.end()}catch{}
 }
}
if(require.main===module){diagnose().then(code=>{process.exitCode=code},()=>{console.error('RD_REBUILD_DB_DIAG_FATAL — check script files; no database changes attempted');process.exitCode=2})}
module.exports={category,presence,diagnose};
