'use strict';
// Read-only inventory: never connects to MariaDB, invokes API, or changes files.
const fs=require('node:fs'),path=require('node:path');
const ROOT=path.resolve(__dirname,'..');
const UI=path.join(ROOT,'legacy-original-web');
const SERVER=path.join(ROOT,'src/server.cjs');
const API_REFERENCE=/\/api\/(?:[A-Za-z0-9_.\-]|\/|\$\{[^}\r\n]{1,120}\})+/g;
function jsFiles(dir){
 const items=[];
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){
  if(e.name==='vendor')continue;
  const full=path.join(dir,e.name);
  if(e.isDirectory())items.push(...jsFiles(full));
  else if(e.isFile()&&e.name.endsWith('.js'))items.push(full);
 }
 return items.sort();
}
function normalizeRoute(raw){
 return raw.replace(/\$\{[^}]+\}/g,':param').replace(/\/+$/,'');
}
function inventory(){
 if(!fs.existsSync(UI)||!fs.existsSync(SERVER))throw Error('original_ui_source_not_imported');
 const files=jsFiles(UI),occurrences=new Map();
 for(const file of files){
  const body=fs.readFileSync(file,'utf8');
  for(const found of body.matchAll(API_REFERENCE)){
   const route=normalizeRoute(found[0]);
   if(!route.startsWith('/api/'))continue;
   if(!occurrences.has(route))occurrences.set(route,new Set());
   occurrences.get(route).add(path.relative(UI,file).replace(/\\/g,'/'));
  }
 }
 const server=fs.readFileSync(SERVER,'utf8');
 const exact=new Set([...server.matchAll(/uri\.pathname\s*===\s*['"]([^'"]+)['"]/g)].map(m=>m[1]));
 const rows=[...occurrences].map(([route,files])=>({
  route,source_files:[...files].sort(),
  path_status:exact.has(route)?'path_present_contract_unverified':'requires_mapping_or_dynamic_review'
 })).sort((a,b)=>a.route.localeCompare(b.route));
 const totals={
  source_js_files:files.length,referenced_routes:rows.length,
  path_present_contract_unverified:rows.filter(r=>r.path_status==='path_present_contract_unverified').length,
  requires_mapping_or_dynamic_review:rows.filter(r=>r.path_status==='requires_mapping_or_dynamic_review').length,
  dynamic_server_routes_need_manual_review:(server.match(/uri\.pathname\.match\(/g)||[]).length
 };
 return {report:'RD_ORIGINAL_UI_API_CONTRACT_INVENTORY',read_only:true,production_ready:false,
  warning:'A matching URL is NOT proof of compatible authentication, permissions, request/response schemas or behavior.',
  totals, routes:rows};
}
if(require.main===module){try{process.stdout.write(JSON.stringify(inventory(),null,2)+'\n')}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={inventory,normalizeRoute,jsFiles};
