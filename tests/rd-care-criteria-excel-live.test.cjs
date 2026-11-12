'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const D=require('../src/database.cjs');
const Score=require('../src/legacy-score-bulk.cjs');
const Adjust=require('../src/legacy-adjustment-lab.cjs');
const I=require('../src/legacy-criteria-import-live.cjs');
const admin={id:7,role:'admin'};
const uuid='d4208e5a-d0f0-4f0b-8b0e-8e9a4c9c10a2';
const row=(mode='behavior',other={})=>({
 row_no:2,rule_id:null,category:mode==='behavior'?'minor':mode==='good'?'good':'adjustment',
 name:'เกณฑ์ทดสอบของโรงเรียน',points:mode==='behavior'?-5:5,active:1,...other
});
function rig(seed={}){
 const old={one:D.one,rows:D.rows,tx:D.tx,log:D.log,score:Score.extensionReady,adjust:Adjust.ready};
 const tables={conduct_rules:[],merit_rules:[],adjustment_rules:[]};
 for(const [name,list] of Object.entries(seed))if(tables[name])tables[name]=list.map(x=>({...x}));
 const writes=[],history={conduct_rules:0,merit_rules:0,adjustment_rules:0};
 const db={async execute(sql,args=[]){
  writes.push({sql,args});
  const match=sql.match(/^(INSERT INTO|UPDATE) (conduct_rules|merit_rules|adjustment_rules)/);
  if(!match)throw Error('unexpected write: '+sql);
  const table=match[2],target=tables[table];
  if(match[1]==='INSERT INTO'){
   const id=target.length+1,behavior=table==='conduct_rules';
   const data=behavior?
    {id,code:args[0],title:args[1],category:args[2],points:args[3],warnings_free:args[4],active:args[5]}:
    {id,code:args[0],title:args[1],points:args[2],active:args[3]};
   target.push(data);return [{insertId:id,affectedRows:1}];
  }
  const id=String(args.at(-1)),record=target.find(x=>String(x.id)===id);
  assert.ok(record,'update existing row');
  if(table==='conduct_rules')Object.assign(record,{
   title:args[0],category:args[1],points:args[2],warnings_free:args[3],active:args[4]});
  else Object.assign(record,{title:args[0],points:args[1],active:args[2]});
  return [{affectedRows:1}];
 }};
 D.tx=async(_pool,fn)=>fn(db);
 D.log=async()=>{writes.push({sql:'AUDIT'})};
 Score.extensionReady=async()=>true;Adjust.ready=async()=>true;
 D.one=async(_db,sql,args=[])=>{
  if(sql.includes("setting_key='schema_sha256'"))return {setting_key:'schema_sha256'};
  if(sql.startsWith('SELECT COUNT(*) AS total FROM ')){
   const table=sql.includes('behavior_incidents')?'conduct_rules':
    sql.includes('merit_awards')?'merit_rules':'adjustment_rules';
   return {total:history[table]};
  }
  const found=sql.match(/FROM (conduct_rules|merit_rules|adjustment_rules) WHERE (id|code)=\?/);
  if(found)return tables[found[1]].find(x=>String(x[found[2]])===String(args[0]))||null;
  throw Error('unexpected read: '+sql);
 };
 D.rows=async(_db,sql,args=[])=>{
  const found=sql.match(/FROM (conduct_rules|merit_rules|adjustment_rules) WHERE /);
  if(!found)throw Error('unexpected rows: '+sql);
  const candidates=tables[found[1]];
  if(found[1]==='conduct_rules')return candidates.filter(x=>x.category===args[0]&&x.title===args[1]);
  return candidates.filter(x=>x.title===args[0]);
 };
 return {db,tables,writes,history,restore(){
  D.one=old.one;D.rows=old.rows;D.tx=old.tx;D.log=old.log;
  Score.extensionReady=old.score;Adjust.ready=old.adjust;
 }};
}
const body=(mode,rows=[row(mode)])=>({mode,rows,import_id:uuid});
test('preview is read only and excludes automatically generated student scores',async()=>{
 const r=rig();
 try{
  const v=await I.preview(r.db,admin,{mode:'behavior',rows:[row()]});
  assert.equal(v.read_only,true);
  assert.equal(v.items[0].status,'create');
  assert.equal(r.writes.length,0);
 }finally{r.restore()}
});
test('new conduct criteria use stable import codes; retry neither duplicates nor rewrites them',async()=>{
 const r=rig();
 try{
  const b=body('behavior');
  const first=await I.commit({},admin,b);
  assert.deepEqual([first.created,first.updated,first.unchanged],[1,0,0]);
  assert.equal(r.tables.conduct_rules.length,1);
  assert.equal(r.tables.conduct_rules[0].points,5);
  assert.equal(r.tables.conduct_rules[0].warnings_free,2);
  const writes=r.writes.length;
  const retry=await I.commit({},admin,b);
  assert.deepEqual([retry.created,retry.updated,retry.unchanged],[0,0,1]);
  assert.equal(r.writes.length,writes);
  assert.equal(r.tables.conduct_rules.length,1);
  assert.match(r.tables.conduct_rules[0].code,/^RCI-B-[0-9A-F]{28}$/);
 }finally{r.restore()}
});
test('same-name import is an update, while used conduct rules reject score changes',async()=>{
 const r=rig({conduct_rules:[{id:3,code:'M1',title:'เกณฑ์ทดสอบของโรงเรียน',category:'minor',points:5,warnings_free:2,active:1}]});
 try{
  const seen=await I.preview(r.db,admin,{mode:'behavior',rows:[row('behavior',{points:-5})]});
  assert.equal(seen.items[0].status,'update');
  assert.equal(seen.items[0].target_rule_id,3);
  r.history.conduct_rules=1;
  const bad=await I.preview(r.db,admin,{mode:'behavior',rows:[row('behavior',{points:-10})]});
  assert.match(bad.items[0].error,/ประวัติใช้งาน/);
  await assert.rejects(()=>I.commit({},admin,body('behavior',[row('behavior',{points:-10})])),
   {status:409,code:'conduct_rule_in_use'});
  assert.equal(r.writes.length,0);
  assert.equal(r.tables.conduct_rules[0].points,5);
 }finally{r.restore()}
});
test('negative merit IDs in the existing-rules sheet can update active flag but not used values',async()=>{
 const r=rig({merit_rules:[{id:8,code:'G08',title:'เกณฑ์ทดสอบของโรงเรียน',points:5,active:1}]});
 try{
  const b=body('good',[row('good',{rule_id:-8,active:0})]);
  const changed=await I.commit({},admin,b);
  assert.equal(changed.updated,1);
  assert.equal(r.tables.merit_rules[0].active,0);
  r.history.merit_rules=1;
  await assert.rejects(()=>I.commit({},admin,body('good',[row('good',{rule_id:-8,points:10})])),
   {code:'merit_rule_has_history'});
  assert.equal(r.tables.merit_rules[0].points,5);
 }finally{r.restore()}
});
test('adjustment criteria only allow positive 1–50, and preserve awarded history',async()=>{
 const r=rig({adjustment_rules:[{id:4,code:'A04',title:'เกณฑ์ทดสอบของโรงเรียน',points:5,active:1}]});
 try{
  assert.throws(()=>I.normalizeRow(row('adjustment',{points:51}),'adjustment'),{code:'invalid_criteria_points'});
  r.history.adjustment_rules=1;
  await assert.rejects(()=>I.commit({},admin,body('adjustment',[row('adjustment',{rule_id:4,points:6})])),
   {code:'adjustment_rule_has_history'});
  assert.equal(r.writes.length,0);
  const result=await I.commit({},admin,body('adjustment',[row('adjustment',{rule_id:4,active:0})]));
  assert.equal(result.updated,1);
  assert.equal(r.tables.adjustment_rules[0].active,0);
 }finally{r.restore()}
});
test('all import routes reject unprivileged roles and invalid rows before writing',async()=>{
 const r=rig();
 try{
  for(const role of ['teacher','student','guardian']){
   await assert.rejects(()=>I.preview(r.db,{id:99,role},{mode:'behavior',rows:[row()]}),{status:403});
   await assert.rejects(()=>I.commit({},{id:99,role},body('behavior')),{status:403});
  }
  for(const b of [
   {mode:'invalid',rows:[row()]},
   {mode:'behavior',rows:[row('behavior',{category:'good'})]},
   {mode:'good',rows:[row('good',{points:-5})]},
   {mode:'behavior',rows:[row(),row('behavior',{row_no:3})]},
   {mode:'good',rows:[row('good')],import_id:'invalid'}
  ])await assert.rejects(()=>I.commit({},admin,b),{status:400});
  assert.equal(r.writes.length,0);
 }finally{r.restore()}
});
test('source contracts connect XLSX import buttons, templates, the API bridge and router',()=>{
 const root=path.resolve(__dirname,'..');
 const source=p=>fs.readFileSync(path.join(root,p),'utf8');
 const s=source('src/server.cjs'),bridge=source('src/legacy-compat-preview.js');
 const adapter=require('../src/rd-care-criteria-import-ui.cjs');
 const excel=adapter.patch('criteria-excel-import.js',source('legacy-original-web/criteria-excel-import.js'));
 const template=adapter.patch('template-xlsx.js',source('legacy-original-web/template-xlsx.js'));
 const originalAffairs=source('legacy-original-web/student-affairs.js');
 const affairs=adapter.patch('student-affairs.js',originalAffairs.replace('${criteria.markup(kind)}',''));
 assert.match(s,/legacy-criteria-import-live\.cjs/);
 assert.match(s,/legacy-preview\/affairs\/behavior\/rules\/import\/commit/);
 assert.match(bridge,/affairs\/behavior\/rules\/import\/preview/);
 assert.match(bridge,/affairs\/behavior\/rules\/import\/commit/);
 assert.match(excel,/adjustment:\{filename:/);
 assert.match(excel,/parseCriteriaExcelRows/);
 assert.match(excel,/readXlsxRows/);
 assert.match(affairs,/criteria\.bind\(kind,isAdjustment\?/);
 assert.match(template,/criteria-adjustment/);
 assert.match(template,/RD_CONNECT_Adjustment_Criteria_Template\.xlsx/);
});
