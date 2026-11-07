'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),A=require('../src/legacy-adjustment-lab.cjs');
const C=require('../src/core.cjs');
const uuid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const admin={id:1,role:'admin'},teacher={id:9,role:'teacher'},guardian={id:6,role:'guardian'};
function rig({installed=true}={}){
 const state={installed,debts:new Map([['11',20],['12',8],['13',2]]),
  scores:[],awards:[],requests:new Map(),audit:[],next:80,rollbacks:0,commits:0,
  active:true,allowed:new Set(['11','12','13'])};
 const snap=()=>({scores:structuredClone(state.scores),awards:structuredClone(state.awards),
  requests:structuredClone(state.requests),audit:structuredClone(state.audit),next:state.next});
 const db={
  async beginTransaction(){state.snapshot=snap()},
  async commit(){state.commits++;delete state.snapshot},
  async rollback(){state.rollbacks++;if(state.snapshot){Object.assign(state,state.snapshot);delete state.snapshot}},
  release(){},
  async execute(sql,args=[]){
   if(sql.includes("TABLE_NAME IN ('merit_rules','score_bulk_requests','merit_awards')"))
    return [[{TABLE_NAME:'merit_rules'},{TABLE_NAME:'score_bulk_requests'},{TABLE_NAME:'merit_awards'}]];
   if(sql.includes("TABLE_NAME IN ('adjustment_rules','adjustment_awards')"))
    return [state.installed?[{TABLE_NAME:'adjustment_rules'},{TABLE_NAME:'adjustment_awards'}]:[]];
   if(sql.startsWith('SELECT id,code,title AS name,points,active FROM adjustment_rules WHERE active=1'))
    return [[{id:2,code:'AD02',name:'ปรับพฤติกรรม',points:5,active:1}]];
   if(sql.startsWith('SELECT id,code,title AS name,points,active FROM adjustment_rules WHERE id='))
    return [state.active?[{id:2,code:'AD02',name:'ปรับพฤติกรรม',points:5,active:1}]:[]];
   if(sql.startsWith('SELECT id,full_name FROM students WHERE id=')){
    const id=String(args[0]);
    return [state.debts.has(id)?[{id:Number(id),full_name:'Student '+id}]:[]];
   }
   if(sql.startsWith('SELECT id FROM students WHERE id=? AND active=1'))
    return [state.allowed.has(String(args[0]))?[{id:args[0]}]:[]];
   if(sql.startsWith('SELECT 1 AS ok FROM students s LEFT JOIN classroom_advisors'))
    return [state.allowed.has(String(args[2]))?[{ok:1}]:[]];
   if(sql.startsWith('SELECT score_type,COALESCE(SUM(points),0) AS total FROM score_entries')){
    const sid=String(args[0]),debt=state.debts.get(sid)||0;
    const adjust=state.scores.filter(x=>x.sid===sid).reduce((sum,x)=>sum+x.points,0);
    return [[{score_type:'conduct',total:debt},{score_type:'adjustment',total:adjust}]];
   }
   if(sql.startsWith('INSERT INTO score_bulk_requests')){
    const key=args[0]+':'+args[1];if(!state.requests.has(key))
     state.requests.set(key,{payload_sha256:args[2],result_json:null});return [{}];
   }
   if(sql.startsWith('SELECT payload_sha256,result_json FROM score_bulk_requests')){
    const value=state.requests.get(args[0]+':'+args[1]);return [value?[value]:[]];
   }
   if(sql.startsWith('INSERT INTO score_entries')){
    const id=++state.next;
    state.scores.push({id,sid:String(args[0]),points:args[2],reason:args[3]});
    return [{insertId:id}];
   }
   if(sql.startsWith('INSERT INTO adjustment_awards')){
    state.awards.push({score_entry_id:args[0],rule_id:args[1],day:args[2]});return [{}];
   }
   if(sql.startsWith('UPDATE score_bulk_requests SET result_json=')){
    state.requests.get(args[1]+':'+args[2]).result_json=args[0];return [{}];
   }
   if(sql.startsWith('INSERT INTO audit_logs')){state.audit.push(args);return [{}]}
   if(sql.startsWith('INSERT INTO adjustment_rules'))return [{insertId:3}];
   throw Error('Unexpected SQL '+sql);
  }
 };
 return {state,db,pool:{async getConnection(){return db}}};
}
const body=(num,ids=[11,12],ruleId=2,reason='ช่วยเหลืองาน')=>({
 request_id:uuid(num),student_ids:ids,adjustment_rule_id:ruleId,reason
});
test('preview is read-only, states each remaining debt and rule eligibility',async()=>{
 const r=rig();
 const p=await A.preview(r.db,teacher,{student_ids:[12,11,13],adjustment_rule_id:2});
 assert.equal(p.read_only,true);
 assert.equal(p.rule.points,5);
 assert.equal(p.all_eligible,false);
 assert.deepEqual(p.items.map(x=>x.student_id),[11,12,13]);
 assert.deepEqual(p.items.map(x=>x.remaining),[20,8,2]);
 assert.deepEqual(p.items.map(x=>x.eligible),[true,true,false]);
 assert.equal(r.state.scores.length,0);assert.equal(r.state.requests.size,0);
});
test('adjustment batch compensates only active conduct debt, never creates notifications, UUID replay is exact',async()=>{
 const r=rig();
 const first=await A.submit(r.pool,teacher,body(1,[12,11]));
 assert.equal(first.count,2);assert.equal(first.adjusted_total,10);
 assert.equal(first.push.reason,'lab_push_disabled');
 assert.equal(r.state.scores.length,2);
 assert.equal(r.state.awards.length,2);
 assert.deepEqual(r.state.awards.map(x=>x.day),[C.bkkNow().day,C.bkkNow().day]);
 assert.equal(r.state.scores[0].sid,'11','lock order sorted');
 const replay=await A.submit(r.pool,teacher,body(1,[11,12]));
 assert.equal(replay.replayed,true);
 assert.equal(r.state.scores.length,2,'must not compensate twice after retry');
 assert.equal(r.state.requests.size,1);
 assert.equal(r.state.audit.filter(x=>x[1]==='lab_adjustment_awarded').length,2);
});
test('insufficient debt in any pupil rolls back previous pupil, UUID row and entire transaction',async()=>{
 const r=rig();
 await assert.rejects(()=>A.submit(r.pool,admin,body(2,[11,13])),{code:'adjustment_exceeds_remaining_conduct'});
 assert.equal(r.state.scores.length,0);assert.equal(r.state.awards.length,0);
 assert.equal(r.state.requests.size,0);assert.equal(r.state.commits,0);
 assert.equal(r.state.rollbacks,1);
});
test('subsequent credits cannot exceed remaining debt even when preview was previously sufficient',async()=>{
 const r=rig();
 await A.submit(r.pool,admin,body(3,[12]));
 await assert.rejects(()=>A.submit(r.pool,admin,body(4,[12])),{code:'adjustment_exceeds_remaining_conduct'});
 assert.equal(r.state.scores.length,1);
 assert.equal(r.state.requests.size,1);
});
test('conflicting UUID payload is refused; unauthorized teacher and guardians are refused',async()=>{
 const r=rig();
 await A.submit(r.pool,teacher,body(5,[11]));
 await assert.rejects(()=>A.submit(r.pool,teacher,body(5,[11],2,'ต่างจากเดิม')),{code:'score_request_id_conflict'});
 r.state.allowed.delete('12');
 await assert.rejects(()=>A.submit(r.pool,teacher,body(6,[12])),{code:'student_not_authorized'});
 await assert.rejects(()=>A.preview(r.db,guardian,{student_ids:[11],adjustment_rule_id:2}),{code:'forbidden'});
 assert.equal(r.state.scores.length,1);
});
test('validate missing UUID, duplicate student ID, absent migration, nonactive rule and invalid reason',async()=>{
 const r=rig({installed:false});
 await assert.rejects(()=>A.submit(r.pool,admin,body(9,[11])),{code:'adjustment_schema_not_installed'});
 assert.equal(r.state.requests.size,0);
 const t=rig();
 await assert.rejects(()=>A.submit(t.pool,admin,{...body(9,[11]),request_id:'bad'}),{code:'invalid_adjustment_request_id'});
 await assert.rejects(()=>A.submit(t.pool,admin,body(9,[11,11])),{code:'duplicate_adjustment_student'});
 await assert.rejects(()=>A.submit(t.pool,admin,body(9,[11],2,'<script>')),{code:'invalid_score_reason'});
 t.state.active=false;
 await assert.rejects(()=>A.submit(t.pool,admin,body(10,[11])),{code:'adjustment_rule_not_found'});
 assert.equal(t.state.commits,0);
});
