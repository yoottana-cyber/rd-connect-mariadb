'use strict';
// Server-authoritative import of SCHOOL criteria only. Never writes student scores.
// The original Excel reader sends at most 15 validated rows per request.
const C=require('./core.cjs');
const D=require('./database.cjs');
const S=require('./service.cjs');
const Score=require('./legacy-score-bulk.cjs');
const Adjust=require('./legacy-adjustment-lab.cjs');
const Conduct=require('./legacy-conduct-policy-live.cjs');

const LIMIT=15;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MODES=Object.freeze({
 behavior:{table:'conduct_rules',type:'conduct'},
 good:{table:'merit_rules',type:'merit'},
 adjustment:{table:'adjustment_rules',type:'adjustment'}
});
const BAD=(code,status=400)=>C.err(status,code);
const authorized=u=>S.deny(['admin','affairs'],u);
const keyOf=r=>r.category+'|'+r.name.toLocaleLowerCase('th');
function normalizeRow(input,mode){
 if(!input||typeof input!=='object'||Array.isArray(input)||
  Object.keys(input).some(k=>!['row_no','rule_id','category','name','points','active','error'].includes(k)))
  throw BAD('invalid_criteria_row');
 const row_no=Number(input.row_no);
 if(!Number.isSafeInteger(row_no)||row_no<2||row_no>501)throw BAD('invalid_criteria_row');
 const category=input.category;
 if(typeof category!=='string'||
   (mode==='behavior'?!Object.hasOwn(Conduct.WARNINGS,category):
     category!==(mode==='good'?'good':'adjustment')))
  throw BAD('invalid_criteria_category');
 const name=C.saneString(input.name,120);
 if(name.length<2)throw BAD('invalid_criteria_name');
 if(typeof input.points!=='number'||!Number.isSafeInteger(input.points)||
    (mode==='behavior'?(input.points>=0||-input.points>Conduct.MAX_POINTS):
      (input.points<1||input.points>(mode==='adjustment'?50:100000))))
  throw BAD('invalid_criteria_points');
 if(input.active!==0&&input.active!==1)throw BAD('invalid_criteria_active');
 let rule_id=null;
 if(input.rule_id!==null&&input.rule_id!==undefined&&input.rule_id!==''){
  const value=Number(input.rule_id);
  if(!Number.isSafeInteger(value)||value===0||Math.abs(value)>Number.MAX_SAFE_INTEGER)
   throw BAD('invalid_criteria_id');
  // The legacy merit catalog uses negative IDs in the Excel "Existing rules".
  if(mode==='good'&&value<0)rule_id=C.id(-value);
  else if(value>0)rule_id=C.id(value);
  else throw BAD('invalid_criteria_id');
 }
 return {row_no,rule_id,category,name,points:input.points,active:input.active};
}
function normalize(body,commit){
 if(!body||typeof body!=='object'||Array.isArray(body)||
   Object.keys(body).some(k=>!['mode','rows','import_id'].includes(k))||
   !Object.hasOwn(MODES,body.mode)||!Array.isArray(body.rows)||
   body.rows.length<1||body.rows.length>LIMIT)
  throw BAD('invalid_criteria_import');
 if(commit&&(typeof body.import_id!=='string'||!UUID.test(body.import_id)))
  throw BAD('invalid_criteria_import_id');
 const rows=body.rows.map(x=>normalizeRow(x,body.mode)),seenNames=new Set(),seenIds=new Set(),seenRow=new Set();
 for(const row of rows){
  const name=keyOf(row);
  if(seenNames.has(name)||(row.rule_id&&seenIds.has(row.rule_id))||
     seenRow.has(row.row_no))throw BAD('duplicate_criteria_in_batch');
  seenNames.add(name);
  if(row.rule_id)seenIds.add(row.rule_id);
  seenRow.add(row.row_no);
 }
 return {mode:body.mode,rows,import_id:commit?body.import_id.toLowerCase():null};
}
async function ensureInstalled(db,mode){
 if(mode==='good'&&!(await Score.extensionReady(db)))throw BAD('score_schema_not_installed',409);
 if(mode==='adjustment'&&!(await Adjust.ready(db)))throw BAD('adjustment_schema_not_installed',409);
}
function readSQL(mode,condition,lock){
 const table=MODES[mode].table;
 const columns=mode==='behavior'?'id,code,title,category,points,warnings_free,active':
  'id,code,title,points,active';
 const where=condition==='id'?'id=?':mode==='behavior'?'category=? AND title=?':'title=?';
 return 'SELECT '+columns+' FROM '+table+' WHERE '+where+
  (condition==='name'?' ORDER BY id LIMIT 2':'')+(lock?' FOR UPDATE':'');
}
async function byId(db,mode,id,lock){
 return D.one(db,readSQL(mode,'id',lock),[id]);
}
async function byName(db,mode,row,lock){
 const params=mode==='behavior'?[row.category,row.name]:[row.name];
 const candidates=await D.rows(db,readSQL(mode,'name',lock),params);
 if(candidates.length>1)throw BAD('duplicate_existing_criteria_name',409);
 return candidates[0]||null;
}
function same(existing,row,mode){
 return existing.title===row.name&&Number(existing.active)===row.active&&
  Number(existing.points)===(mode==='behavior'?-row.points:row.points)&&
  (mode!=='behavior'||(existing.category===row.category&&
   Number(existing.warnings_free)===Conduct.WARNINGS[row.category]));
}
async function canModify(db,mode,existing,row){
 if(mode==='behavior'){
  if(Conduct.project(existing).automatic)throw BAD('automatic_rule_locked',403);
  if(existing.category!==row.category||Number(existing.points)!==-row.points||
     Number(existing.warnings_free)!==Conduct.WARNINGS[row.category]){
   const history=await D.one(db,'SELECT COUNT(*) AS total FROM behavior_incidents WHERE rule_id=?',[existing.id]);
   if(Number(history?.total)>0)throw BAD('conduct_rule_in_use',409);
  }
 }else if(existing.title!==row.name||Number(existing.points)!==row.points){
  const table=mode==='good'?'merit_awards':'adjustment_awards';
  const key=mode==='good'?'merit_rule_id':'adjustment_rule_id';
  const used=await D.one(db,'SELECT COUNT(*) AS total FROM '+table+' WHERE '+key+'=?',[existing.id]);
  if(Number(used?.total)>0)throw BAD(mode==='good'?'merit_rule_has_history':'adjustment_rule_has_history',409);
 }
}
async function resolve(db,mode,row,lock,code=null){
 const fromCode=code?await D.one(db,
  'SELECT '+(mode==='behavior'?'id,code,title,category,points,warnings_free,active':'id,code,title,points,active')+
  ' FROM '+MODES[mode].table+' WHERE code=?'+(lock?' FOR UPDATE':''),[code]):null;
 if(fromCode){
  if(row.rule_id||!same(fromCode,row,mode))
   throw BAD('criteria_retry_conflict',409);
  return {status:'unchanged',existing:fromCode,createdByThisImport:true};
 }
 const existing=row.rule_id?await byId(db,mode,row.rule_id,lock):await byName(db,mode,row,lock);
 if(row.rule_id&&!existing)throw BAD('criteria_rule_not_found',404);
 if(existing){
  await canModify(db,mode,existing,row);
  return {status:same(existing,row,mode)?'unchanged':'update',existing};
 }
 return {status:'create',existing:null};
}
function codeFor(mode,importId,row){
 return 'RCI-'+mode.slice(0,1).toUpperCase()+'-'+C.sha(importId+'|'+mode+'|'+row.row_no).slice(0,28).toUpperCase();
}
function explain(error){
 const codes={
  automatic_rule_locked:'เกณฑ์อัตโนมัติแก้ไขไม่ได้',
  conduct_rule_in_use:'เกณฑ์ความผิดนี้มีประวัติใช้งานแล้ว จึงเปลี่ยนคะแนนหรือระดับไม่ได้',
  merit_rule_has_history:'เกณฑ์ความดีนี้มีประวัติให้คะแนนแล้ว จึงแก้ชื่อหรือคะแนนไม่ได้',
  adjustment_rule_has_history:'เกณฑ์ปรับพฤติกรรมนี้มีประวัติแล้ว จึงแก้ชื่อหรือคะแนนไม่ได้',
  criteria_rule_not_found:'ไม่พบรหัสเกณฑ์ที่ระบุ',
  duplicate_existing_criteria_name:'พบเกณฑ์เดิมชื่อซ้ำกัน กรุณาตรวจสอบในระบบ',
  criteria_retry_conflict:'ข้อมูลที่ส่งซ้ำไม่ตรงกับรายการนำเข้าที่บันทึกแล้ว'
 };
 return codes[error?.code]||error?.code||'ไม่สามารถตรวจสอบรายการ';
}
async function preview(db,u,input){
 authorized(u);
 const data=normalize(input,false);
 await ensureInstalled(db,data.mode);
 const items=[];
 for(const row of data.rows){
  try{
   const result=await resolve(db,data.mode,row,false);
   items.push({...row,status:result.status==='unchanged'?'update':result.status,
    target_rule_id:result.existing?Number(result.existing.id):null,error:''});
  }catch(error){
   if(!error?.status)throw error;
   items.push({...row,status:'error',target_rule_id:null,error:explain(error)});
  }
 }
 return {ok:true,read_only:true,items,count:items.length};
}
async function commit(pool,u,input){
 authorized(u);
 const data=normalize(input,true);
 return D.tx(pool,async db=>{
  await ensureInstalled(db,data.mode);
  // Serialize criteria imports using an existing schema metadata row.
  // No new tables or change to the schema inventory.
  const gate=await D.one(db,"SELECT setting_key FROM app_settings WHERE setting_key='schema_sha256' FOR UPDATE");
  if(!gate)throw BAD('criteria_schema_not_verified',409);
  const plan=[];
  for(const row of data.rows){
   const code=row.rule_id?null:codeFor(data.mode,data.import_id,row);
   plan.push({row,code,...await resolve(db,data.mode,row,true,code)});
  }
  let created=0,updated=0,unchanged=0;
  for(const step of plan){
   const {row,existing,status,code}=step;
   if(status==='unchanged'){unchanged++;continue}
   if(status==='update'){
    const id=C.id(existing.id);
    if(data.mode==='behavior')
     await db.execute('UPDATE conduct_rules SET title=?,category=?,points=?,warnings_free=?,active=? WHERE id=?',
      [row.name,row.category,-row.points,Conduct.WARNINGS[row.category],row.active,id]);
    else await db.execute('UPDATE '+MODES[data.mode].table+' SET title=?,points=?,active=? WHERE id=?',
      [row.name,row.points,row.active,id]);
    await D.log(db,u.id,'criteria_import_updated',MODES[data.mode].table,id);
    updated++;
   }else{
    let result;
    if(data.mode==='behavior'){
     [result]=await db.execute('INSERT INTO conduct_rules(code,title,category,points,warnings_free,active) VALUES(?,?,?,?,?,?)',
      [code,row.name,row.category,-row.points,Conduct.WARNINGS[row.category],row.active]);
    }else{
     [result]=await db.execute('INSERT INTO '+MODES[data.mode].table+'(code,title,points,active) VALUES(?,?,?,?)',
      [code,row.name,row.points,row.active]);
    }
    await D.log(db,u.id,'criteria_import_created',MODES[data.mode].table,result.insertId);
    created++;
   }
  }
  return {ok:true,count:data.rows.length,created,updated,unchanged};
 });
}
module.exports={normalizeRow,normalize,codeFor,preview,commit,explain};
