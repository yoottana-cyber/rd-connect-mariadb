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
 '/api/late',
 // Old single-student adjustment has been removed from the served Cases UI;
 // the criteria Excel controls were removed until their backend is available.
 '/api/affairs/behavior/adjust',
 '/api/affairs/behavior/rules/import/preview',
 '/api/affairs/behavior/rules/import/commit'
]);
const CRITICAL=Object.freeze([
 '/api/auth/me','/api/dashboard','/api/my-timetable',
 '/api/my-timetable/report','/api/admin/users','/api/affairs/attendance',
 '/api/portal/children','/api/admin/rd-care/readiness',
 '/api/admin/rd-care/advisor-gaps','/api/admin/rd-care/integrity-details',
 '/api/admin/rd-care/menu-api-audit'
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
function browser(role,source,{confirm=false}={}){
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
 const win={fetch:raw,confirm:()=>confirm};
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
  '/api/admin/transfer-plans':'?student_id=1',
   '/api/admin/rd-care/integrity-details':'?kind=late'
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
// POST calls are executed only against an in-memory Response stub; even the
// "upstream" fetch is the locally captured mock, never network or MariaDB.
// No production credentials, student identities or real event bodies are used.
function syntheticWriteRoute(route){
 const examples={
  '/api/behavior/records':'/api/behavior/records/1/delete',
  '/api/late/qr/auto-':'/api/late/qr/auto-1/delete',
  '/api/alerts/:param/review':'/api/alerts/1/review'
 };
 return examples[route]||route.replaceAll(':param','1');
}
function syntheticWriteBody(route,variant='daily'){
 if(route==='/api/attendance')return {
  kind:variant==='period'?'period':'daily',
  date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',
   year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),
  classroom_id:1,
  ...(variant==='period'?{timetable_id:1}:{}),
  entries:[{student_id:1,status:'present'}]};
 if(route==='/api/portal/late/qr')return {token:'gate',reason:''};
 if(route==='/api/auth/login')return {username:'MOCK_ONLY',password:'MOCK_ONLY'};
 if(route==='/api/portal/auth/login')return {
  username:'MOCK_ONLY',password:'MOCK_ONLY',role:'student'};
 if(route.includes('subscribe'))return {subscription:{
  endpoint:'https://push.invalid/mock',keys:{p256dh:'MOCK',auth:'MOCK'}}};
 if(route==='/api/affairs/behavior/adjust/bulk'||route==='/api/affairs/behavior/record/bulk')
  return {student_ids:[1],request_id:'00000000-0000-4000-8000-000000000001',
   adjustment_rule_id:1,rule_id:1,reason:'MOCK_ONLY'};
 if(route==='/api/affairs/behavior/adjust/preview')
  return {student_ids:[1],adjustment_rule_id:1,reason:'MOCK_ONLY'};
 if(route==='/api/alerts/:param/review')return {state:'confirmed'};
 return {};
}
async function probeWrite(row,bridge,server,{variant='daily'}={}){
 const example=syntheticWriteRoute(row.route),relative=example.slice('/api/'.length);
 const records=[],paths=new Set();
 for(const role of ['admin','teacher','affairs','student','guardian']){
  const client=browser(role,bridge,{confirm:true});
  try{
   const response=await client.fetch(OLD+relative,{
    method:row.method,headers:{'Content-Type':'application/json'},
    body:JSON.stringify(syntheticWriteBody(row.route,variant))});
   const forwarded=client.calls.filter(c=>c.method===row.method&&
    c.url.startsWith(NEW)).map(c=>new URL(c.url,ORIGIN).pathname);
   for(const target of forwarded)paths.add(target);
   records.push({role,status:response.status,forwarded:forwarded.length>0});
  }catch{
   // An incomplete mock (e.g. a browser-only dependency) is not a backend bug.
   records.push({role,status:null,forwarded:false});
  }
 }
 const targets=[...paths].sort();
 // This only indicates that the source text mentions the target. It does not
 // prove a matching HTTP method, eligibility gate, body schema or DB success.
 const matching=targets.filter(p=>{const apiPath=p.slice(BASE.length-1);return server.includes("'"+apiPath+"'")||server.includes('"'+apiPath+'"');});
 const status=targets.length?'FORWARDED_METHOD_UNVERIFIED':
  records.every(r=>r.status===501)?'POTENTIAL_501':
  records.some(r=>r.status===501)?'MIXED_GUARDS_OR_501':
  records.every(r=>r.status===405)?'METHOD_BLOCKED':
  records.every(r=>r.status===null)?'SIMULATION_UNAVAILABLE':
  'INPUT_PERMISSION_OR_CONFIRMATION_GUARD';
 return {status,targets:targets.map(p=>p.slice(BASE.length)), // normalized next
  source_path_mentioned:matching.length>0,
  status_codes:[...new Set(records.map(r=>r.status).filter(x=>x!==null))].sort(),
  role_observations:records.map(r=>({role:r.role,status:r.status,
   forwarded:r.forwarded}))};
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
  else if(row.method!=='GET'){item.status='WRITE_NOT_EXECUTED';item.backend='not_checked';
   item.write_contract=await probeWrite(row,bridge,server);
   if(row.route==='/api/attendance'){
    const period=await probeWrite(row,bridge,server,{variant:'period'});
    item.write_contract.scenarios=[
     {kind:'daily',status:item.write_contract.status,targets:item.write_contract.targets},
     {kind:'period',status:period.status,targets:period.targets}
    ];
   }
  }
  else if(row.dynamic){item.status='DYNAMIC_ROUTE_REVIEW';item.backend='not_checked'}
  else Object.assign(item,await probe(row.route,bridge,server));
  list.push(item);
 }
 const rank={UNMAPPED_501:0,INPUT_PERMISSION_OR_DYNAMIC_REVIEW:1,
  DYNAMIC_ROUTE_REVIEW:2,WRITE_NOT_EXECUTED:3,
  FORWARDED_BACKEND_UNVERIFIED:4,OBSOLETE_OR_INACTIVE_UI:5};
 list.sort((a,b)=>(rank[a.status]??9)-(rank[b.status]??9)||
  a.route.localeCompare(b.route));
 const summary={},write_contract_summary={};
 for(const row of list){
  summary[row.status]=(summary[row.status]||0)+1;
  if(row.method!=='GET'){
   const status=row.obsolete?'RETIRED_UI':row.write_contract?.status||'SIMULATION_UNAVAILABLE';
   write_contract_summary[status]=(write_contract_summary[status]||0)+1;
  }
 }
 return {report:'RD_CARE_MENU_API_STATIC_AUDIT_V1',read_only:true,
  live_requests_sent:false,sql_writes:false,production_accepted:false,
  warning:'ผลตรวจใช้เบราว์เซอร์จำลองโดยไม่มีการเชื่อมฐานข้อมูลหรือยิง API จริง การส่งต่อสำเร็จไม่รับรองการทำงานหลัง Deploy',
  source_js_files:files.length,request_sites:sites.length,
  total_routes:list.length,summary,write_contract_summary,
  discovered_write_routes:list.filter(x=>x.method!=='GET').length,
  simulated_only:true,critical:CRITICAL.map(route=>{
   const row=list.find(x=>x.route===route&&x.method==='GET');
   return {route,status:row?.status||'NOT_FOUND'};
  }),routes:list};
}
async function adminAudit(user){
 School.admin(user); // deny before reading any source files or running a browser shim
 return audit();
}
module.exports={audit,adminAudit,jsFiles,callsIn,normalize,probe,probeWrite,syntheticWriteBody,syntheticWriteRoute,CRITICAL,OBSOLETE};
