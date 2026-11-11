'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/service.cjs'),Affairs=require('../src/legacy-affairs-live.cjs');
const affairs={id:8,role:'affairs'},teacher={id:9,role:'teacher'};
function fixture(){
 const queries=[];
 const db={
  async beginTransaction(){queries.push({op:'BEGIN'})},
  async commit(){queries.push({op:'COMMIT'})},
  async rollback(){queries.push({op:'ROLLBACK'})},
  release(){},
  async execute(sql,args=[]){
   queries.push({sql,args});
   if(sql.includes('SELECT 1 AS ok FROM classroom_advisors')){
    return [String(args[0])==='11'&&String(args[1])==='8'?[{ok:1}]:[]];
   }
   if(sql.includes('SELECT 1 AS ok FROM timetables')){
    return [String(args[0])==='22'&&String(args[1])==='9'?[{ok:1}]:[]];
   }
   if(sql==='SELECT id FROM students WHERE id=? AND active=1'){
    return [String(args[0])==='55'?[{id:55}]:[]];
   }
   if(sql.includes('SELECT id FROM accounts')&&sql.includes("role IN ('teacher','affairs')")){
    return [[{id:Number(args[0])}]];
   }
   if(sql.startsWith('INSERT INTO app_settings')||sql.startsWith('INSERT INTO audit_logs')){
    return [{affectedRows:1}];
   }
   if(sql.includes('SELECT')&&sql.includes('FROM classrooms'))return [[]];
   throw Error('unexpected_sql: '+sql);
  }
 };
 return {db,queries,pool:{async getConnection(){return db}}};
}
test('Student Affairs staff retain schoolwide read while daily writes still require an assigned advisory room',async()=>{
 const {db,queries}=fixture();
 assert.equal(await S.teacherRoom(db,affairs,22,'read'),true);
 assert.equal(await S.teacherRoom(db,affairs,11,'daily'),true);
 await assert.rejects(()=>S.teacherRoom(db,affairs,22,'daily'),
  {status:403,code:'not_assigned'});
 assert.equal(queries.filter(q=>q.sql?.includes('FROM classroom_advisors')).length,2);
});
test('ordinary teachers can read timetable rooms but cannot mark non-advisory daily attendance',async()=>{
 const {db}=fixture();
 assert.equal(await S.teacherRoom(db,teacher,22,'read'),true);
 await assert.rejects(()=>S.teacherRoom(db,teacher,22,'daily'),
  {status:403,code:'not_assigned'});
 await assert.rejects(()=>S.teacherRoom(db,{id:33,role:'guardian'},22,'read'),
  {status:403,code:'forbidden'});
});
test('grade-head designation can reference Student Affairs staff without replacing login role or granting write scope',async()=>{
 const {db,pool,queries}=fixture();
 const saved=await Affairs.setHead(pool,affairs,{grade:3,teacher_user_id:8});
 assert.deepEqual(saved,{ok:true,grade:3,teacher_user_id:'8'});
 const write=queries.find(q=>q.sql?.startsWith('INSERT INTO app_settings'));
 assert.deepEqual(write.args,['school_grade_head_3','8']);
 assert.equal(queries.some(q=>/UPDATE accounts SET role/i.test(q.sql||'')),false);
 assert.ok(queries.some(q=>q.op==='COMMIT'));
 await assert.rejects(()=>S.teacherRoom(db,affairs,22,'daily'),
  {status:403,code:'not_assigned'});
});

test('teacher and Student Affairs staff can award schoolwide scores without gaining daily attendance rights',async()=>{
 const {db}=fixture();
 assert.equal(await S.scoreStudentAllowed(db,teacher,55),true);
 assert.equal(await S.scoreStudentAllowed(db,affairs,55),true);
 assert.equal(await S.scoreStudentAllowed(db,teacher,56),false);
 for(const user of [{id:14,role:'guardian'},{id:17,role:'student'}])
  await assert.rejects(()=>S.scoreStudentAllowed(db,user,55),{status:403,code:'forbidden'});
 await assert.rejects(()=>S.teacherRoom(db,affairs,22,'daily'),
  {status:403,code:'not_assigned'});
 await assert.rejects(()=>S.teacherRoom(db,teacher,22,'daily'),
  {status:403,code:'not_assigned'});
 assert.equal(await S.teacherRoom(db,affairs,11,'daily'),true);
});

test('served admin teacher selectors display names without exposing username suffixes',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const UI=require('../src/legacy-live-ui.cjs');
 const raw=fs.readFileSync(path.join(__dirname,'../legacy-original-web/admin-settings.js'),'utf8');
 assert.equal(raw.split('${safe(u.display_name)} (@${safe(u.username)})').length-1,2,
  'original menu has two dropdowns to adapt');
 const served=UI.cleanLiveUi('admin-settings.js',raw);
 assert.notEqual(served,raw);
 assert.equal(served.includes('${safe(u.display_name)} (@${safe(u.username)})'),false);
 assert.equal(served.split('${safe(u.display_name)}').length>=3,true);
 assert.ok(served.includes('${u.id}'),'staff options must still submit account IDs');
 assert.ok(served.includes("${u.role==='staff'"),'staff duties remain labeled');
 assert.equal(served.includes('staffPasswordLabel'),true,
  'manual account form should remain intact');
});
