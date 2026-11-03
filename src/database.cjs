'use strict';
const mysql=require('mysql2/promise');
const {err}=require('./core.cjs');
const IDENT=/^[a-zA-Z0-9_]+$/;
function settings(env=process.env){
 for(const k of ['RD_DB_HOST','RD_DB_NAME','RD_DB_USER','RD_DB_PASSWORD'])if(!env[k])throw Error('missing_'+k);
 if(!IDENT.test(env.RD_DB_NAME)||!/^[-.a-zA-Z0-9]+$/.test(env.RD_DB_HOST))throw Error('invalid_db_target');
 if(/(^|_)(prod|production|connect_lab|connect)$/.test(env.RD_DB_NAME))throw Error('legacy_or_live_database_refused');
 const port=Number(env.RD_DB_PORT||3306);if(!Number.isInteger(port)||port<1||port>65535)throw Error('invalid_db_port');
 return {host:env.RD_DB_HOST,port,user:env.RD_DB_USER,password:env.RD_DB_PASSWORD,database:env.RD_DB_NAME,charset:'utf8mb4',timezone:'Z',connectionLimit:6,waitForConnections:true,queueLimit:100,multipleStatements:false,decimalNumbers:false};
}
function pool(env=process.env){return mysql.createPool(settings(env))}
async function tx(p,fn){const db=await p.getConnection();try{await db.beginTransaction();const v=await fn(db);await db.commit();return v}catch(e){try{await db.rollback()}catch{}throw e}finally{db.release()}}
async function rows(db,sql,args=[]){const [r]=await db.execute(sql,args);return r}
async function one(db,sql,args=[]){return (await rows(db,sql,args))[0]||null}
async function log(db,actor,action,typ,id){await db.execute('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id) VALUES(?,?,?,?)',[actor||null,action,typ,String(id)])}
function sqlError(e){if(e?.status)return e; if(['ER_DUP_ENTRY'].includes(e?.code))return err(409,'duplicate_record');if(['ER_LOCK_WAIT_TIMEOUT','ER_LOCK_DEADLOCK'].includes(e?.code))return err(503,'busy_retry');return err(500,'server_error')}
module.exports={settings,pool,tx,rows,one,log,sqlError};
