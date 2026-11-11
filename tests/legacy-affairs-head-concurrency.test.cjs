'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const A=require('../src/legacy-affairs-live.cjs');
const admin={id:1,role:'admin'},affairs={id:2,role:'affairs'},teacher={id:3,role:'teacher'};
function rig(current='8',{duplicate=false}={}){
 const state={head:current,queries:[],commits:0,rollbacks:0,audits:0};
 const db={async beginTransaction(){state.queries.push('BEGIN')},
  async commit(){state.commits++},
  async rollback(){state.rollbacks++},
  release(){},
  async execute(sql,args=[]){
   state.queries.push({sql,args});
   if(sql.startsWith('SELECT id FROM accounts'))return [[{id:Number(args[0])}]];
   if(sql==='SELECT setting_value FROM app_settings WHERE setting_key=? FOR UPDATE')
    return [state.head==null?[]:[{setting_value:state.head}]];
   if(sql.startsWith('UPDATE app_settings SET setting_value=')){
    state.head=String(args[0]);return [{affectedRows:1}];
   }
   if(sql==='INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)'){
    if(duplicate)throw Object.assign(Error('duplicate'),{code:'ER_DUP_ENTRY'});
    state.head=String(args[1]);return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)')){
    state.head=String(args[1]);return [{affectedRows:1}];
   }
   if(sql.startsWith('DELETE FROM app_settings WHERE setting_key=')){
    state.head=null;return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO audit_logs')){state.audits++;return [{affectedRows:1}]}
   throw Error('unexpected SQL '+sql);
  }
 };
 return {state,pool:{async getConnection(){return db}}};
}
test('grade head stale form refuses overwrite and rolls back without audit',async()=>{
 const x=rig('8');
 await assert.rejects(()=>A.setHead(x.pool,affairs,{
  grade:3,teacher_user_id:7,expected_teacher_user_id:6
 }),{status:409,code:'grade_head_changed_reload'});
 assert.equal(x.state.head,'8');
 assert.equal(x.state.commits,0);
 assert.equal(x.state.rollbacks,1);
 assert.equal(x.state.audits,0);
 assert.ok(x.state.queries.some(v=>v.sql?.endsWith('FOR UPDATE')));
});
test('matching grade head baseline allows update and no-op save without extra audit',async()=>{
 const x=rig('8');
 const saved=await A.setHead(x.pool,admin,{grade:3,teacher_user_id:7,
  expected_teacher_user_id:8});
 assert.equal(saved.teacher_user_id,'7');
 assert.equal(x.state.head,'7');
 assert.equal(x.state.audits,1);
 const repeat=await A.setHead(x.pool,admin,{grade:3,teacher_user_id:7,
  expected_teacher_user_id:7});
 assert.equal(repeat.unchanged,true);
 assert.equal(x.state.commits,2);
 assert.equal(x.state.audits,1);
});
test('unassigned head is created with insert not upsert, so first concurrent writer wins',async()=>{
 const x=rig(null);
 await A.setHead(x.pool,affairs,{grade:4,teacher_user_id:7,expected_teacher_user_id:null});
 assert.equal(x.state.head,'7');
 assert.ok(x.state.queries.some(v=>v.sql==='INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)'));
 const raced=rig(null,{duplicate:true});
 await assert.rejects(()=>A.setHead(raced.pool,affairs,{
  grade:4,teacher_user_id:7,expected_teacher_user_id:null
 }),{status:409,code:'grade_head_changed_reload'});
 assert.equal(raced.state.audits,0);
 assert.equal(raced.state.rollbacks,1);
});
test('clearing a grade head verifies the prior appointment, not account role',async()=>{
 const x=rig('8');
 const saved=await A.setHead(x.pool,affairs,{grade:2,teacher_user_id:null,expected_teacher_user_id:8});
 assert.equal(saved.teacher_user_id,null);
 assert.equal(x.state.head,null);
 assert.equal(x.state.audits,1);
 await assert.rejects(()=>A.setHead(null,teacher,{grade:2,teacher_user_id:7,
  expected_teacher_user_id:8}),{status:403});
});
test('head management markup and submission include original ID to prevent stale edits',()=>{
 const LiveUI=require('../src/legacy-live-ui.cjs');
 const source=fs.readFileSync(path.join(__dirname,'../legacy-original-web/affairs-people-table.js'),'utf8');
 const markup=LiveUI.cleanLiveUi('affairs-people-table.js',source);
 const ui=LiveUI.cleanLiveUi('student-affairs.js',
  fs.readFileSync(path.join(__dirname,'../legacy-original-web/student-affairs.js'),'utf8'));
 assert.notEqual(markup,source,'live adapter must leave immutable original untouched');
 const render=new Function(markup.replace(/^export /gm,'')+
  '\nreturn advisorManagementMarkup;')();
 const page=render({teachers:[{id:8,display_name:'ครูฝ่ายกิจการ',username:'affairs8',role:'staff',active:1}],
  heads:[{grade:3,teacher_user_id:8}],rooms:[]}).markup;
 assert.match(page,/data-affairs-head="3" data-expected-head="8"/);
 assert.match(page,/data-affairs-head="4" data-expected-head=""/);
 assert.match(ui,/expected_teacher_user_id:Number\(el\.dataset\.expectedHead\)\|\|null/);
 assert.doesNotMatch(page,/\(@affairs8\)/);
});
