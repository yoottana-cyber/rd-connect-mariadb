'use strict';
// Approved conduct criteria for the original Student Affairs workspace.
// A conduct rule is stored with positive deduction points in MariaDB, while
// the original UI displays and submits the rule as a negative score.
const crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Score=require('./legacy-score-bulk.cjs');
const WARNINGS=Object.freeze({minor:2,moderate:1,serious:0,very_serious:0});
const MAX_POINTS=4294967295; // MariaDB INT UNSIGNED, not a policy cap.
function authorize(user){S.deny(['admin','affairs'],user)}
const automatic=code=>/^(?:TRUANCY|AUTO_TRUANCY|SYSTEM_TRUANCY)$/i.test(String(code||''));
function project(rule){
 return {...rule,id:Number(rule.id),name:rule.title,points:-Number(rule.points),
  warnings_free:Number(rule.warnings_free),
  active:Number(rule.active),automatic:Number(automatic(rule.code))};
}
async function catalog(db,user){
 authorize(user);
 const conduct=await D.rows(db,
  'SELECT id,code,title,category,points,warnings_free,active FROM conduct_rules ORDER BY category,id');
 let merit=[];
 const meritAvailable=await Score.extensionReady(db);
 if(meritAvailable){
  merit=await D.rows(db,
   'SELECT id,code,title,points,active FROM merit_rules ORDER BY id');
 }
 return {merit_available:meritAvailable,items:[...conduct.map(project),
  ...merit.map(item=>({...item,id:-Number(item.id),name:item.title,
   category:'good',points:Number(item.points),active:Number(item.active),automatic:0}))]};
}
function fields(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).some(key=>!['id','name','category','points','active'].includes(key)))
  throw C.err(400,'invalid_conduct_rule');
 const name=C.saneString(body.name,120);
 if(!Object.hasOwn(WARNINGS,body.category))throw C.err(400,'invalid_rule_category');
 const points=Number(body.points);
 if(!Number.isSafeInteger(points)||points>=0||-points>MAX_POINTS)
  throw C.err(400,'invalid_conduct_points');
 if(typeof body.active!=='boolean')throw C.err(400,'invalid_rule_active');
 return {name,category:body.category,points:-points,
  warnings_free:WARNINGS[body.category],active:Number(body.active),
  id:body.id==null?null:C.id(body.id)};
}
async function save(pool,user,body){
 authorize(user);
 const next=fields(body);
 return D.tx(pool,async db=>{
  if(next.id){
   const old=await D.one(db,
    'SELECT id,code,title,category,points,warnings_free,active FROM conduct_rules WHERE id=? FOR UPDATE',
    [next.id]);
   if(!old)throw C.err(404,'conduct_rule_not_found');
   if(automatic(old.code))throw C.err(403,'automatic_rule_locked');
   if(old.category!==next.category||Number(old.points)!==next.points||
       Number(old.warnings_free)!==next.warnings_free){
    const history=await D.one(db,
     'SELECT COUNT(*) AS total FROM behavior_incidents WHERE rule_id=?',[next.id]);
    // A previously used rule must keep its warning/category/deduction policy.
    // Administrators can create a new rule and suspend this one instead.
    if(Number(history?.total)>0)throw C.err(409,'conduct_rule_in_use');
   }
   await db.execute(`UPDATE conduct_rules SET title=?,category=?,points=?,
    warnings_free=?,active=? WHERE id=?`,
    [next.name,next.category,next.points,next.warnings_free,next.active,next.id]);
   await D.log(db,user.id,'conduct_rule_updated','conduct_rules',next.id);
   return {ok:true,id:Number(next.id),active:next.active,updated:true};
  }
  const code='RD-BH-'+crypto.randomBytes(8).toString('hex').toUpperCase();
  const [insert]=await db.execute(`INSERT INTO conduct_rules
   (code,title,category,points,warnings_free,active) VALUES(?,?,?,?,?,?)`,
   [code,next.name,next.category,next.points,next.warnings_free,next.active]);
  await D.log(db,user.id,'conduct_rule_created','conduct_rules',insert.insertId);
  return {ok:true,id:Number(insert.insertId),active:next.active,created:true};
 });
}
async function suspend(pool,user,body){
 authorize(user);
 if(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).length!==1||!Object.hasOwn(body,'id'))
  throw C.err(400,'invalid_conduct_rule');
 const id=C.id(body.id);
 return D.tx(pool,async db=>{
  const existing=await D.one(db,
   'SELECT id,code,active FROM conduct_rules WHERE id=? FOR UPDATE',[id]);
  if(!existing)throw C.err(404,'conduct_rule_not_found');
  if(automatic(existing.code))throw C.err(403,'automatic_rule_locked');
  if(Number(existing.active)===1){
   await db.execute('UPDATE conduct_rules SET active=0 WHERE id=?',[id]);
   await D.log(db,user.id,'conduct_rule_suspended','conduct_rules',id);
  }
  return {ok:true,id:Number(id),active:0,history_retained:true};
 });
}
module.exports={WARNINGS,MAX_POINTS,fields,project,catalog,save,suspend};
