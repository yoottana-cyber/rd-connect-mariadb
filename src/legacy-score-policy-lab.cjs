'use strict';
// LAB school-approved scoring policy catalog, create and reversible activation.
// Never updates historical score entries or silently modifies point values.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Score=require('./legacy-score-bulk.cjs'),Adjust=require('./legacy-adjustment-lab.cjs');
const TABLES={merit:'merit_rules',adjustment:'adjustment_rules'};
function authorize(u){S.deny(['admin','affairs'],u)}
async function catalog(db,u){
 authorize(u);
 const [scoreReady,adjustReady,conduct]=await Promise.all([
  Score.extensionReady(db),Adjust.ready(db),
  D.rows(db,'SELECT id,code,title,category,points,warnings_free,active FROM conduct_rules ORDER BY category,id')
 ]);
 const [merit,adjustment]=await Promise.all([
  scoreReady?D.rows(db,'SELECT id,code,title,points,active FROM merit_rules ORDER BY id'):[],
  adjustReady?D.rows(db,'SELECT id,code,title,points,active FROM adjustment_rules ORDER BY id'):[]
 ]);
 return {ok:true,lab_only:true,read_only:true,
  merit_available:scoreReady,adjustment_available:adjustReady,
  conduct:conduct.map(x=>({...x,points:Number(x.points),warnings_free:Number(x.warnings_free)})),
  merit:merit.map(x=>({...x,points:Number(x.points)})),
  adjustment:adjustment.map(x=>({...x,points:Number(x.points)}))};
}
async function setActive(pool,u,kind,ruleId,input){
 authorize(u);
 if(!Object.hasOwn(TABLES,kind))throw C.err(400,'invalid_policy_kind');
 if(!input||typeof input!=='object'||Array.isArray(input)||
  Object.keys(input).some(k=>k!=='active')||typeof input.active!=='boolean')
  throw C.err(400,'invalid_policy_state');
 const id=C.id(ruleId),active=input.active?1:0,table=TABLES[kind];
 return D.tx(pool,async db=>{
  if(kind==='merit'&&!await Score.extensionReady(db))
   throw C.err(409,'score_schema_not_installed');
  if(kind==='adjustment'&&!await Adjust.ready(db))
   throw C.err(409,'adjustment_schema_not_installed');
  const prev=await D.one(db,'SELECT id,active FROM '+table+' WHERE id=? FOR UPDATE',[id]);
  if(!prev)throw C.err(404,'policy_rule_not_found');
  if(Number(prev.active)!==active){
   await db.execute('UPDATE '+table+' SET active=? WHERE id=?',[active,id]);
   await D.log(db,u.id,'lab_'+kind+'_rule_'+(active?'activated':'suspended'),table,id);
  }
  return {ok:true,id:Number(id),active,changed:Number(prev.active)!==active};
 });
}
module.exports={catalog,setActive};
