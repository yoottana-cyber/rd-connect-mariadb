'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Bulk=require('../src/rd-care-portal-bulk-status-live.cjs');
const D=require('../src/database.cjs');
const admin={id:1,role:'admin'},otherAdmin={id:2,role:'admin'},teacher={id:3,role:'teacher'};
const accounts=[
 {id:'10',username:'student10',display_name:'นักเรียน สิบ',role:'student',active:1},
 {id:'11',username:'student11',display_name:'นักเรียน สิบเอ็ด',role:'student',active:1},
 {id:'12',username:'student12',display_name:'นักเรียน สิบสอง',role:'student',active:0},
 {id:'20',username:'guardian20',display_name:'ผู้ปกครอง ยี่สิบ',role:'guardian',active:1}
];
function rig(rows=accounts){
 const original={tx:D.tx,rows:D.rows,log:D.log};
 const state={rows:rows.map(x=>({...x})),queries:[],updates:[],sessions:[],audits:[],
  commits:0,rollbacks:0,failAfter:-1};
 const db={
  async execute(sql,args=[]){
   state.queries.push({sql,args,kind:'write'});
   if(sql==='UPDATE accounts SET active=? WHERE id=? AND active=?'){
    const found=state.rows.find(a=>a.id===String(args[1]));
    if(state.updates.length===state.failAfter||!found||found.active!==args[2])
     return [{affectedRows:0}];
    found.active=args[0];state.updates.push({id:args[1],active:args[0]});
    return [{affectedRows:1}];
   }
   if(sql.startsWith('DELETE FROM sessions WHERE account_id IN (')){
    state.sessions.push(...args);return [{affectedRows:args.length}];
   }
   throw Error('Unexpected SQL '+sql);
  }
 };
 D.tx=async(_pool,fn)=>{
  const before=state.rows.map(x=>({...x}));
  const n=state.updates.length,a=state.audits.length,se=state.sessions.length;
  try{const result=await fn(db);state.commits++;return result;}
  catch(e){
   state.rows=before;state.updates.splice(n);state.audits.splice(a);
   state.sessions.splice(se);state.rollbacks++;throw e;
  }
 };
 D.rows=async(_db,sql,args=[])=>{
  state.queries.push({sql,args,kind:'select'});
  assert.match(sql,/^SELECT id,username,display_name,role,active FROM accounts/);
  const role=args.at(-1),ids=args.slice(0,-1).map(String);
  return state.rows.filter(row=>ids.includes(row.id)&&row.role===role)
   .sort((a,b)=>Number(a.id)-Number(b.id)).map(x=>({...x}));
 };
 D.log=async(_db,actor,action,kind,id)=>{
  state.audits.push({actor,action,kind,id});
 };
 return {state,restore(){Object.assign(D,original)}};
}
test('Admin previews only explicitly selected active student accounts without writes',async()=>{
 const x=rig();
 try{
  const result=await Bulk.preview({},admin,{role:'student',action:'suspend',ids:[11,10]});
  assert.equal(result.read_only,true);assert.equal(result.count,2);
  assert.deepEqual(result.items.map(x=>x.id),['10','11']);
  assert.equal(result.confirmation,'ระงับ 2');
  assert.match(result.preview_token,/^[a-f0-9]{64}$/);
  assert.equal(result.items[0].role,'student');
  assert.ok(result.expires_at>Date.now());
  assert.equal(x.state.commits,1);
  assert.equal(x.state.updates.length,0);
  assert.equal(x.state.sessions.length,0);
  assert.equal(x.state.audits.length,0);
  assert.ok(x.state.queries.every(q=>q.kind==='select'&&!q.sql.includes('FOR UPDATE')));
 }finally{x.restore()}
});
test('verified confirmation changes exactly chosen accounts atomically, revokes only their sessions and audits each',async()=>{
 const x=rig();
 try{
  const preview=await Bulk.preview({},admin,{role:'student',action:'suspend',ids:['11','10']});
  const result=await Bulk.commit({},admin,{role:preview.role,action:preview.action,
   items:preview.items,expires_at:preview.expires_at,
   preview_token:preview.preview_token,confirmation:preview.confirmation});
  assert.deepEqual(result,{ok:true,changed:2,role:'student',action:'suspend',
   sessions_revoked:true});
  assert.deepEqual(x.state.updates.map(x=>x.id),['10','11']);
  assert.deepEqual(x.state.sessions,['10','11']);
  assert.equal(x.state.audits.length,2);
  assert.ok(x.state.audits.every(x=>x.actor===1&&x.action==='portal_account_suspended_bulk'));
  assert.equal(x.state.rows.find(a=>a.id==='12').active,0);
  assert.equal(x.state.rows.find(a=>a.id==='20').active,1);
  assert.match(x.state.queries.filter(q=>q.kind==='select').at(-1).sql,/FOR UPDATE$/);
 }finally{x.restore()}
});
test('any changed account aborts all selected accounts and leaves sessions intact',async()=>{
 const x=rig();
 try{
  const preview=await Bulk.preview({},admin,{role:'student',action:'suspend',ids:[10,11]});
  x.state.rows.find(a=>a.id==='11').display_name='บัญชีแก้ไขใหม่';
  await assert.rejects(()=>Bulk.commit({},admin,{role:preview.role,action:preview.action,
   items:preview.items,expires_at:preview.expires_at,
   preview_token:preview.preview_token,confirmation:preview.confirmation}),
   {status:409,code:'portal_bulk_changed_reload'});
  assert.equal(x.state.rows.find(a=>a.id==='10').active,1);
  assert.equal(x.state.updates.length,0);
  assert.equal(x.state.sessions.length,0);
  assert.equal(x.state.audits.length,0);
  assert.equal(x.state.rollbacks,1);
 }finally{x.restore()}
});
test('failure after first update rolls back all previous changes, never commits partial accounts',async()=>{
 const x=rig();
 try{
  const preview=await Bulk.preview({},admin,{role:'student',action:'suspend',ids:[10,11]});
  x.state.failAfter=1;
  await assert.rejects(()=>Bulk.commit({},admin,{role:preview.role,action:preview.action,
   items:preview.items,expires_at:preview.expires_at,
   preview_token:preview.preview_token,confirmation:preview.confirmation}),
   {status:409,code:'portal_bulk_changed_reload'});
  assert.deepEqual(x.state.rows.filter(a=>a.id==='10'||a.id==='11').map(x=>x.active),[1,1]);
  assert.equal(x.state.sessions.length,0);
  assert.equal(x.state.audits.length,0);
  assert.equal(x.state.rollbacks,1);
 }finally{x.restore()}
});
test('suspended guardian may be activated only with a fresh guardian preview',async()=>{
 const x=rig();
 try{
  const same=await Bulk.preview({},admin,{role:'student',action:'activate',ids:[12]});
  assert.equal(same.confirmation,'เปิดใช้ 1');
  const result=await Bulk.commit({},admin,{...same,
   preview_token:same.preview_token,confirmation:same.confirmation,
   role:'student',action:'activate',items:same.items,expires_at:same.expires_at});
  assert.equal(result.changed,1);
  assert.equal(x.state.rows.find(a=>a.id==='12').active,1);
  await assert.rejects(()=>Bulk.preview({},admin,{role:'guardian',action:'suspend',ids:[10]}),
   {status:409,code:'portal_bulk_changed_reload'});
  await assert.rejects(()=>Bulk.preview({},admin,{role:'student',action:'activate',ids:[10]}),
   {status:409,code:'portal_bulk_ineligible_status'});
 }finally{x.restore()}
});
test('preview token is actor-bound, confirmation-bound, expires, and rejects tampering before SQL',async()=>{
 const x=rig();
 try{
  const p=await Bulk.preview({},admin,{role:'student',action:'suspend',ids:[10,11]});
  const request={role:p.role,action:p.action,items:p.items,expires_at:p.expires_at,
   preview_token:p.preview_token,confirmation:p.confirmation};
  const requests=[
   [admin,{...request,confirmation:'ระงับ 3'},'portal_bulk_confirmation_mismatch'],
   [otherAdmin,request,'portal_bulk_preview_mismatch'],
   [admin,{...request,expires_at:Date.now()-1},'portal_bulk_preview_expired'],
   [admin,{...request,preview_token:'0'.repeat(64)},'portal_bulk_preview_mismatch'],
   [admin,{...request,items:[{...request.items[0],username:'forged'},request.items[1]]},
    'portal_bulk_preview_mismatch']
  ];
  for(const [actor,data,code] of requests)
   await assert.rejects(()=>Bulk.commit({},actor,data),{code});
  assert.equal(x.state.queries.length,1,'only preview SELECT; no commit touched the DB');
 }finally{x.restore()}
});
test('bulk status feature refuses teacher, duplicate IDs, more than 50, and cross-role accounts',async()=>{
 const x=rig();
 try{
  await assert.rejects(()=>Bulk.preview({},teacher,{role:'student',action:'suspend',ids:[10]}),
   {status:403,code:'forbidden'});
  await assert.rejects(()=>Bulk.preview({},admin,{role:'student',action:'suspend',ids:[10,10]}),
   {status:400,code:'portal_bulk_duplicate_accounts'});
  await assert.rejects(()=>Bulk.preview({},admin,{role:'student',action:'suspend',
   ids:Array.from({length:51},(_,i)=>100+i)}),{status:400,code:'portal_bulk_selection_limit'});
  await assert.rejects(()=>Bulk.preview({},admin,{role:'student',action:'suspend',ids:[]}),
   {status:400,code:'portal_bulk_selection_limit'});
  await assert.rejects(()=>Bulk.preview({},admin,{role:'teacher',action:'suspend',ids:[10]}),
   {status:400,code:'invalid_portal_bulk_request'});
  await assert.rejects(()=>Bulk.preview({},admin,{role:'student',action:'suspend',ids:[20]}),
   {status:409,code:'portal_bulk_changed_reload'});
  assert.equal(x.state.updates.length,0);
  assert.equal(x.state.sessions.length,0);
 }finally{x.restore()}
});
