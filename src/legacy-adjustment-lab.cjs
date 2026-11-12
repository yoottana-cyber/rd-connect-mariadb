'use strict';
// LAB-only adjustment preview/commit: no Push, no phantom score reduction.
// Approved adjustment points compensate outstanding conduct debt, never
// overwrite the original conduct/merit ledger.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs'),Score=require('./legacy-score-bulk.cjs');
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sortIds=ids=>ids.sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0);
function idsFrom(body,commit=false){
 S.staff(body?.actor); // Internal-only role marker, always set server-side.
 const keys=commit?['student_ids','adjustment_rule_id','reason','request_id']:
  ['student_ids','adjustment_rule_id'];
 if(!body||typeof body!=='object'||Array.isArray(body)||
    Object.keys(body).some(k=>k!=='actor'&&!keys.includes(k)))throw C.err(400,'invalid_adjustment_request');
 if(!Array.isArray(body.student_ids)||body.student_ids.length<1||body.student_ids.length>200)
  throw C.err(400,'invalid_adjustment_students');
 const ids=sortIds(body.student_ids.map(C.id));
 if(new Set(ids).size!==ids.length)throw C.err(409,'duplicate_adjustment_student');
 const ruleId=C.id(body.adjustment_rule_id);
 const reason=commit?Score.noteReason(body.reason):'';
 const requestId=commit?body.request_id:null;
 if(commit&&(typeof requestId!=='string'||!uuidPattern.test(requestId)))
  throw C.err(400,'invalid_adjustment_request_id');
 return {ids,ruleId,reason,requestId:commit?requestId.toLowerCase():null};
}
async function ready(db){
 if(!await Score.extensionReady(db))return false;
 const found=await D.rows(db,"SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('adjustment_rules','adjustment_awards') AND ENGINE='InnoDB'");
 const names=new Set(found.map(x=>x.TABLE_NAME));
 return names.has('adjustment_rules')&&names.has('adjustment_awards');
}
async function rules(db,u){
 S.staff(u);
 if(!await ready(db))return {items:[],available:false};
 const items=await D.rows(db,'SELECT id,code,title AS name,points,active FROM adjustment_rules WHERE active=1 ORDER BY id');
 return {items:items.map(x=>({...x,points:Number(x.points)})),available:true};
}
// Administrative list includes suspended criteria for reactivation.
// Classroom adjustment pickers continue using rules(): active entries only.
async function listAll(db,u){
 S.deny(['admin','affairs'],u);
 if(!await ready(db)){
  // Read-only diagnostic for required optional score and adjustment tables.
  const required=['merit_rules','score_bulk_requests','merit_awards',
   'adjustment_rules','adjustment_awards'];
  const found=await D.rows(db,
   "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('merit_rules','score_bulk_requests','merit_awards','adjustment_rules','adjustment_awards') AND ENGINE='InnoDB'");
  const names=new Set(found.map(x=>x.TABLE_NAME));
  return {items:[],available:false,missing_tables:required.filter(x=>!names.has(x)),
   reason:'adjustment_schema_not_installed'};
 }
 const items=await D.rows(db,
  'SELECT id,code,title AS name,points,active FROM adjustment_rules ORDER BY id');
 return {items:items.map(x=>({...x,points:Number(x.points),active:Number(x.active)})),available:true};
}
async function rule(db,id){
 const found=await D.one(db,'SELECT id,code,title AS name,points,active FROM adjustment_rules WHERE id=? AND active=1',[id]);
 if(!found)throw C.err(404,'adjustment_rule_not_found');
 if(!Number.isSafeInteger(Number(found.points))||Number(found.points)<=0)
  throw C.err(409,'invalid_adjustment_rule');
 return {...found,points:Number(found.points)};
}
async function studentBalance(db,u,sid,lock){
 const pupil=await D.one(db,'SELECT id,full_name FROM students WHERE id=? AND active=1'+(lock?' FOR UPDATE':''),[sid]);
 if(!pupil)throw C.err(404,'student_not_found');
 if(!await S.scoreStudentAllowed(db,u,sid))throw C.err(403,'student_not_authorized');
 const amounts=await D.rows(db,"SELECT score_type,COALESCE(SUM(points),0) AS total FROM score_entries WHERE student_id=? AND is_void=0 AND score_type IN ('conduct','adjustment') GROUP BY score_type",[sid]);
 const totals=Object.fromEntries(amounts.map(x=>[x.score_type,Number(x.total)||0]));
 return {student_id:Number(sid),full_name:pupil.full_name,
  remaining:Math.max(0,(totals.conduct||0)-(totals.adjustment||0))};
}
async function preview(db,u,body){
 S.staff(u);
 const b=idsFrom({...body,actor:u},false);
 if(!await ready(db))throw C.err(409,'adjustment_schema_not_installed');
 const selected=await rule(db,b.ruleId);
 const items=[];
 for(const sid of b.ids){
  const row=await studentBalance(db,u,sid,false);
  items.push({...row,eligible:row.remaining>=selected.points});
 }
 return {rule:selected,items,all_eligible:items.every(x=>x.eligible),
  lab_only:true,read_only:true};
}
async function submit(pool,u,body){
 S.staff(u);
 const b=idsFrom({...body,actor:u},true);
 return D.tx(pool,async db=>{
  if(!await ready(db))throw C.err(409,'adjustment_schema_not_installed');
  const fingerprint=C.sha(JSON.stringify({
   type:'adjustment',ids:b.ids,rule:b.ruleId,reason:b.reason
  }));
  await db.execute('INSERT INTO score_bulk_requests(actor_id,request_id,payload_sha256) VALUES(?,?,?) ON DUPLICATE KEY UPDATE id=id',
   [u.id,b.requestId,fingerprint]);
  const prior=await D.one(db,'SELECT payload_sha256,result_json FROM score_bulk_requests WHERE actor_id=? AND request_id=? FOR UPDATE',
   [u.id,b.requestId]);
  if(!prior||prior.payload_sha256!==fingerprint)throw C.err(409,'score_request_id_conflict');
  if(prior.result_json)return {...JSON.parse(prior.result_json),replayed:true};
  const selected=await rule(db,b.ruleId);
  const reason=b.reason?selected.name+' • '+b.reason:selected.name;
  if(reason.length>255)throw C.err(400,'invalid_score_reason');
  const now=C.bkkNow().day;
  let credited=0;
  for(const sid of b.ids){
   // Serialize against all writes that lock the student first. All selected
   // students are sorted for deterministic lock order.
   const row=await studentBalance(db,u,sid,true);
   if(row.remaining<selected.points)throw C.err(409,'adjustment_exceeds_remaining_conduct');
   const [entry]=await db.execute("INSERT INTO score_entries(student_id,actor_id,score_type,points,reason) VALUES(?,?,'adjustment',?,?)",
    [sid,u.id,selected.points,reason]);
   await db.execute('INSERT INTO adjustment_awards(score_entry_id,adjustment_rule_id,school_date) VALUES(?,?,?)',
    [entry.insertId,b.ruleId,now]);
   await D.log(db,u.id,'lab_adjustment_awarded','score_entries',entry.insertId);
   credited+=selected.points;
  }
  const result={ok:true,count:b.ids.length,adjusted_total:credited,
   lab_only:true,push:{ready:false,reason:'lab_push_disabled',events:0}};
  await db.execute('UPDATE score_bulk_requests SET result_json=? WHERE actor_id=? AND request_id=?',
   [JSON.stringify(result),u.id,b.requestId]);
  await D.log(db,u.id,'lab_adjustment_bulk_committed','score_bulk_requests',b.requestId);
  return result;
 });
}
async function createRule(pool,u,input){
 S.deny(['admin','affairs'],u);
 const code=C.saneString(input?.code,40),title=C.saneString(input?.title,180),points=Number(input?.points);
 if(!Number.isSafeInteger(points)||points<1||points>100000)
  throw C.err(400,'invalid_adjustment_points');
 return D.tx(pool,async db=>{
  if(!await ready(db))throw C.err(409,'adjustment_schema_not_installed');
  const [saved]=await db.execute('INSERT INTO adjustment_rules(code,title,points) VALUES(?,?,?)',
   [code,title,points]);
  await D.log(db,u.id,'lab_adjustment_rule_created','adjustment_rules',saved.insertId);
  return {ok:true,id:saved.insertId};
 });
}
// Original Student Affairs criteria form uses {id?,name,points,active}.
// Keep the existing code/title policy API separate and preserve awarded history.
async function saveOriginalRule(pool,u,input){
 S.deny(['admin','affairs'],u);
 if(!input||typeof input!=='object'||Array.isArray(input)||
    Object.keys(input).some(k=>!['id','name','points','active'].includes(k))||
    !Object.hasOwn(input,'name')||!Object.hasOwn(input,'points')||
    typeof input.active!=='boolean')
  throw C.err(400,'invalid_adjustment_rule_form');
 const name=C.saneString(input.name,120),points=input.points;
 if(!Number.isSafeInteger(points)||points<1||points>50)
  throw C.err(400,'invalid_adjustment_points');
 const updating=Object.hasOwn(input,'id');
 const id=updating?C.id(input.id):null;
 return D.tx(pool,async db=>{
  if(!await ready(db))throw C.err(409,'adjustment_schema_not_installed');
  if(!updating){
   // No rule code is entered on the original form. Generate a unique
   // non-personal code in the existing 40-character field.
   const code='ADJ-'+require('node:crypto').randomUUID();
   const [saved]=await db.execute(
    'INSERT INTO adjustment_rules(code,title,points,active) VALUES(?,?,?,?)',
    [code,name,points,input.active?1:0]);
   await D.log(db,u.id,'lab_adjustment_rule_created','adjustment_rules',saved.insertId);
   return {ok:true,id:saved.insertId,created:true};
  }
  const prior=await D.one(db,
   'SELECT id,title,points,active FROM adjustment_rules WHERE id=? FOR UPDATE',[id]);
  if(!prior)throw C.err(404,'adjustment_rule_not_found');
  const detailsChanged=prior.title!==name||Number(prior.points)!==points;
  const activeChanged=Number(prior.active)!==Number(input.active);
  if(detailsChanged){
   // Rules with awarded scores are immutable. A new rule must be created
   // rather than silently redefining the meaning of historical awards.
   const count=await D.one(db,
    'SELECT COUNT(*) AS n FROM adjustment_awards WHERE adjustment_rule_id=?',[id]);
   if(Number(count?.n)>0)throw C.err(409,'adjustment_rule_has_history');
  }
  if(detailsChanged||activeChanged){
   await db.execute(
    'UPDATE adjustment_rules SET title=?,points=?,active=? WHERE id=?',
    [name,points,input.active?1:0,id]);
   await D.log(db,u.id,'lab_adjustment_rule_updated','adjustment_rules',id);
  }
  return {ok:true,id:Number(id),updated:detailsChanged||activeChanged};
 });
}
module.exports={idsFrom,ready,rules,listAll,preview,submit,createRule,saveOriginalRule};
