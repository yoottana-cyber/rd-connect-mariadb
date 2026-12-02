const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {handle}=require('../src/rd-school-gate.cjs');
const {crypt,vector}=require('../src/rd-face-daily-store.cjs');
const env={RD_FACE_DAILY_STORE_ENABLED:'1',RD_FACE_ENROLLMENT_KEY:'af'.repeat(32),RD_GATE_CAMERA_STAFF_IDS:'12'};
const embedding=Array(128).fill(.1),teacher={id:12,role:'teacher'};
function database(cutoff='23:59'){
 const nonce=crypto.randomBytes(12),cipher=crypt(Buffer.from(env.RD_FACE_ENROLLMENT_KEY,'hex'),42,nonce);
 const row={student_id:42,full_name:'Test',label:'2/5',nonce,encrypted_vector:Buffer.concat([cipher.update(vector(embedding)),cipher.final()]),auth_tag:cipher.getAuthTag()};
 const db={daily:null,first:null,beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},
  async execute(sql,args){
   if(sql.startsWith('SELECT t.student_id'))return [[row]];
   if(sql.startsWith('SELECT t.auth_tag'))return [[row]];
   if(sql.startsWith('INSERT INTO gate_arrivals')){this.first??=args[2];return [{}]}
   if(sql.startsWith('SELECT arrived_time'))return [[{arrived_time:this.first}]];
   if(sql.startsWith('SELECT setting_value'))return [[{setting_value:cutoff}]];
   if(sql.startsWith('INSERT INTO daily_attendance')){this.daily??='present';return [{}]}
   if(sql.startsWith('SELECT status'))return [[{status:this.daily}]];
   throw Error('Unexpected query');
  }};
 return db;
}
test('match across rooms; only an authorized duty user can record a fresh match',async()=>{
 const db=database(),call=(u,a,b)=>handle(db,u,env,a,b);
 await assert.rejects(call({role:'teacher',id:13},'match',{faces:[embedding]}),{code:'gate_duty_required'});
 await assert.rejects(call(teacher,'match',{faces:[embedding,embedding]}),{code:'gate_one_face_required'});
 const result=await call(teacher,'match',{faces:[embedding]});assert.equal(result.room,'2/5');
 const body={student_id:42,expires:result.expires,proof:result.proof};
 await assert.rejects(call(teacher,'arrive',{...body,proof:'00'.repeat(32)}),{code:'gate_rescan'});
 db.daily='leave';const saved=await call(teacher,'arrive',body);assert.equal(saved.status,'leave');
 const repeat=await call(teacher,'arrive',body);assert.equal(repeat.time,saved.time);
});
test('after cutoff records first arrival for late review without defaulting to present',async()=>{
 const db=database('00:00');const match=await handle(db,teacher,env,'match',{faces:[embedding]});
 const result=await handle(db,teacher,env,'arrive',{student_id:42,expires:match.expires,proof:match.proof});
 assert(result.late);assert.equal(result.status,null);assert.ok(result.time);
});
