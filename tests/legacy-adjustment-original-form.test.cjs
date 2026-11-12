'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Adjust=require('../src/legacy-adjustment-lab.cjs');
const admin={id:1,role:'admin'},affairs={id:2,role:'affairs'},teacher={id:3,role:'teacher'};
function rig({schema=true,awards=0}={}){
 const state={schema,awards,rows:[],logs:[],commits:0,rollbacks:0,nextId:10};
 const db={
  async beginTransaction(){state.before=structuredClone({rows:state.rows,logs:state.logs,nextId:state.nextId})},
  async commit(){state.commits++;delete state.before},
  async rollback(){state.rollbacks++;if(state.before){Object.assign(state,state.before);delete state.before}},
  release(){},
  async execute(sql,args=[]){
   if(sql.includes("TABLE_NAME IN ('merit_rules','score_bulk_requests','merit_awards')"))
    return [state.schema?[{TABLE_NAME:'merit_rules'},{TABLE_NAME:'score_bulk_requests'},{TABLE_NAME:'merit_awards'}]:[]];
   if(sql.includes("TABLE_NAME IN ('adjustment_rules','adjustment_awards')"))
    return [state.schema?[{TABLE_NAME:'adjustment_rules'},{TABLE_NAME:'adjustment_awards'}]:[]];
   if(sql.includes("TABLE_NAME IN ('merit_rules','score_bulk_requests','merit_awards','adjustment_rules','adjustment_awards')"))
    return [state.schema?[
     {TABLE_NAME:'merit_rules'},{TABLE_NAME:'score_bulk_requests'},{TABLE_NAME:'merit_awards'},
     {TABLE_NAME:'adjustment_rules'},{TABLE_NAME:'adjustment_awards'}]:[]];
   if(sql==='SELECT id,code,title AS name,points,active FROM adjustment_rules ORDER BY id')
    return [state.rows.map(x=>({id:x.id,code:x.code,name:x.title,
     points:x.points,active:x.active}))];
   if(sql==='SELECT id,code,title AS name,points,active FROM adjustment_rules WHERE active=1 ORDER BY id')
    return [state.rows.filter(x=>x.active).map(x=>({id:x.id,code:x.code,name:x.title,
     points:x.points,active:x.active}))];
   if(sql.startsWith('SELECT id,title,points,active FROM adjustment_rules WHERE id=')){
    const row=state.rows.find(x=>String(x.id)===String(args[0]));
    return [row?[{...row}]:[]];
   }
   if(sql.startsWith('SELECT COUNT(*) AS n FROM adjustment_awards'))
    return [[{n:state.awards}]];
   if(sql.startsWith('INSERT INTO adjustment_rules(code,title,points,active)')){
    const [code,title,points,active]=args;
    assert.match(code,/^ADJ-[0-9a-f-]{36}$/);
    state.rows.push({id:++state.nextId,code,title,points,active});
    return [{insertId:state.nextId}];
   }
   if(sql.startsWith('UPDATE adjustment_rules SET title=?,points=?,active=? WHERE id=?')){
    const row=state.rows.find(x=>String(x.id)===String(args[3]));
    Object.assign(row,{title:args[0],points:args[1],active:args[2]});
    return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO audit_logs')){state.logs.push(args);return [{insertId:state.logs.length}]}
   throw Error('Unexpected query '+sql);
  }
 };
 return {state,pool:{async getConnection(){return db}}};
}
const form=(more={})=>({name:'ช่วยงานส่วนรวม',points:5,active:true,...more});
test('original affairs adjustment form creates one rule and audits it without touching any score',async()=>{
 const r=rig();
 const item=await Adjust.saveOriginalRule(r.pool,admin,form());
 assert.equal(item.created,true);assert.equal(r.state.commits,1);
 assert.equal(r.state.rows.length,1);assert.equal(r.state.rows[0].title,'ช่วยงานส่วนรวม');
 assert.equal(r.state.logs.length,1);assert.equal(r.state.logs[0][1],'lab_adjustment_rule_created');
 assert.equal(r.state.rows[0].active,1);
});
test('form edits unused rule, allows no-op repeat and keeps approved code',async()=>{
 const r=rig(),first=await Adjust.saveOriginalRule(r.pool,admin,form());
 const origCode=r.state.rows[0].code;
 const changed=await Adjust.saveOriginalRule(r.pool,affairs,form({id:first.id,name:'ช่วยงานกิจกรรม',points:7,active:false}));
 assert.equal(changed.updated,true);
 assert.equal(r.state.rows[0].title,'ช่วยงานกิจกรรม');
 assert.equal(r.state.rows[0].points,7);
 assert.equal(r.state.rows[0].active,0);
 assert.equal(r.state.rows[0].code,origCode);
 const priorAudit=r.state.logs.length;
 const again=await Adjust.saveOriginalRule(r.pool,affairs,form({id:first.id,name:'ช่วยงานกิจกรรม',points:7,active:false}));
 assert.equal(again.updated,false);assert.equal(r.state.logs.length,priorAudit);
});
test('awarded historical adjustment blocks changed points or name but allows suspension',async()=>{
 const r=rig({awards:4}),first=await Adjust.saveOriginalRule(r.pool,admin,form());
 for(const input of [form({id:first.id,points:10}),form({id:first.id,name:'เปลี่ยนชื่อ'})]){
  await assert.rejects(()=>Adjust.saveOriginalRule(r.pool,admin,input),
   {status:409,code:'adjustment_rule_has_history'});
 }
 assert.equal(r.state.rows[0].points,5);
 assert.equal(r.state.rows[0].title,'ช่วยงานส่วนรวม');
 await Adjust.saveOriginalRule(r.pool,admin,form({id:first.id,active:false}));
 assert.equal(r.state.rows[0].active,0);
 assert.equal(r.state.rollbacks,2);
});
test('teacher, malformed original form and missing extension cannot mutate rules',async()=>{
 const r=rig();
 await assert.rejects(()=>Adjust.saveOriginalRule(r.pool,teacher,form()),{status:403});
 for(const x of [
  {name:'a',points:5,active:1},{name:'',points:5,active:true},
  {name:'x',points:0,active:true},{name:'x',points:51,active:true},
  {name:'x',points:5,active:true,code:'INJECT'},
  {name:'x',points:5,active:true,id:0}
 ])await assert.rejects(()=>Adjust.saveOriginalRule(r.pool,admin,x));
 assert.equal(r.state.rows.length,0);
 const missing=rig({schema:false});
 await assert.rejects(()=>Adjust.saveOriginalRule(missing.pool,admin,form()),{code:'adjustment_schema_not_installed'});
 assert.equal(missing.state.rows.length,0);
});
const base='/web/rd-connect-rebuild-lab/';
function bridge(role='affairs'){
 const calls=[],csrf='d'.repeat(64);
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const route=String(url).slice((base+'api/').length);
  return new Response(JSON.stringify(route==='me'?
   {ok:true,account:{id:9,username:'affairs',role},csrf}:
   {ok:true,id:11}),{headers:{'Content-Type':'application/json'}});
 }};
 const src=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 vm.runInNewContext(src,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 return {fetch:window.fetch,calls,csrf};
}
test('original UI criteria POST reaches protected backend with cookie CSRF and form body',async()=>{
 const {fetch,calls,csrf}=bridge('affairs');
 const input=form({id:11});
 const result=await fetch(base+'api/affairs/behavior/adjustment-rules',{
  method:'POST',headers:{Authorization:'Bearer old-token'},
  body:JSON.stringify(input)});
 assert.equal(result.status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/me',base+'api/legacy-preview/adjust/rules/original-form']);
 assert.equal(calls[1].options.credentials,'same-origin');
 assert.equal(calls[1].options.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[1].options.headers.has('Authorization'),false);
 assert.deepEqual(JSON.parse(calls[1].options.body),input);
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/LegacyAdjust\.saveOriginalRule\(p,u,await reqBody\(req\)\)/);
});
test('bad original criteria input never forwards a write, and teachers cannot save',async()=>{
 const bad=bridge('admin');
 for(const body of [form({id:0}),form({points:55}),form({name:'<script>'}),form({active:'yes'})]){
  const result=await bad.fetch(base+'api/affairs/behavior/adjustment-rules',{method:'POST',body:JSON.stringify(body)});
  assert.equal(result.status,400);
 }
 assert.equal(bad.calls.length,0);
 const notAllowed=bridge('teacher');
 const res=await notAllowed.fetch(base+'api/affairs/behavior/adjustment-rules',{method:'POST',body:JSON.stringify(form())});
 assert.equal(res.status,403);
 assert.deepEqual(notAllowed.calls.map(x=>x.url),[base+'api/me']);
});

test('inactive criteria remain visible to admin/affairs but not teacher scoring pickers',async()=>{
 const r=rig();
 const first=await Adjust.saveOriginalRule(r.pool,admin,form());
 await Adjust.saveOriginalRule(r.pool,admin,form({id:first.id,active:false}));
 const db=await r.pool.getConnection();
 const all=await Adjust.listAll(db,affairs);
 assert.equal(all.available,true);
 assert.deepEqual(all.items.map(x=>({id:x.id,active:x.active})),[{id:first.id,active:0}]);
 const active=await Adjust.rules(db,teacher);
 assert.deepEqual(active.items,[]);
 await assert.rejects(()=>Adjust.listAll(db,teacher),{status:403,code:'forbidden'});
 await Adjust.saveOriginalRule(r.pool,admin,form({id:first.id,active:true}));
 const reopened=await Adjust.listAll(db,admin);
 assert.equal(reopened.items[0].active,1);
 assert.equal((await Adjust.rules(db,teacher)).items.length,1);
});
test('administrative GET uses all-criteria API and ordinary scoring endpoint stays active-only',async()=>{
 const b=bridge('affairs');
 const reply=await b.fetch(base+'api/affairs/behavior/adjustment-rules');
 assert.equal(reply.status,200);
 assert.deepEqual(b.calls.map(x=>x.url),[
  base+'api/legacy-preview/adjust/rules/all']);
 const src=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(src,/LegacyAdjust\.listAll\(db,u\)/);
 assert.match(src,/LegacyAdjust\.rules\(db,u\)/);
});

test('read-only readiness lists missing MariaDB prerequisites instead of showing empty criteria as ready',async()=>{
 const r=rig({schema:false});
 const db=await r.pool.getConnection();
 const result=await Adjust.listAll(db,admin);
 assert.equal(result.available,false);
 assert.deepEqual(result.missing_tables,
  ['merit_rules','score_bulk_requests','merit_awards','adjustment_rules','adjustment_awards']);
 assert.equal(result.reason,'adjustment_schema_not_installed');
 assert.equal(r.state.rows.length,0);
 assert.equal(r.state.commits,0);
});
