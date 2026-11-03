'use strict';
const {pool,one}=require('../src/database.cjs'),C=require('../src/core.cjs');
async function run(env=process.env){
 if(env.RD_ADMIN_CONFIRM!=='BOOTSTRAP_ONE_ADMIN_ON_NEW_LAB'||!env.RD_DB_NAME?.endsWith('_lab'))throw Error('admin_confirmation_required');
 if(!env.RD_ADMIN_USERNAME||!env.RD_ADMIN_NAME||!env.RD_ADMIN_PASSWORD||env.RD_ADMIN_PASSWORD.length<12)throw Error('admin_setup_missing');
 const p=pool(env);try{const {SHA}=require('./schema.cjs');const schema=await one(p,"SELECT setting_value FROM app_settings WHERE setting_key='schema_sha256'");if(schema?.setting_value!==SHA)throw Error('schema_not_verified');const found=await one(p,'SELECT COUNT(*) AS n FROM accounts');if(Number(found.n)!==0)throw Error('existing_accounts_refused');if(!/^[a-z0-9._-]{3,80}$/.test(env.RD_ADMIN_USERNAME))throw Error('admin_invalid_username');const saltHash=C.freshPassword(env.RD_ADMIN_PASSWORD);await p.execute('INSERT INTO accounts(username,password_salt,password_hash,display_name,role) VALUES(?,?,?,?,?)',[C.saneString(env.RD_ADMIN_USERNAME,80),saltHash.salt,saltHash.hash,C.saneString(env.RD_ADMIN_NAME,180),'admin']);console.log('RD_REBUILD_ADMIN_CREATED — remove temporary password and confirmation from Environment Variables now.')}finally{await p.end()}}
if(require.main===module)run().catch(e=>{console.error('RD_REBUILD_ADMIN_STOPPED ('+(/^[a-z0-9_]+$/.test(e.message)?e.message:'invalid_setup')+')');process.exitCode=1});
module.exports={run};
