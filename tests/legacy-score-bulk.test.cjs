'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Score=require('../src/legacy-score-bulk.cjs'),C=require('../src/core.cjs');
function uuid(i){return '00000000-0000-4000-8000-'+String(i).padStart(12,'0')}
function mock(){
 const state={requests:new Map(),incidents:[],scores:[],meritAwards:[],audits:[],outbox:[],saves:0,rollbacks:0,commits:0,
  allowed:new Set(['11','12','13']),nextId:100};
 const rules=new Map([
  ['1',{id:1,title:'ความผิดเล็กน้อย',category:'minor',points:5,warnings_free:2}],
  ['2',{id:2,title:'ความผิดปานกลาง',category:'moderate',points:10,warnings_free:1}],
  ['3',{id:3,title:'ความผิดร้ายแรง',category:'serious',points:20,warnings_free:0}]
 ]);
 const snap=()=>({requests:structuredClone(state.requests),incidents:structuredClone(state.incidents),
  scores:structuredClone(state.scores),meritAwards:structuredClone(state.meritAwards),audits:structuredClone(state.audits),outbox:structuredClone(state.outbox),nextId:state.nextId});
 const db={
  async beginTransaction(){state.before=snap()},
  async commit(){state.commits++;delete state.before},
  async rollback(){state.rollbacks++;if(state.before){Object.assign(state,state.before);delete state.before}},
  release(){},
  async execute(sql,args=[]){
   if(sql.startsWith('SELECT TABLE_NAME FROM information_schema.TABLES'))
    return [[{TABLE_NAME:'merit_rules'},{TABLE_NAME:'score_bulk_requests'},{TABLE_NAME:'merit_awards'}]];
   if(sql.startsWith('SELECT id,code,title,category,points,warnings_free FROM conduct_rules'))
    return [[...rules.values()]];
   if(sql.startsWith('SELECT id,code,title,points FROM merit_rules'))
    return [[{id:7,code:'GOOD7',title:'ช่วยงานโรงเรียน',points:8}]];
   if(sql.startsWith('INSERT INTO score_bulk_requests')){
    const key=args[0]+':'+args[1];if(!state.requests.has(key))
     state.requests.set(key,{payload_sha256:args[2],result_json:null});return [{}];
   }
   if(sql.startsWith('SELECT payload_sha256,result_json FROM score_bulk_requests'))
    return [[state.requests.get(args[0]+':'+args[1])].filter(Boolean)];
   if(sql.startsWith('SELECT id,title,points FROM merit_rules'))return [[{id:7,title:'ช่วยงานโรงเรียน',points:8}]];
   if(sql.startsWith('SELECT id,title,category,points,warnings_free FROM conduct_rules'))
    return [[rules.get(String(args[0]))].filter(Boolean)];
   if(sql.startsWith('SELECT id,classroom_id,full_name FROM students WHERE id='))
    return [state.allowed.has(String(args[0]))?[{id:args[0],classroom_id:3,full_name:'นักเรียนตัวอย่าง'}]:[]];
   if(sql.startsWith('SELECT id FROM students WHERE id=? AND active=1'))
    return [state.allowed.has(String(args[0]))?[{id:args[0]}]:[]];
   if(sql.startsWith('SELECT 1 AS ok FROM students s LEFT JOIN classroom_advisors'))
    return [state.allowed.has(String(args[2]))?[{ok:1}]:[]];
   if(sql.startsWith('SELECT COUNT(*) AS n FROM behavior_incidents'))
    return [[{n:state.incidents.filter(x=>x.sid===String(args[0])&&x.rule===String(args[1])).length}]];
   if(sql.startsWith('SELECT sl.account_id AS id FROM student_account_links'))
    return [[{id:1000+Number(args[0])},{id:2000+Number(args[0])}]];
   if(sql.startsWith('SELECT DISTINCT a.teacher_id FROM classroom_advisors'))
    return [[{teacher_id:99},{teacher_id:98}]];
   if(sql.startsWith('INSERT INTO notification_outbox')){
    state.outbox.push({recipient_id:args[0],event_key:args[1],title:args[2],body:args[3]});
    return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO behavior_incidents')){
    const id=++state.nextId;state.incidents.push({id,sid:String(args[0]),rule:String(args[1]),warn:args[5],points:args[6]});return [{insertId:id}];
   }
   if(sql.startsWith('INSERT INTO merit_awards')){
    state.meritAwards.push({entryId:args[0],ruleId:String(args[1]),date:args[2]});return [{}];
   }
   if(sql.startsWith('INSERT INTO score_entries')){
    const id=++state.nextId;state.scores.push({id,sid:String(args[0]),type:sql.includes("'merit'")?'merit':'conduct',points:Number(args[2])});return [{insertId:id}];
   }
   if(sql.startsWith('INSERT INTO audit_logs')){state.audits.push({action:args[1],entity:args[2]});return [{}]}
   if(sql.startsWith('UPDATE score_bulk_requests SET result_json=')){
    const row=state.requests.get(args[1]+':'+args[2]);row.result_json=args[0];return [{}];
   }
   if(sql.startsWith('INSERT INTO merit_rules'))return [{insertId:8}];
   throw Error('Unexpected SQL '+sql);
  }
 };
 return {p:{async getConnection(){return db}},db,state,rules};
}
const teacher={id:9,role:'teacher'},affairs={id:8,role:'affairs'},admin={id:1,role:'admin'};
function payload(rule,request,students=[11],reason=''){
 return {rule_id:rule,school_date:C.bkkNow().day,request_id:uuid(request),
  student_ids:students,reason};
}
test('minor misconduct warns twice, deducts on third, and exactly replays the same UUID',async()=>{
 const r=mock();
 const one=await Score.submit(r.p,teacher,payload(1,1));
 assert.equal(one.warned,1);assert.equal(one.deducted,0);
 assert.equal(r.state.incidents[0].warn,1);
 assert.equal(one.push.events,4,'one student, one guardian and two advisers');
 assert.equal(r.state.outbox.length,4);
 assert.ok(r.state.outbox.every(x=>x.title.includes('ตักเตือน')||x.title.includes('คำเตือน')));
 assert.ok(r.state.outbox.every(x=>x.body.includes('นักเรียนตัวอย่าง')),
  'each signed-in recipient can identify the pupil; lock-screen Push stays generic');
 const replay=await Score.submit(r.p,teacher,payload(1,1));
 assert.equal(replay.replayed,true);
 assert.equal(r.state.incidents.length,1,'request ID replay cannot insert another incident');
 assert.equal(r.state.outbox.length,4,'request ID replay cannot resend notifications');
 const two=await Score.submit(r.p,teacher,payload(1,2));
 assert.equal(two.warned,1);assert.equal(two.deducted,0);
 const three=await Score.submit(r.p,teacher,payload(1,3));
 assert.equal(three.warned,0);assert.equal(three.deducted,1);
 assert.equal(r.state.incidents[2].warn,3);
 assert.equal(r.state.scores.length,1);
 assert.equal(r.state.scores[0].type,'conduct');
 assert.equal(r.state.scores[0].points,5);
 assert.equal(r.state.requests.size,3);
 assert.equal(r.state.outbox.length,12);
 assert.equal(r.state.outbox.filter(x=>x.title==='แจ้งหักคะแนนพฤติกรรม').length,2,'student and guardian receive deduction');
 assert.equal(r.state.outbox.filter(x=>x.title.includes('ถูกหักคะแนน')).length,2,'both advisers receive deduction');
 assert.equal(r.state.outbox.filter(x=>x.event_key==='score').length,4,'deductions use school score push switch');
 assert.equal(r.state.outbox.filter(x=>x.event_key==='behavior').length,8,'warnings use school behavior push switch');
 assert.equal(r.state.commits,4);
 assert.equal(r.state.audits.filter(x=>x.action==='lab_conduct_recorded').length,3);
});
test('moderate misconduct warns once, serious misconduct is affairs-only',async()=>{
 const r=mock();
 assert.equal((await Score.submit(r.p,teacher,payload(2,10))).warned,1);
 assert.equal((await Score.submit(r.p,teacher,payload(2,11))).deducted,1);
 await assert.rejects(()=>Score.submit(r.p,teacher,payload(3,12)),{code:'affairs_only'});
 assert.equal(r.state.incidents.length,2);
 assert.equal((await Score.submit(r.p,affairs,payload(3,13))).deducted,1);
 assert.equal((await Score.submit(r.p,admin,payload(3,14))).deducted,1);
 assert.equal(r.state.scores.filter(x=>x.type==='conduct').length,3);
});
test('negative ID means school merit rule, records positive goodness only, no Push',async()=>{
 const r=mock();
 const result=await Score.submit(r.p,teacher,payload(-7,19,[11,12],'ช่วยจัดห้อง'));
 assert.equal(result.count,2);assert.equal(result.merit_total,16);assert.equal(result.deducted,0);
 assert.equal(result.push.reason,'lab_push_disabled');
 assert.equal(r.state.outbox.length,0,'merit remains outside the requested misconduct notice scope');
 assert.equal(r.state.scores.filter(x=>x.type==='merit').length,2);
 assert.equal(r.state.incidents.length,0);
 assert.equal(r.state.scores[0].points,8);
 assert.equal(r.state.meritAwards.length,2);
 assert.deepEqual(r.state.meritAwards.map(x=>x.date),[C.bkkNow().day,C.bkkNow().day]);
 assert.equal((await Score.submit(r.p,teacher,payload(-7,19,[12,11],'ช่วยจัดห้อง'))).replayed,true,
  'student IDs sorted for fingerprint replay');
 assert.equal(r.state.scores.length,2);
});
test('altering payload with same UUID is rejected, and failure midway rolls back entire batch',async()=>{
 const r=mock();
 await Score.submit(r.p,teacher,payload(1,21,[11],'บันทึก A'));
 await assert.rejects(()=>Score.submit(r.p,teacher,payload(1,21,[11],'บันทึก B')),{code:'score_request_id_conflict'});
 assert.equal(r.state.incidents.length,1);
 r.state.allowed.delete('12');
 await assert.rejects(()=>Score.submit(r.p,teacher,payload(1,22,[11,12])),{code:'student_not_found'});
 assert.equal(r.state.incidents.length,1,'first pupil write must be rolled back');
 assert.equal(r.state.requests.size,1,'failed request ID also rolls back');
 assert.equal(r.state.outbox.length,4,'failed batch cannot persist partial notifications');
 assert.ok(r.state.rollbacks>=2);
});
test('invalid imported conduct points stop the whole batch before a student ledger write',async()=>{
 for(const points of [0,-5,2.5,NaN]){
  const x=mock();
  x.rules.set('1',{...x.rules.get('1'),points});
  await assert.rejects(()=>Score.submit(x.p,teacher,payload(1,500,[11,12])),
   {code:'invalid_score_rule_points'});
  assert.equal(x.state.incidents.length,0);
  assert.equal(x.state.scores.length,0);
  assert.equal(x.state.requests.size,0);
  assert.equal(x.state.commits,0);
  assert.equal(x.state.rollbacks,1);
 }
});
test('student scope, invalid IDs, role, date and reason validation',async()=>{
 const r=mock();
 await assert.rejects(()=>Score.submit(r.p,{id:5,role:'guardian'},payload(-7,31)),{code:'forbidden'});
 await assert.rejects(()=>Score.submit(r.p,teacher,payload(-7,32,[11,11])),{code:'duplicate_score_student'});
 await assert.rejects(()=>Score.submit(r.p,teacher,{...payload(-7,32),request_id:'invalid'}),{code:'invalid_score_request_id'});
 await assert.rejects(()=>Score.submit(r.p,teacher,payload(0,33)),{code:'invalid_score_rule'});
 await assert.rejects(()=>Score.submit(r.p,teacher,{...payload(-7,34),school_date:'2020-01-01'}),{code:'date_out_of_write_window'});
 await assert.rejects(()=>Score.submit(r.p,teacher,payload(-7,35,[11],'<bad>')),{code:'invalid_score_reason'});
 assert.equal(r.state.commits,0);
});
test('score rules list combines native conduct and additive merit, with negative noncolliding merit IDs',async()=>{
 const r=mock();const value=await Score.rules(r.db,teacher);
 assert.equal(value.items.length,4);
 assert.equal(value.items[3].id,-7);assert.equal(value.items[3].category,'good');
 assert.equal(value.items[0].warnings_free,2);
 assert.equal(value.merit_rules_available,true);
 await assert.rejects(()=>Score.rules(r.db,{id:3,role:'guardian'}),{code:'forbidden'});
});
