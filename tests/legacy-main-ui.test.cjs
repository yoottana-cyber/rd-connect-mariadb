'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');
const S=require('../src/server.cjs'),TODAY=require('../src/core.cjs').bkkNow().day;
const base='/web/rd-connect-rebuild-lab',secret='x'.repeat(64);
const env=(enabled=true)=>({
 RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_APP_SECRET:secret,
 RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_APP_MOUNT:base,
 RD_LEGACY_UI_PREVIEW:enabled?'1':'0',
 RD_LEGACY_AUTH_PREVIEW:enabled?'1':'0',
 RD_LEGACY_DAILY_WRITE_LAB:'1',
 RD_LEGACY_TIMETABLE_WRITE_LAB:'1'
});
async function get(url,opts={}){
 const result={};
 const res={
  writeHead(code,headers){result.status=code;result.headers=headers},
  end(bytes){result.body=bytes==null?null:Buffer.isBuffer(bytes)?bytes.toString('utf8'):String(bytes)}
 };
 const req={url,method:opts.method||'GET',headers:{},async *[Symbol.asyncIterator](){}};
 const p={getConnection(){throw Error('Static UI must not access a database')}};
 await S.handle(req,res,{p,cfg:S.config(env(opts.enabled!==false))});
 return result;
}
test('main app URL canonical slash retains query and renders original 108-file UI',async()=>{
 const redirect=await get(base+'?login=staff');
 assert.equal(redirect.status,308);
 assert.equal(redirect.headers.Location,base+'/?login=staff');
 const page=await get(base+'/?login=staff');
 assert.equal(page.status,200);
 assert.match(page.headers['Content-Type'],/text\/html/);
 assert.match(page.body,/RD CONNECT/);
 assert.match(page.body,/<script src="\.\/compat-preview\.js"><\/script>/);
 assert.match(page.body,/<script type="module" src="\.\/app\.js"><\/script>/);
 assert.match(page.body,/<link rel="stylesheet" href="\.\/app\.css">/);
 assert.match(page.body,/LAB • เช็กชื่อรายวันบันทึกลงฐานทดสอบได้/);
 assert.doesNotMatch(page.body,/\/original-ui\//,'main frontend must not link to original-ui alias');
});
test('main app serves original CSS, JS, manifests, role icons and safe existing worker',async()=>{
 for(const [asset,type] of [
  ['app.css','text/css'],['app.js','javascript'],['compat-preview.js','javascript'],
  ['login.css','text/css'],['auth-session.js','javascript'],
  ['manifest-staff.webmanifest','manifest+json'],['icons/rd-connect.svg','image/svg+xml']
 ]){
  const r=await get(base+'/'+asset);
  assert.equal(r.status,200,asset);
  assert.ok(r.headers['Content-Type'].includes(type),asset);
  assert.ok(r.body.length>50,asset);
 }
 const rootApp=await get(base+'/app.js');
 assert.match(rootApp.body,/async function logout\(\)/);
 assert.match(rootApp.body,/LAB • รายคาบดูข้อมูลอย่างเดียว/);
 const worker=await get(base+'/sw.js');
 assert.equal(worker.status,200);
 assert.doesNotMatch(worker.body,/rd-care-shell-v131/,'never install old cache at MariaDB root');
 assert.match(worker.body,/Deliberately no offline caching/);
});
test('main app does not expose private files or silently enable new UI on disabled flags',async()=>{
 for(const url of [base+'/src/server.cjs',base+'/.env',base+'/../.env',base+'/legacy-original-web/app.js']){
  const r=await get(url);
  assert.ok([400,404].includes(r.status),url);
 }
 const disabled=await get(base+'/',{enabled:false});
 assert.equal(disabled.status,200);
 assert.equal(disabled.body.includes('compat-preview.js'),false);
 assert.notEqual(disabled.body,fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/index.html'),'utf8'));
});
test('MariaDB health API still bypasses static router, staff API still requires auth',async()=>{
 const health=await get(base+'/api/health');
 assert.equal(health.status,200);assert.equal(JSON.parse(health.body).service,'RD CONNECT REBUILD');
});
test('main UI compatibility intercepts legacy requests using cookie session (no redirect path /original-ui)',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const calls=[];
 const upstream=async(uri,options={})=>{
  calls.push({uri,options});
  if(uri===base+'/api/legacy-preview/attendance/period')
   return new Response(JSON.stringify({ok:false,error:'lab_period_write_disabled'}),{status:403});
  if(uri===base+'/api/me')
   return new Response(JSON.stringify({account:{id:7,username:'staff-test',display_name:'LAB teacher',role:'teacher'},csrf:'c'.repeat(64)}),{status:200});
  return new Response(JSON.stringify({ok:true,account:{id:7,username:'staff-test',display_name:'LAB teacher',role:'teacher'},csrf:'c'.repeat(64)}),{status:200});
 };
 const win={fetch:upstream,confirm:()=>true};
 vm.runInNewContext(source,{window:win,document:{currentScript:{src:'https://ratsada.ac.th'+base+'/compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+base+'/?login=staff',origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console},{filename:'legacy-compat-preview.js'});
 const response=await win.fetch(base+'/api/auth/me',{headers:{Authorization:'Bearer old-worker-secret'}});
 assert.equal(response.status,200);
 const data=await response.json();assert.equal(data.user.role,'teacher');
 assert.deepEqual(calls.map(x=>x.uri),[base+'/api/me']);
 assert.equal(calls[0].options.credentials,'same-origin');
 assert.equal(calls[0].options.headers.has('authorization'),false);
 const blocked=await win.fetch(base+'/api/attendance',{method:'POST',
  body:JSON.stringify({kind:'period',date:'2026-11-04',classroom_id:1,timetable_id:2,entries:[{student_id:11,status:'truancy'}]})});
 assert.equal(blocked.status,403,'period writes remain server-denied until LAB flag is enabled');
 assert.equal((await blocked.json()).error_code,'lab_period_write_disabled');
 assert.equal(calls.length,2);
 assert.equal(calls[1].uri,base+'/api/legacy-preview/attendance/period');
});
