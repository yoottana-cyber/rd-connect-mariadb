'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/rd-care-dmc-updates.cjs'),'utf8');
const env={RD_APP_SECRET:'synthetic-only-key-'.repeat(5)};
const id='1231231231231',studentNo='STU00001';
const before={prefix:'เด็กชาย',given_name:'ตัวอย่าง',surname:'ทดสอบ',birth_date:'2013-01-01',house_no:'1'};
const sample=(profile=before)=>({student_no:studentNo,national_id:id,profile});
function fixture(snapshot=before){
 const history=snapshot?{id:10,profile_json:JSON.stringify(snapshot),national_id_enc:'cipher:'+id}:null;
 const state={history,run:null,revisions:[],writes:[],logs:[]};
 const C={err:(status,code)=>Object.assign(new Error(code),{status}),
  id:v=>Number(v)};
 const fields=['prefix','given_name','surname','birth_date','house_no'];
 const Dmc={
  FIELDS:fields,period:(academic_year,semester)=>({year:Number(academic_year),semester:Number(semester)}),
  schoolNo:v=>String(v),nationalId:v=>String(v),
  profile:v=>Object.fromEntries(fields.map(k=>[k,String(v[k]||'')])),
  schemaStatus:async()=>({installed:true}),
  decryptNationalId:value=>value?String(value).replace(/^cipher:/,''):'',
  encryptNationalId:value=>'cipher:'+value,
  allowed:async()=>true
 };
 const fullSchema={
  student_dmc_import_runs:['id','academic_year','semester','source_name','created_by','started_at','completed_at'],
  student_dmc_revisions:['id','run_id','student_id','academic_year','semester','action','before_profile_json','after_profile_json',
   'before_national_id_enc','after_national_id_enc','changed_fields_json','reason','actor_id','created_at']
 };
 const D={
  rows:async(_db,sql,args)=>{
   if(sql.includes('information_schema.columns'))
    return Object.entries(fullSchema).flatMap(([table_name,columns])=>columns.map(column_name=>({table_name,column_name})));
   if(sql.includes('FROM students s LEFT JOIN student_dmc_history h'))
    return args.slice(2).includes(studentNo)?
     [{id:42,student_no:studentNo,full_name:'เด็กชาย ตัวอย่าง ทดสอบ',
       history_id:state.history?.id??null,
       profile_json:state.history?.profile_json||null,
       national_id_enc:state.history?.national_id_enc||null}]:[];
   if(sql.includes('FROM student_dmc_import_runs r'))return [];
   return [];
  },
  one:async(_db,sql,args)=>{
   if(sql.includes('FROM student_dmc_import_runs WHERE id=? FOR UPDATE'))return state.run;
   if(sql.includes('FROM student_dmc_import_runs WHERE id=?'))return state.run;
   if(sql.includes('FROM student_dmc_revisions WHERE run_id=?'))return state.revisions.find(x=>x.run_id===args[0]&&x.student_id===args[1])||null;
   if(sql.includes('FROM student_dmc_revisions v JOIN students s'))
    return {...state.revisions.find(x=>x.id===args[0]),student_no:studentNo};
   if(sql.includes('FROM student_dmc_revisions WHERE student_id=?'))
    return state.revisions.at(-1)||null;
   if(sql.includes('FROM student_dmc_history WHERE student_id=?'))
    return state.history;
   return null;
  },
  tx:async(pool,fn)=>fn(db),log:async(_db,actor,action)=>state.logs.push({actor,action})
 };
 const S={admin:u=>{if(u.role!=='admin')throw C.err(403,'forbidden')},
  deny:(roles,u)=>{if(!roles.includes(u.role))throw C.err(403,'forbidden')}};
 const db={query:async()=>{},execute:async(sql,args)=>{
  state.writes.push({sql,args});
  if(sql.startsWith('INSERT INTO student_dmc_import_runs')){
   state.run={id:11,academic_year:args[0],semester:args[1],created_by:args[3],completed_at:null};
   return [{insertId:11}];
  }
  if(sql.startsWith('UPDATE student_dmc_import_runs'))state.run.completed_at='2026-11-15';
  if(sql.startsWith('UPDATE student_dmc_history')){
   state.history={id:10,profile_json:args[0],national_id_enc:args[1]};
  }
  if(sql.startsWith('INSERT INTO student_dmc_history')){
   state.history={id:10,profile_json:args[3],national_id_enc:args[4]};return [{insertId:10}];
  }
  if(sql.startsWith('DELETE FROM student_dmc_history'))state.history=null;
  if(sql.startsWith('INSERT INTO student_dmc_revisions')){
   const isRestore=sql.includes('VALUES(NULL,');
   const [run_id,student_id,academic_year,semester,action,before_profile_json,after_profile_json,
    before_national_id_enc,after_national_id_enc,changed_fields_json,reason,actor_id]=
    isRestore?[null,...args]:[...args.slice(0,10),null,args[10]];
   state.revisions.push({
    id:100+state.revisions.length,run_id,student_id,academic_year,semester,action,
    before_profile_json,after_profile_json,before_national_id_enc,
    after_national_id_enc,changed_fields_json,reason,actor_id
   });
  }
  return [{affectedRows:1}];
 }};
 const mod={exports:{}};
 new Function('require','module','exports',source)(
  n=>n==='node:crypto'?crypto:n==='./core.cjs'?C:n==='./database.cjs'?D:
   n==='./service.cjs'?S:n==='./rd-care-dmc-history.cjs'?Dmc:
   (()=>{throw Error('unexpected module '+n)})(),mod,mod.exports);
 return {api:mod.exports,state,db};
}
const admin={role:'admin',id:7},advisor={role:'teacher',id:55};
const request=(rows)=>({academic_year:2569,semester:2,rows});
test('DMC compare separates unchanged, changed, flagged and missing without leaking national IDs',async()=>{
 const f=fixture();
 const old=await f.api.compare(f.db,admin,request([sample()]),env);
 assert.equal(old.items[0].status,'unchanged');
 assert.equal(old.items[0].review_required,false);
 assert.ok(!JSON.stringify(old).includes(id));
 const changed=await f.api.compare(f.db,admin,request([sample({...before,house_no:'2'})]),env);
 assert.equal(changed.items[0].status,'changed');
 assert.deepEqual(changed.items[0].changed_fields,['house_no']);
 assert.deepEqual(changed.items[0].diff,[{field:'house_no',before:'1',after:'2'}]);
 const risky=await f.api.compare(f.db,admin,request([sample({...before,birth_date:'2014-01-01'})]),env);
 assert.equal(risky.items[0].status,'review');
 assert.equal(risky.items[0].review_required,true);
 const missing=await f.api.compare(f.db,admin,request([{...sample(),student_no:'STU0999'}]),env);
 assert.equal(missing.items[0].status,'missing');
 await assert.rejects(()=>f.api.compare(f.db,advisor,request([sample()]),env),/forbidden/);
});
test('only approved, non-stale DMC changes create a revision; unchanged rows do not write',async()=>{
 const f=fixture();
 const run=await f.api.begin(f.db,admin,{academic_year:2569,semester:2,source_name:'dmc.xlsx'});
 const unchanged=(await f.api.compare(f.db,admin,request([sample()]),env)).items[0];
 let out=await f.api.apply(f.db,admin,{...request([{...sample(),expected:unchanged.expected}]),run_id:run.run_id},env);
 assert.equal(out.updated.length,0);assert.equal(out.skipped[0].reason,'unchanged');
 const risk=sample({...before,birth_date:'2014-01-01'});
 const compare=(await f.api.compare(f.db,admin,request([risk]),env)).items[0];
 out=await f.api.apply(f.db,admin,{...request([{...risk,expected:compare.expected}]),run_id:run.run_id},env);
 assert.equal(out.updated.length,0);assert.equal(out.review.length,1);
 await assert.rejects(()=>f.api.apply(f.db,admin,{...request([{
  ...risk,expected:'f'.repeat(64),approve_risky:true}]),run_id:run.run_id},env),/dmc_preview_stale/);
 out=await f.api.apply(f.db,admin,{...request([{
  ...risk,expected:compare.expected,approve_risky:true}]),run_id:run.run_id},env);
 assert.equal(out.updated.length,1);
 assert.equal(f.state.revisions.length,1);
 assert.equal(f.state.revisions[0].before_profile_json,JSON.stringify(before));
 assert.equal(f.state.revisions[0].after_national_id_enc,'cipher:'+id);
 assert.equal(f.state.writes.filter(x=>/^(INSERT INTO|UPDATE) students\b/.test(x.sql)).length,0);
 const again=await f.api.apply(f.db,admin,{...request([{
  ...risk,expected:compare.expected,approve_risky:true}]),run_id:run.run_id},env);
 assert.equal(again.skipped[0].reason,'already_processed');
 await f.api.finish(f.db,admin,run.run_id);
 await assert.rejects(()=>f.api.apply(f.db,admin,{...request([{
  ...risk,expected:compare.expected,approve_risky:true}]),run_id:run.run_id},env),/dmc_run_completed/);
});
test('revert restores previous DMC snapshot and retains an immutable revert entry',async()=>{
 const f=fixture(),run=await f.api.begin(f.db,admin,{academic_year:2569,semester:2,source_name:'dmc.xlsx'});
 const next=sample({...before,house_no:'2'});
 const cmp=(await f.api.compare(f.db,admin,request([next]),env)).items[0];
 await f.api.apply(f.db,admin,{...request([{...next,expected:cmp.expected}]),run_id:run.run_id},env);
 const result=await f.api.restore(f.db,admin,{revision_id:100,confirm:studentNo,reason:'คืนค่าจากไฟล์ผิดฉบับ'});
 assert.equal(result.ok,true);
 assert.equal(f.state.history.profile_json,JSON.stringify(before));
 assert.equal(f.state.revisions.length,2);
 assert.equal(f.state.revisions[1].action,'restore');
 assert.equal(f.state.revisions[1].reason,'คืนค่าจากไฟล์ผิดฉบับ');
 await assert.rejects(()=>f.api.restore(f.db,admin,{revision_id:100,confirm:studentNo,reason:'คืนค่าซ้ำอีกครั้ง'}),/dmc_restore_not_latest/);
 await assert.rejects(()=>f.api.restore(f.db,advisor,{revision_id:101,confirm:studentNo,reason:'ไม่ได้รับอนุญาต'}),/forbidden/);
});
test('the production API blocks the old overwrite endpoint and keeps the new bridge allowlisted',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const shim=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 assert.match(server,/dmc_use_verified_import/);
 for(const route of ['compare','begin','apply','finish','restore','revision-install'])
  assert.ok(server.includes("'/api/student-history/"+route+"'"));
 for(const route of ['student-history/compare','student-history/apply','student-history/restore'])
  assert.ok(shim.includes("'"+route+"'"));
});
