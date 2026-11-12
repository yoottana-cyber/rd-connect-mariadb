'use strict';
// Manual schoolwide GOOD / MERIT criteria editor, separate from pupil score entry.
// The original UI uses negative IDs for merit rules. Immutable awarded history.
const crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Score=require('./legacy-score-bulk.cjs');
function fields(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
   Object.keys(body).some(key=>!['id','name','category','points','active'].includes(key))||
   body.category!=='good'||typeof body.active!=='boolean')
  throw C.err(400,'invalid_merit_rule_form');
 const name=C.saneString(body.name,120);
 if(name.length<2)throw C.err(400,'invalid_merit_rule_form');
 const points=body.points;
 if(typeof points!=='number'||!Number.isSafeInteger(points)||points<1||points>100000)
  throw C.err(400,'invalid_merit_points');
 let id=null;
 if(Object.hasOwn(body,'id')){
  if(!Number.isSafeInteger(body.id)||body.id>=0)
   throw C.err(400,'invalid_merit_rule_id');
  id=C.id(-body.id);
 }
 return {name,points,active:body.active?1:0,id};
}
async function save(pool,user,body){
 S.deny(['admin','affairs'],user);
 const next=fields(body);
 return D.tx(pool,async db=>{
  if(!await Score.extensionReady(db))throw C.err(409,'score_schema_not_installed');
  // Serialize manual creates against the XLSX criteria importer (existing setting row).
  const gate=await D.one(db,"SELECT setting_key FROM app_settings WHERE setting_key='schema_sha256' FOR UPDATE");
  if(!gate)throw C.err(409,'criteria_schema_not_verified');
  if(next.id){
   const old=await D.one(db,
    'SELECT id,code,title,points,active FROM merit_rules WHERE id=? FOR UPDATE',
    [next.id]);
   if(!old)throw C.err(404,'merit_rule_not_found');
   const modified=old.title!==next.name||Number(old.points)!==next.points;
   if(modified){
    const history=await D.one(db,
     'SELECT COUNT(*) AS total FROM merit_awards WHERE merit_rule_id=?',[next.id]);
    if(Number(history?.total)>0)throw C.err(409,'merit_rule_has_history');
   }
   if(old.title!==next.name){
    const collision=await D.one(db,
     'SELECT id FROM merit_rules WHERE title=? AND id<>? LIMIT 1 FOR UPDATE',
     [next.name,next.id]);
    if(collision)throw C.err(409,'merit_rule_name_exists');
   }
   const changed=modified||Number(old.active)!==next.active;
   if(changed){
    await db.execute('UPDATE merit_rules SET title=?,points=?,active=? WHERE id=?',
     [next.name,next.points,next.active,next.id]);
    await D.log(db,user.id,'merit_rule_updated','merit_rules',next.id);
   }
   return {ok:true,id:-Number(next.id),updated:changed,history_retained:true};
  }
  const exists=await D.one(db,'SELECT id FROM merit_rules WHERE title=? LIMIT 1 FOR UPDATE',
   [next.name]);
  if(exists)throw C.err(409,'merit_rule_name_exists');
  const code='RD-GD-'+crypto.randomBytes(8).toString('hex').toUpperCase();
  const [result]=await db.execute(
   'INSERT INTO merit_rules(code,title,points,active) VALUES(?,?,?,?)',
   [code,next.name,next.points,next.active]);
  await D.log(db,user.id,'merit_rule_created','merit_rules',result.insertId);
  return {ok:true,id:-Number(result.insertId),created:true,history_retained:true};
 });
}
module.exports={fields,save};
