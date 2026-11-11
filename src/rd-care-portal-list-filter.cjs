'use strict';
// Live adapter for the immutable portal-table.js: consistent full-list reads.
const MARK='RD_CARE_PORTAL_FILTER_PAGING_V1';
const CHANGES=[
  [
    "export function portalListUrl(kind,{role='',page=1,limit=25,query=''}={}){\n if(!['accounts','links'].includes(kind))throw Error('Invalid portal list kind');\n const params=new URLSearchParams();\n if(kind==='accounts'&&role)params.set('role',role);\n params.set('page',String(page));params.set('limit',String(limit));\n if(query)params.set('q',String(query).trim());\n return '/api/admin/portal/'+kind+'?'+params.toString();\n}\n",
    "export function portalListUrl(kind,{role='',page=1,limit=25,query='',status='all'}={}){\n if(!['accounts','links'].includes(kind))throw Error('Invalid portal list kind');\n if(!['all','active','suspended'].includes(status))throw Error('invalid_portal_status_filter');\n const params=new URLSearchParams();\n if(kind==='accounts'&&role)params.set('role',role);\n params.set('page',String(page));params.set('limit',String(limit));\n if(status!=='all')params.set('status',status);\n if(query)params.set('q',String(query).trim());\n return '/api/admin/portal/'+kind+'?'+params.toString();\n}\n"
  ],
  [
    "export async function fetchPortalRows(api,kind,{role='',page=1,pageSize='25',query='',\n onProgress=()=>{},isCurrent=()=>true}={}){\n const normalized=normalizePageSize(pageSize);\n if(normalized!=='all'){\n  const result=await api(portalListUrl(kind,{role,page,limit:Number(normalized),query}));\n  return {items:result.items||[],total:Number(result.total)||0,page:Number(result.page)||page,\n   has_more:!!result.has_more,complete:true};\n }\n let next=1,items=[],total=0;\n while(isCurrent()){\n  const r=await api(portalListUrl(kind,{role,page:next,limit:250,query}));\n  if(!isCurrent())return null;\n  items.push(...(r.items||[]));total=Number(r.total)||0;\n  onProgress(items.length,total);\n  if(!r.has_more||!r.items?.length)return{items,total,page:1,has_more:false,complete:true};\n  next++;\n }\n return null;\n}\n",
    "export async function fetchPortalRows(api,kind,{role='',page=1,pageSize='25',query='',\n status='all',onProgress=()=>{},isCurrent=()=>true}={}){\n const normalized=normalizePageSize(pageSize);\n if(normalized!=='all'){\n  const result=await api(portalListUrl(kind,{role,page,limit:Number(normalized),query,status}));\n  if(!Array.isArray(result?.items))throw Error('portal_list_incomplete_reload');\n  return {items:result.items,total:Number(result.total)||0,page:Number(result.page)||page,\n   has_more:!!result.has_more,complete:true};\n }\n // Each request is capped to 250 by the server. Detect an edited dataset,\n // duplicate rows, dropped records and premature termination; never report\n // success with a partially read school-wide account list.\n let next=1,items=[],total=null;\n const seen=new Set();\n while(isCurrent()&&next<=1000){\n  const r=await api(portalListUrl(kind,{role,page:next,limit:250,query,status}));\n  if(!isCurrent())return null;\n  if(!Array.isArray(r?.items)||typeof r.has_more!=='boolean'||\n     !Number.isSafeInteger(Number(r.total))||Number(r.total)<0||\n     r.items.length>250||r.page!=null&&Number(r.page)!==next)\n   throw Error('portal_list_incomplete_reload');\n  const currentTotal=Number(r.total);\n  if(total===null)total=currentTotal;\n  else if(total!==currentTotal)throw Error('portal_list_changed_reload');\n  for(const item of r.items){\n   const key=kind==='accounts'?String(item?.id??''):\n    String(item?.guardian_account_id??'')+':'+String(item?.student_id??'');\n   if(!key||key===':'||seen.has(key))throw Error('portal_list_changed_reload');\n   seen.add(key);\n  }\n  items.push(...r.items);\n  if(items.length>total)throw Error('portal_list_changed_reload');\n  onProgress(items.length,total);\n  if(!r.has_more){\n   if(items.length!==total)throw Error('portal_list_incomplete_reload');\n   return {items,total,page:1,has_more:false,complete:true};\n  }\n  if(!r.items.length||items.length===total)throw Error('portal_list_incomplete_reload');\n  next++;\n }\n if(!isCurrent())return null;\n throw Error('portal_list_too_large_refine_search');\n}\n"
  ]
];
function patch(input){
 const source=String(input);
 if(source.includes(MARK))return source;
 if(CHANGES.some(([from])=>source.split(from).length!==2)){
  console.warn('RD_CARE_PORTAL_TABLE_LAYOUT_VARIANT');
  return source;
 }
 let result=source;
 for(const [from,to] of CHANGES)result=result.replace(from,to);
 return result+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
