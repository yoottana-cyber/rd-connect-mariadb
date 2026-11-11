'use strict';
// Static-source + mocked-browser route audit. Never connects to MariaDB or network.
// A forwarded mock call is NOT proof of a working backend, permission or response.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.resolve(__dirname,'..');
const School=require('./service.cjs');
const LiveUI=require('./legacy-live-ui.cjs');
const UI=path.join(ROOT,'legacy-original-web');
const BRIDGE=path.join(ROOT,'src/legacy-compat-preview.js');
const SERVER=path.join(ROOT,'src/server.cjs');
const BASE='/rd-audit/';
const OLD=BASE+'original-ui/api/';
const NEW=BASE+'api/';
const ORIGIN='https://rd-audit.invalid';
const OBSOLETE=new Set([
 '/api/student/late/report','/api/late/self/code','/api/late/self/requests',
 '/api/late'
]);
const CRITICAL=Object.freeze([
 '/api/auth/me','/api/dashboard','/api/my-timetable',
 '/api/my-timetable/report','/api/admin/users','/api/affairs/attendance',
 '/api/portal/children','/api/admin/rd-care/readiness',
 '/api/admin/rd-care/advisor-gaps','/api/admin/rd-care/menu-api-audit'
]);
function jsFiles(dir){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
  if(entry.name==='vendor'||entry.name==='sw.js')return [];
  const full=path.join(dir,entry.name);
  return entry.isDirectory()?jsFiles(full):
   entry.isFile()&&entry.name.endsWith('.js')?[full]:[];
 }).sort();
}
function normalize(raw){
 return raw.split('?')[0].replace(/\$\{[^}\r\n]+\}/g,':param')
  .replace(/\/+$/,'').replace(/:[a-zA-Z]+\+.*$/g,':param');
}
function callsIn(source,file){
 const list=[];
 // Only literal api('/api/...'), call(...) and fetch(...) call sites.
 // Dynamic concatenation, imported route registries and computed URLs still
 // require manual review; do not call these scans exhaustive.
 const pattern=/\b(?:api|call|fetch)\s*\(\s*(["'\x60])(\/api\/[^\r\n]{0,250}?)\1/g;
 for(const match of source.matchAll(pattern)){
  const raw=match[2],route=normalize(raw);
  if(!route.startsWith('/api/'))continue;
  // Interpret options on this call only. Allow POST methods on the next
  // line, but never borrow method options from a subsequent API call.
  const tail=source.slice(match.index+match[0].length,match.index+match[0].length+250);
  const verb=tail.match(/^\s*,\s*\{\s*method\s*:\s*['"\x60](GET|POST|PUT|PATCH|DELETE)/i)||
   tail.match(/^\s*\+[^)\r\n]{0,150},\s*\{\s*method\s*:\s*['"\x60](GET|POST|PUT|PATCH|DELETE)/i);
  const method=verb?verb[1].toUpperCase():'GET';
  const line=source.slice(0,match.index).split('\n').length;
  list.push({route,method,source_file:file,line,
   dynamic:route.includes(':param')||(!raw.includes('?')&&/^\s*\+/.test(tail)),
   obsolete:OBSOLETE.has(route)});
 }
 return list;
}
function browser(role,source){
 const calls=[];
 const raw=async(url,options={})=>{
  calls.push({url:String(url),method:options.method||'GET'});
  const route=String(url).split(NEW)[1]||'';
  const isPortal=role==='guardian'||role==='student';
  const value=route==='me'||route==='portal/auth/me'?
   {ok:true,account:{id:7,role,username:'TEST',display_name:'TEST'},csrf:'c'.repeat(64)}:
   route==='auth/login'||route==='portal/auth/login'?
    {ok:true,account:{id:7,role,username:'TEST',display_name:'TEST'},csrf:'c'.repeat(64)}:
    route==='classrooms'||route==='timetable'||route.endsWith('/accounts')?
     {items:[]}:
     route==='portal/children'?{items:[]}:
     {ok:true,items:[],read_only:true};
  return new Response(JSON.stringify(value),{status:200,
   headers:{'Content-Type':'application/json'}});
 };
 const win={fetch:raw,confirm:()=>false};
 const document={currentScript:{src:ORIGIN+BASE+'original-ui/compat-preview.js'}};
 const location={href:ORIGIN+BASE+'original-ui/',origin:ORIGIN};
 vm.runInNewContext(source,{window:win,document,location,URL,Headers,Response,
  console:{warn(){},error(){},log(){}}},{filename:'rd-care-compat-audit.js',timeout:1800});
 return {fetch:win.fetch,calls};
}
function sample(route){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',
  year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const queries={
  '/api/dashboard':'?date='+today,
  '/api/my-timetable/report':'?from='+today+'&to='+today,
  '/api/affairs/attendance':'?date='+today,
  '/api/timetable':'?date='+today,
  '/api/admin/student-search':'?q=TEST',
  '/api/affairs/students':'?query=TEST',
  '/api/affairs/behavior/students':'?query=TEST',
  '/api/school/period-clock':'',
  '/api/admin/transfer-plans':'?student_id=1'
 };
 return route+(queries[route]||'');
}
async function probe(route,bridge,server){
 const attempts=[];
 for(const role of ['admin','teacher','guardian']){
  const client=browser(role,bridge);
  try{
   const response=await client.fetch(OLD+sample(route).slice('/api/'.length));
   const forwarded=client.calls.filter(c=>{
    const path=new URL(c.url,ORIGIN).pathname;
    return path!==BASE+'api/me'&&path!==BASE+'api/portal/auth/me';
   });
   attempts.push({role,status:response.status,
    forwarded:forwarded.map(c=>new URL(c.url,ORIGIN).pathname.slice(BASE.length))});
  }catch{
   attempts.push({role,status:null,forwarded:[]});
  }
 }
 const forwarded=attempts.flatMap(x=>x.forwarded).filter(Boolean);
 const unmapped=attempts.every(x=>x.status===501&&x.forwarded.length===0);
 let backend='not_verified';
 if(forwarded.length){
  const canonical=forwarded[0].slice('api/'.length);
  if(server.includes("'"+'/api/'+canonical+"'")||
     server.includes('"'+ '/api/'+canonical+'"'))
   backend='literal_path_present_method_unverified';
  else backend='dynamic_or_indirect_backend_review';
 }
 return {status:unmapped?'UNMAPPED_501':forwarded.length?'FORWARDED_BACKEND_UNVERIFIED':
  'INPUT_PERMISSION_OR_DYNAMIC_REVIEW',backend};
}
async function audit({ui=UI,bridgePath=BRIDGE,serverPath=SERVER}={}){
 const bridge=fs.readFileSync(bridgePath,'utf8'),server=fs.readFileSync(serverPath,'utf8');
 const files=jsFiles(ui),sites=files.flatMap(file=>{
  const original=fs.readFileSync(file,'utf8');
  const name=path.basename(file);
  // Critical school modules are transformed on the serving path. Inventory the
  // actual LIVE adaptation rather than flagging deliberately retired originals.
  const served=['app.js','student-affairs.js','portal-ui.js',
   'late-gate.js','period-center.js'].includes(name)?
   LiveUI.cleanLiveUi(name,original):original;
  return callsIn(served,path.relative(ui,file).replace(/\\/g,'/'));
 });
 const routes=new Map();
 for(const site of sites){
  const key=site.method+' '+site.route;
  if(!routes.has(key))routes.set(key,{route:site.route,method:site.method,
   files:[],sources:0,dynamic:site.dynamic,obsolete:site.obsolete});
  const row=routes.get(key);
  row.sources++;
  if(!row.files.includes(site.source_file))row.files.push(site.source_file);
  row.dynamic ||= site.dynamic;
 }
 // Important served dashboard APIs are injected by src/rd-care-readiness-ui,
 // not present in the immutable legacy source modules.
 for(const route of CRITICAL){
  const key='GET '+route;
  if(!routes.has(key))routes.set(key,{route,method:'GET',files:['served-live-ui'],
   sources:0,dynamic:false,obsolete:false});
 }
 const list=[];
 for(const row of routes.values()){
  const item={...row,files:row.files.sort()};
  if(row.obsolete){item.status='OBSOLETE_OR_INACTIVE_UI';item.backend='not_checked'}
  else if(row.method!=='GET'){item.status='WRITE_NOT_EXECUTED';item.backend='not_checked'}
  else if(row.dynamic){item.status='DYNAMIC_ROUTE_REVIEW';item.backend='not_checked'}
  else Object.assign(item,await probe(row.route,bridge,server));
  list.push(item);
 }
 const rank={UNMAPPED_501:0,INPUT_PERMISSION_OR_DYNAMIC_REVIEW:1,
  DYNAMIC_ROUTE_REVIEW:2,WRITE_NOT_EXECUTED:3,
  FORWARDED_BACKEND_UNVERIFIED:4,OBSOLETE_OR_INACTIVE_UI:5};
 list.sort((a,b)=>(rank[a.status]??9)-(rank[b.status]??9)||
  a.route.localeCompare(b.route));
 const summary={};
 for(const row of list)summary[row.status]=(summary[row.status]||0)+1;
 return {report:'RD_CARE_MENU_API_STATIC_AUDIT_V1',read_only:true,
  live_requests_sent:false,sql_writes:false,production_accepted:false,
  warning:'ผลตรวจใช้เบราว์เซอร์จำลองโดยไม่มีการเชื่อมฐานข้อมูลหรือยิง API จริง การส่งต่อสำเร็จไม่รับรองการทำงานหลัง Deploy',
  source_js_files:files.length,request_sites:sites.length,
  total_routes:list.length,summary,critical:CRITICAL.map(route=>{
   const row=list.find(x=>x.route===route&&x.method==='GET');
   return {route,status:row?.status||'NOT_FOUND'};
  }),routes:list};
}
async function adminAudit(user){
 School.admin(user); // deny before reading any source files or running a browser shim
 return audit();
}
module.exports={audit,adminAudit,jsFiles,callsIn,normalize,probe,CRITICAL,OBSOLETE};
