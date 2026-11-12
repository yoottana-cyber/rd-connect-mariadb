'use strict';
// End-to-end contracts for the original UI's manual merit criteria form.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Merit=require('../src/legacy-merit-policy-live.cjs');
const admin={id:1,role:'admin'},affairs={id:2,role:'affairs'},teacher={id:3,role:'teacher'};
const input=(extra={})=>({category:'good',name:'ครูชมเชยนักเรียน',points:5,active:true,...extra});
function rig(awards=0){
 const state={rows:[],audit:[],writes:[],awards,nextId:30,commits:0,rollbacks:0};
 const db={
  async beginTransaction(){state.before={rows:structuredClone(state.rows),nextId:state.nextId,audit:structuredClone(state.audit)}},
  async commit(){state.commits++;delete state.before},
  async rollback(){state.rollbacks++;if(state.before){state.rows=state.before.rows;state.nextId=state.before.nextId;state.audit=state.before.audit;delete state.before}},
  release(){},
  async execute(sql,args=[]){
   if(sql.includes("TABLE_NAME IN ('merit_rules','score_bulk_requests','merit_awards')"))
    return [[{TABLE_NAME:'merit_rules'},{TABLE_NAME:'score_bulk_requests'},{TABLE_NAME:'merit_awards'}]];
   if(sql.startsWith('SELECT setting_key FROM app_settings'))
    return [[{setting_key:'schema_sha256'}]];
   if(sql.startsWith('SELECT id,code,title,points,active FROM merit_rules WHERE id=?')){
    const found=state.rows.find(x=>String(x.id)===String(args[0]));
    return [found?[{...found}]:[]];
   }
   if(sql.startsWith('SELECT id FROM merit_rules WHERE title=?')){
    const found=state.rows.find(x=>x.title===args[0]&&
     (args.length===1||String(x.id)!==String(args[1])));
    return [found?[{id:found.id}]:[]];
   }
   if(sql.startsWith('SELECT COUNT(*) AS total FROM merit_awards'))
    return [[{total:state.awards}]];
   if(sql.startsWith('INSERT INTO merit_rules(code,title,points,active)')){
    state.writes.push({sql,args});
    const row={id:++state.nextId,code:args[0],title:args[1],points:args[2],active:args[3]};
    state.rows.push(row);return [{insertId:row.id}];
   }
   if(sql.startsWith('UPDATE merit_rules SET title=?,points=?,active=? WHERE id=?')){
    state.writes.push({sql,args});
    const row=state.rows.find(x=>String(x.id)===String(args[3]));
    assert.ok(row,'update existing merit record');
    Object.assign(row,{title:args[0],points:args[1],active:args[2]});
    return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO audit_logs')){
    state.audit.push(args);return [{insertId:state.audit.length}];
   }
   throw Error('unexpected SQL: '+sql);
  }
 };
 return {state,pool:{getConnection:async()=>db},db};
}
test('good form creates approved merit criteria, with no student score or push writes',async()=>{
 const r=rig();
 const a=await Merit.save(r.pool,admin,input());
 assert.equal(a.created,true);assert.equal(a.id,-31);
 assert.equal(r.state.rows[0].points,5);
 assert.equal(r.state.rows[0].title,'ครูชมเชยนักเรียน');
 assert.equal(r.state.rows[0].active,1);
 assert.match(r.state.rows[0].code,/^RD-GD-[0-9A-F]{16}$/);
 assert.equal(r.state.commits,1);
 assert.deepEqual(r.state.audit.map(x=>x[1]),['merit_rule_created']);
 assert.ok(r.state.writes.every(x=>!/score_entries|merit_awards|behavior_incidents|notification_outbox/i.test(x.sql)));
});
test('merit edit preserves signed UI ID, audits changes, and handles a no-op',async()=>{
 const r=rig(),created=await Merit.save(r.pool,admin,input());
 const code=r.state.rows[0].code;
 const update=await Merit.save(r.pool,affairs,input({id:created.id,points:7,name:'ช่วยกิจกรรมโรงเรียน',active:false}));
 assert.equal(update.updated,true);
 assert.equal(update.id,created.id);
 assert.equal(r.state.rows[0].points,7);
 assert.equal(r.state.rows[0].active,0);
 assert.equal(r.state.rows[0].code,code);
 const audits=r.state.audit.length;
 const repeat=await Merit.save(r.pool,affairs,input({id:created.id,points:7,name:'ช่วยกิจกรรมโรงเรียน',active:false}));
 assert.equal(repeat.updated,false);
 assert.equal(r.state.audit.length,audits);
});
test('awarded merit may be suspended but cannot have its name or points rewritten',async()=>{
 const r=rig(3),a=await Merit.save(r.pool,admin,input());
 for(const edit of [input({id:a.id,points:10}),input({id:a.id,name:'เปลี่ยนชื่อเกณฑ์'})]){
  await assert.rejects(()=>Merit.save(r.pool,admin,edit),
   {status:409,code:'merit_rule_has_history'});
 }
 const updated=await Merit.save(r.pool,affairs,input({id:a.id,active:false}));
 assert.equal(updated.updated,true);
 assert.equal(r.state.rows[0].active,0);
 assert.equal(r.state.rows[0].points,5);
 assert.equal(r.state.rollbacks,2);
});
test('prevent duplicate merit names, invalid signed IDs and teacher/student edits',async()=>{
 const r=rig();
 const added=await Merit.save(r.pool,admin,input());
 await assert.rejects(()=>Merit.save(r.pool,admin,input()),{code:'merit_rule_name_exists'});
 await assert.rejects(()=>Merit.save(r.pool,admin,input({id:-70})),{code:'merit_rule_not_found'});
 for(const bad of [input({id:31}),input({id:0}),input({category:'minor'}),input({points:-2}),
   input({points:100001}),input({active:1}),input({name:'<script>'})]){
  await assert.rejects(()=>Merit.save(r.pool,admin,bad),{status:400});
 }
 for(const user of [teacher,{id:4,role:'student'},{id:5,role:'guardian'}])
  await assert.rejects(()=>Merit.save(r.pool,user,input()),{status:403});
 assert.equal(r.state.rows.length,1);
 assert.equal(r.state.rows[0].id,-added.id);
});
const base='/web/rd-connect-rebuild-lab/';
function bridge(role='affairs'){
 const calls=[],csrf='c'.repeat(64);
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const route=String(url).slice((base+'api/').length);
  return new Response(JSON.stringify(route==='me'?
   {ok:true,account:{id:2,username:'staff',role},csrf}:
   {ok:true,id:-31}),{headers:{'Content-Type':'application/json'}});
 }};
 const src=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 vm.runInNewContext(src,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 return {fetch:window.fetch,calls,csrf};
}
test('manual merit form reaches merit backend with current CSRF and no legacy bearer token',async()=>{
 const b=bridge();
 const ok=await b.fetch(base+'api/affairs/behavior/merit-rules',{
  method:'POST',headers:{Authorization:'Bearer unsafe-old-token'},
  body:JSON.stringify(input())});
 assert.equal(ok.status,200);
 assert.deepEqual(b.calls.map(x=>x.url),[base+'api/me',base+'api/legacy-preview/score/merit-policy']);
 assert.equal(b.calls[1].options.credentials,'same-origin');
 assert.equal(b.calls[1].options.headers.get('X-RD-CSRF'),b.csrf);
 assert.equal(b.calls[1].options.headers.has('Authorization'),false);
 assert.deepEqual(JSON.parse(b.calls[1].options.body),input());
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/legacy-preview\/score\/merit-policy/);
 assert.match(server,/writeEnabled\(cfg,'score'\)/);
 assert.match(server,/legacy-merit-policy-live\.cjs/);
});
test('merit delete soft-suspends signed ID using the existing historical policy API',async()=>{
 const b=bridge('admin');
 const ok=await b.fetch(base+'api/affairs/behavior/merit-rules/delete',{
  method:'POST',body:JSON.stringify({id:-31})});
 assert.equal(ok.status,200);
 assert.deepEqual(b.calls.map(x=>x.url),[base+'api/me',base+'api/legacy-preview/score/policy/merit/31/state']);
 assert.deepEqual(JSON.parse(b.calls[1].options.body),{active:false});
 assert.equal(b.calls[1].options.headers.get('X-RD-CSRF'),b.csrf);
});
test('merit writes reject teachers or malformed payloads before backend change',async()=>{
 const bad=bridge('admin');
 for(const body of [input({id:31}),input({points:0}),input({category:'minor'}),
   input({name:'<x>'}),input({points:100001})]){
  const r=await bad.fetch(base+'api/affairs/behavior/merit-rules',{method:'POST',body:JSON.stringify(body)});
  assert.equal(r.status,400);
 }
 assert.equal(bad.calls.length,0);
 const t=bridge('teacher');
 const r=await t.fetch(base+'api/affairs/behavior/merit-rules',{method:'POST',body:JSON.stringify(input())});
 assert.equal(r.status,403);
 assert.deepEqual(t.calls.map(x=>x.url),[base+'api/me']);
});
