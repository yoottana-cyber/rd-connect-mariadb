const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {handle}=require('../src/rd-school-gate.cjs');
const {crypt,vector}=require('../src/rd-face-daily-store.cjs');
const env={RD_FACE_DAILY_STORE_ENABLED:'1',RD_FACE_ENROLLMENT_KEY:'af'.repeat(32),RD_GATE_CAMERA_STAFF_IDS:'12'};
const embedding=Array(128).fill(.1),teacher={id:12,role:'teacher'};
function template(id,values,room){
 const nonce=crypto.randomBytes(12),cipher=crypt(Buffer.from(env.RD_FACE_ENROLLMENT_KEY,'hex'),id,nonce);
 return {student_id:id,full_name:'Test '+id,label:room,nonce,encrypted_vector:Buffer.concat([cipher.update(vector(values)),cipher.final()]),auth_tag:cipher.getAuthTag()};
}
function database(cutoff='23:59',gallery=[template(42,embedding,'2/5')]){
 const db={daily:null,first:null,beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},
  async execute(sql,args){
   if(sql.startsWith('SELECT s.id,s.full_name'))return [args[1]==='01234'?[{id:42,full_name:'Test',label:'2/5',arrived_time:this.first}]:[]];
   if(sql.startsWith('SELECT s.id FROM students'))return [String(args[0])==='42'&&args[1]==='01234'?[{id:42}]:[]];
   if(sql.startsWith('INSERT INTO audit_logs')){(this.logs??=[]).push(args);return [{}]}
   if(sql.startsWith('SELECT t.student_id'))return [gallery];
   if(sql.startsWith('SELECT t.auth_tag'))return [gallery.filter(row=>String(row.student_id)===String(args.at(-1)))];
   if(sql.startsWith('INSERT INTO gate_arrivals')){this.first??=args[2];return [{}]}
   if(sql.startsWith('SELECT arrived_time'))return [this.first?[{arrived_time:this.first}]:[]];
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
 for(const faces of [[],Array(5).fill(embedding)])await assert.rejects(call(teacher,'match',{faces}),{code:'gate_face_count'});
 const result=await call(teacher,'match',{faces:[embedding]});assert.equal(result.room,'2/5');
 const body={student_id:42,expires:result.expires,proof:result.proof};
 await assert.rejects(call(teacher,'arrive',{...body,proof:'00'.repeat(32)}),{code:'gate_rescan'});
 db.daily='leave';const saved=await call(teacher,'arrive',body);assert.equal(saved.status,'leave');
 const repeat=await call(teacher,'arrive',body);assert.equal(repeat.time,saved.time);assert.equal(saved.already,false);assert.equal(repeat.already,true);
});
test('after cutoff records first arrival for late review without defaulting to present',async()=>{
 const db=database('00:00');const match=await handle(db,teacher,env,'match',{faces:[embedding]});
 const result=await handle(db,teacher,env,'arrive',{student_id:42,expires:match.expires,proof:match.proof});
 assert(result.late);assert.equal(result.status,null);assert.ok(result.time);
});

test('four faces retain frame order and get separate student-bound proofs',async()=>{
 const vectors=[.1,.2,.3,.4].map(n=>Array(128).fill(n));
 const db=database('23:59',vectors.map((v,i)=>template(42+i,v,'2/'+i)));
 const scan=faces=>handle(db,teacher,env,'match',{faces});
 const {ids,matches}=await scan([...vectors].reverse());
 assert.deepEqual(ids,['45','44','43','42']);
 assert.deepEqual(matches.map(m=>m.room),['2/3','2/2','2/1','2/0']);
 const first=matches[0];
 await assert.rejects(handle(db,teacher,env,'arrive',{...first,student_id:44}),{code:'gate_rescan'});
 for(const person of matches)assert.ok((await handle(db,teacher,env,'arrive',{...person,student_id:person.id})).time);
 const mixed=await scan([vectors[0],vectors[0],Array(128).fill(.9),vectors[1]]);
 assert.deepEqual(mixed.ids,[null,null,null,'43']);
 assert.deepEqual(mixed.matches.slice(0,3),[null,null,null]);
});

test('daily dashboard loads the persisted total and latest arrivals for duty staff',async()=>{
 const rows=[],db={async execute(sql,args){
  assert.match(sql,/ORDER BY g.arrived_time DESC,g.student_id DESC LIMIT 8/);
  assert.equal(args[0],args[1]);return [rows];
 }};
 const read=u=>handle(db,u,env,'status',{view:'arrivals'});
 await assert.rejects(read({id:13,role:'teacher'}),{code:'gate_duty_required'});
 assert.equal((await read(teacher)).total,0);
 rows.push({id:42,full_name:'Student',label:'2/5',arrived_time:'07:42:00',status:'present',total:15});
 const result=await read(teacher);
 assert.equal(result.total,15);assert.deepEqual(result.recent,[{id:42,name:'Student',room:'2/5',time:'07:42:00',status:'present'}]);
});

test('manual lookup and arrival share daily records and audit the first entry',async()=>{
 const db=database('00:00',[]),body={student_id:42,student_no:'01234'};
 const call=(action,payload=body)=>handle(db,teacher,env,action,payload);
 await assert.rejects(handle(db,{id:19,role:'teacher'},env,'manual-arrive',body),{code:'gate_duty_required'});
 await assert.rejects(call('lookup',{student_no:'1234'}),{code:'invalid_student_no'});
 assert.equal((await call('lookup')).student.id,42);
 assert.equal((await call('lookup',{student_no:'99999'})).student,null);
 await assert.rejects(call('manual-arrive',{...body,student_id:43}),{code:'student_changed'});
 const first=await call('manual-arrive');assert(!first.already);assert(first.late);assert.equal(first.status,null);
 assert.equal((await call('lookup')).student.arrived_time,first.time);
 assert((await call('manual-arrive')).already);
 assert.deepEqual(db.logs,[[12,'gate_manual_arrival','student','42']]);
});

test('correction approval is admin-only and rolls back a stale arrival',async()=>{
 const db=database();let rolled=false;db.rollback=async()=>{rolled=true};
 const payload={id:1,decision:'approved'};
 await assert.rejects(handle(db,teacher,env,'resolve',payload),{code:'forbidden'});
 db.execute=async sql=>{
  if(sql.startsWith('SELECT *,DATE_FORMAT'))return [[{id:1,day:'2026-12-03',original_id:42,corrected_id:43,original_actor:12,arrived_time:'07:00:00'}]];
  if(sql.startsWith('DELETE FROM gate_arrivals'))return [{affectedRows:0}];
  throw Error('Unexpected write');
 };
 await assert.rejects(handle(db,{id:1,role:'admin'},env,'resolve',payload),{code:'arrival_changed'});assert(rolled);
});
