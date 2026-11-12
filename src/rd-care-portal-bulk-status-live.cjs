'use strict';
// Staff-only, explicitly selected portal status changes. No "all matching"
// operation. Every commit is preview-bound, time-limited and all-or-nothing.
const crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const CAP=50,TTL_MS=5*60*1000,secret=crypto.randomBytes(32);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const requireKeys=(body,allowed)=>{
 if(!object(body)||Object.keys(body).some(key=>!allowed.includes(key)))
  throw C.err(400,'invalid_portal_bulk_request');
};
function selection(body){
 requireKeys(body,['role','action','ids']);
 if(!['student','guardian'].includes(body.role)||!['activate','suspend'].includes(body.action))
  throw C.err(400,'invalid_portal_bulk_request');
 if(!Array.isArray(body.ids)||body.ids.length<1||body.ids.length>CAP)
  throw C.err(400,'portal_bulk_selection_limit');
 const ids=body.ids.map(id=>C.id(id));
 if(new Set(ids).size!==ids.length)throw C.err(400,'portal_bulk_duplicate_accounts');
 ids.sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0);
 return {role:body.role,action:body.action,ids};
}
function validateItems(items){
 if(!Array.isArray(items)||!items.length||items.length>CAP)
  throw C.err(400,'portal_bulk_selection_limit');
 const ids=new Set(),result=[];
 for(const item of items){
  requireKeys(item,['id','username','display_name','role','active']);
  const id=C.id(item.id);
  if(ids.has(id))throw C.err(400,'portal_bulk_duplicate_accounts');
  ids.add(id);
  if(typeof item.username!=='string'||!item.username||
     typeof item.display_name!=='string'||item.display_name.length>180||
     !['student','guardian'].includes(item.role)||
     (item.active!==0&&item.active!==1))
   throw C.err(400,'invalid_portal_bulk_request');
  result.push({id,username:item.username,display_name:item.display_name,
   role:item.role,active:item.active});
 }
 return result.sort((a,b)=>BigInt(a.id)<BigInt(b.id)?-1:BigInt(a.id)>BigInt(b.id)?1:0);
}
function normalize(rows,role,ids){
 if(!Array.isArray(rows)||rows.length!==ids.length)
  throw C.err(409,'portal_bulk_changed_reload');
 const byId=new Map();
 for(const row of rows){
  const id=C.id(row.id),active=Number(row.active);
  if(byId.has(id)||row.role!==role||![0,1].includes(active))
   throw C.err(409,'portal_bulk_changed_reload');
  byId.set(id,{id,username:String(row.username),display_name:String(row.display_name),
   role:row.role,active});
 }
 const result=ids.map(id=>byId.get(id));
 if(result.some(x=>!x))throw C.err(409,'portal_bulk_changed_reload');
 return result;
}
function token(actorId,role,action,expiresAt,items){
 const payload=JSON.stringify([String(actorId),role,action,expiresAt,items]);
 return crypto.createHmac('sha256',secret).update(payload).digest('hex');
}
function confirmation(action,count){
 return (action==='activate'?'เปิดใช้ ':'ระงับ ')+count;
}
async function preview(pool,u,body){
 S.admin(u);
 const {role,action,ids}=selection(body);
 return D.tx(pool,async db=>{
  const rows=await D.rows(db,'SELECT id,username,display_name,role,active FROM accounts WHERE id IN ('+
   ids.map(()=>'?').join(',')+') AND role=? ORDER BY id',[...ids,role]);
  const items=normalize(rows,role,ids);
  const target=action==='activate'?1:0;
  if(items.some(item=>item.active===target))throw C.err(409,'portal_bulk_ineligible_status');
  const expires_at=Date.now()+TTL_MS;
  return {read_only:true,role,action,items,count:items.length,expires_at,
   confirmation:confirmation(action,items.length),
   preview_token:token(u.id,role,action,expires_at,items)};
 });
}
async function commit(pool,u,body){
 S.admin(u);
 requireKeys(body,['role','action','items','expires_at','preview_token','confirmation']);
 if(!['student','guardian'].includes(body.role)||!['activate','suspend'].includes(body.action))
  throw C.err(400,'invalid_portal_bulk_request');
 const items=validateItems(body.items),now=Date.now();
 if(!Number.isSafeInteger(body.expires_at)||body.expires_at<=now||
    body.expires_at>now+TTL_MS)
  throw C.err(409,'portal_bulk_preview_expired');
 if(typeof body.preview_token!=='string'||!/^[a-f0-9]{64}$/.test(body.preview_token))
  throw C.err(400,'invalid_portal_bulk_token');
 if(body.confirmation!==confirmation(body.action,items.length))
  throw C.err(400,'portal_bulk_confirmation_mismatch');
 if(items.some(item=>item.role!==body.role||
   item.active===(body.action==='activate'?1:0)))
  throw C.err(400,'invalid_portal_bulk_request');
 const expected=token(u.id,body.role,body.action,body.expires_at,items);
 if(!crypto.timingSafeEqual(Buffer.from(body.preview_token,'hex'),Buffer.from(expected,'hex')))
  throw C.err(409,'portal_bulk_preview_mismatch');
 return D.tx(pool,async db=>{
  const ids=items.map(item=>item.id);
  // Deterministic row locking avoids partial commits and lock-order inversions.
  const rows=await D.rows(db,'SELECT id,username,display_name,role,active FROM accounts WHERE id IN ('+
   ids.map(()=>'?').join(',')+') AND role=? ORDER BY id FOR UPDATE',[...ids,body.role]);
  const latest=normalize(rows,body.role,ids);
  for(let i=0;i<items.length;i++){
   const a=items[i],b=latest[i];
   if(a.id!==b.id||a.username!==b.username||
      a.display_name!==b.display_name||a.role!==b.role||a.active!==b.active)
    throw C.err(409,'portal_bulk_changed_reload');
  }
  const active=body.action==='activate'?1:0;
  for(const item of items){
   const [result]=await db.execute('UPDATE accounts SET active=? WHERE id=? AND active=?',
    [active,item.id,item.active]);
   if(result.affectedRows!==1)throw C.err(409,'portal_bulk_changed_reload');
  }
  await db.execute('DELETE FROM sessions WHERE account_id IN ('+
   ids.map(()=>'?').join(',')+')',ids);
  for(const item of items)
   await D.log(db,u.id,active?'portal_account_activated_bulk':'portal_account_suspended_bulk',
    'accounts',item.id);
  return {ok:true,changed:items.length,role:body.role,action:body.action,
   sessions_revoked:true};
 });
}
module.exports={preview,commit,CAP,confirmation};
