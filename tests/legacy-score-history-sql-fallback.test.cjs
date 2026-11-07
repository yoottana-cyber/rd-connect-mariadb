'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/database.cjs'),F=require('../src/legacy-read-features.cjs');
const staff={id:3,role:'affairs'},studentId=18;
function stub({failComplex=true,failWarnings=false}={}){
 const oldRows=D.rows,oldOne=D.one,calls=[],warnings=[];
 D.one=async (_db,sql,args)=>{
  calls.push([sql,args]);
  if(sql.includes('FROM students WHERE id='))return {id:studentId};
  throw Error('Unexpected one '+sql);
 };
 D.rows=async(_db,sql,args=[])=>{
  calls.push([sql,args]);
  if(sql.includes('information_schema.TABLES'))return [];
  if(sql.includes('GROUP BY score_type'))return [
   {score_type:'conduct',points:10},
   {score_type:'adjustment',points:5},
   {score_type:'merit',points:99}
  ];
  if(sql.includes('UNION ALL')){
   if(failComplex){
    const e=new Error('unknown column in optional history');
    e.code='ER_BAD_FIELD_ERROR';e.sqlState='42S22';
    throw e;
   }
   return [];
  }
  if(sql.includes('FROM score_entries WHERE student_id='))return [
   {id:71,score_type:'conduct',points:10,reason:'ความผิดตัวอย่าง',created_at:'2026-11-05 11:00:00',actor_id:3,incident_id:50},
   {id:69,score_type:'adjustment',points:5,reason:'กิจกรรมปรับพฤติกรรม',created_at:'2026-11-04 10:00:00',actor_id:3,incident_id:null},
   {id:68,score_type:'merit',points:99,reason:'บำเพ็ญประโยชน์',created_at:'2026-11-02 10:00:00',actor_id:3,incident_id:null}
  ];
  if(sql.includes('FROM behavior_incidents')){
   if(failWarnings){const e=new Error('missing optional legacy warning column');e.code='ER_BAD_FIELD_ERROR';throw e;}
   return [
    {id:70,reason:'ตักเตือนครั้งแรก',created_at:'2026-11-04 12:00:00',recorded_by:3,
     warning_number:1,source:'manual',school_date:'2026-11-04'}
   ];
  }
  throw Error('Unexpected rows '+sql);
 };
 return {calls,warnings,restore(){D.rows=oldRows;D.one=oldOne}};
}
test('MariaDB optional history SQL failure falls back to core tables with real balances and warnings',async()=>{
 const env=stub(),saved=console.warn,logs=[];
 console.warn=(...args)=>logs.push(args);
 try{
  const result=await F.scoreHistory({},staff,studentId,0);
  assert.equal(result.read_only,false,'own merit and adjustment can now be cancelled safely');
  assert.equal(result.behavior_deducted,10);
  assert.equal(result.behavior_adjusted,5);
  assert.equal(result.behavior_remaining,5,'merit never automatically offsets conduct debt');
  assert.equal(result.good_total,99);
  assert.deepEqual(result.items.map(x=>x.id),['71','warning-70','69','68']);
  assert.deepEqual(result.items.map(x=>x.points),[-10,0,5,99]);
  assert.equal(result.items[1].warning_no,1);
  assert.equal(result.items[1].warning_only,1);
  assert.equal(result.items[0].can_delete,0,'fallback conduct is read-only without verified incident source');
  assert.equal(result.items[1].can_delete,0,'warning-only incident is never a score row');
  assert.equal(result.items[2].can_delete,1,'the original actor can cancel adjustment');
  assert.equal(result.items[3].can_delete,1,'the original actor can cancel merit');
  assert.equal(result.has_more,false);
  assert.ok(logs.some(x=>x[0]==='RD_SCORE_HISTORY_DETAIL_FALLBACK'&&x[1]==='ER_BAD_FIELD_ERROR'));
  assert.ok(env.calls.some(([sql])=>sql.includes('FROM score_entries WHERE student_id=? AND is_void=0')));
  assert.ok(!env.calls.some(([sql])=>/^DELETE|^UPDATE|^INSERT/i.test(sql.trim())),'read-only');
 }finally{console.warn=saved;env.restore()}
});
test('missing optional warning fields still returns score history and balances',async()=>{
 const env=stub({failWarnings:true}),saved=console.warn,logs=[];
 console.warn=(...args)=>logs.push(args);
 try{
  const result=await F.scoreHistory({},staff,studentId,0);
  assert.deepEqual(result.items.map(x=>x.id),['71','69','68']);
  assert.equal(result.behavior_remaining,5);
  assert.ok(logs.some(x=>x[0]==='RD_SCORE_HISTORY_WARNING_FALLBACK'));
 }finally{console.warn=saved;env.restore()}
});
test('authorization remains mandatory and errors not related to SQL never bypass through fallback',async()=>{
 const env=stub();
 try{
  await assert.rejects(()=>F.scoreHistory({}, {id:5,role:'guardian'},studentId,0),{code:'forbidden'});
 }finally{env.restore()}
 const previous=D.one,prevRows=D.rows;
 D.one=async()=>{throw new Error('unrelated application error')};
 D.rows=async()=>[];
 try{
  await assert.rejects(()=>F.scoreHistory({},staff,studentId,0),/unrelated application error/);
 }finally{D.one=previous;D.rows=prevRows}
});
