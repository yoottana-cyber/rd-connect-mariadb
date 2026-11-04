'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),D=require('../src/database.cjs'),S=require('../src/server.cjs');
const mount='/web/rd-connect-rebuild-lab',secret='s'.repeat(64);
const cfg=S.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:secret,RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_APP_MOUNT:mount,RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'});
async function request(pool,path,method,body,cookie,csrf){
 const bytes=body===undefined?'':JSON.stringify(body),response={},headers={
  ...(bytes?{'content-type':'application/json','content-length':String(Buffer.byteLength(bytes))}:{}),
  ...(cookie?{cookie:'rd_session='+cookie}:{}),...(csrf?{'x-rd-csrf':csrf}:{})
 };
 const req={url:mount+path,method,headers,async *[Symbol.asyncIterator](){if(bytes)yield Buffer.from(bytes)}};
 const res={setHeader(k,v){response[k]=v},writeHead(code,h){response.code=code;response.headers=h},end(data){response.data=JSON.parse(String(data))}};
 await S.handle(req,res,{p:pool,cfg});return response;
}
test('portal auth refuses cross-role login, creates HttpOnly cookie for linked role and revokes session on logout',async()=>{
 const orig=D.one,rolePasswords=C.freshPassword('synthetic-password');
 const state={role:'teacher',sessions:[],revoked:0,hash:null};
 const db={
  release(){},
  async execute(sql,args){
   if(sql.startsWith('INSERT INTO sessions')){
    state.sessions.push({token_hash:args[0],account_id:args[1],csrf_hash:args[2]});
    state.hash=args[0];return [{}];
   }
   if(sql.startsWith('DELETE FROM sessions')){state.revoked++;return [{}]}
   if(sql.startsWith('DELETE FROM login_attempts'))return [{}];
   throw Error('Unexpected SQL '+sql);
  }
 };
 const pool={async getConnection(){return db}};
 D.one=async(_db,sql,args)=>{
  if(sql.includes('FROM login_attempts'))return null;
  if(sql.includes('FROM accounts WHERE username'))return {
   id:9,username:'demo-person',display_name:'LAB Test',
   role:state.role,password_salt:rolePasswords.salt,password_hash:rolePasswords.hash
  };
  if(sql.includes('FROM sessions s JOIN accounts'))return state.sessions.length?
   {id:9,username:'demo-person',display_name:'LAB Test',role:state.role,
    csrf_hash:state.sessions.at(-1).csrf_hash}:null;
  throw Error('Unexpected SELECT '+sql);
 };
 try{
  const input={username:'demo-person',password:'synthetic-password',role:'student'};
  const denied=await request(pool,'/api/portal/auth/login','POST',input);
  assert.equal(denied.code,401);assert.equal(denied.data.error,'invalid_credentials');
  assert.equal(state.sessions.length,0);
  assert.equal(denied['Set-Cookie'],undefined);
  state.role='student';
  const login=await request(pool,'/api/portal/auth/login','POST',input);
  assert.equal(login.code,200);
  assert.equal(login.data.account.role,'student');
  assert.match(login['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/);
  assert.match(login['Set-Cookie'],/Path=\/web\/rd-connect-rebuild-lab/);
  const token=login['Set-Cookie'].split(';')[0].slice('rd_session='.length);
  const me=await request(pool,'/api/portal/auth/me','GET',undefined,token);
  assert.equal(me.code,200);
  assert.equal(me.data.account.role,'student');
  assert.equal(me.data.account.must_change_password,false);
  const logout=await request(pool,'/api/portal/auth/logout','POST',{},token,me.data.csrf);
  assert.equal(logout.code,200);
  assert.equal(state.revoked,1);
  assert.match(logout['Set-Cookie'],/Max-Age=0/);
  state.role='teacher';
  const notPortal=await request(pool,'/api/portal/auth/me','GET',undefined,token);
  assert.equal(notPortal.code,403);
 }finally{D.one=orig}
});
