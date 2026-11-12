'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const Policy=require('../src/legacy-conduct-policy-live.cjs');
const Score=require('../src/legacy-score-bulk.cjs'),{preview}=require('../src/legacy-preview.cjs'),
 {config}=require('../src/server.cjs');
const admin={id:1,role:'admin'},affairs={id:2,role:'affairs'},teacher={id:3,role:'teacher'};
function rig(rule=null,used=0){
 const calls=[],data={rule,used,changes:0,commits:0,rollbacks:0};
 const db={
  async beginTransaction(){calls.push(['BEGIN'])},
  async commit(){data.commits++;calls.push(['COMMIT'])},
  async rollback(){data.rollbacks++;calls.push(['ROLLBACK'])},
  release(){},
  async execute(sql,args=[]){
   calls.push([sql,args]);
   if(sql.includes('FROM conduct_rules WHERE id='))return [data.rule?[{...data.rule}]:[]];
   if(sql.includes('COUNT(*) AS total FROM behavior_incidents'))return [[{total:data.used}]];
   if(sql.startsWith('INSERT INTO conduct_rules')){data.changes++;return [{insertId:42}]}
   if(sql.startsWith('UPDATE conduct_rules')){data.changes++;return [{affectedRows:1}]}
   if(sql.startsWith('SELECT id,code,title,category,points,warnings_free,active FROM conduct_rules ORDER BY'))return [[
    {id:5,code:'BH005',title:'ความผิดเล็กน้อย',category:'minor',points:5,warnings_free:2,active:0}
   ]];
   if(sql.includes("TABLE_NAME IN ('merit_rules','score_bulk_requests','merit_awards')"))return [[
    {TABLE_NAME:'merit_rules'},{TABLE_NAME:'score_bulk_requests'},{TABLE_NAME:'merit_awards'}]];
   if(sql.startsWith('SELECT id,code,title,points,active FROM merit_rules'))return [[
    {id:2,code:'GOOD02',title:'ความดี',points:8,active:1}]];
   if(sql.startsWith('SELECT id,code,title,category,points,warnings_free FROM conduct_rules WHERE active=1'))return [[
    {id:5,code:'BH005',title:'ความผิดเล็กน้อย',category:'minor',points:5,warnings_free:2}
   ]];
   if(sql.startsWith('SELECT id,code,title,points FROM merit_rules WHERE active=1'))return [[
    {id:2,code:'GOOD02',title:'ความดี',points:8}]];
   return [[]];
  }
 };
 return {pool:{getConnection:async()=>db},db,calls,data};
}
function body(category='minor',id=null){
 return {...(id?{id}:{}),name:'เกณฑ์ความผิดของโรงเรียน',
  category,points:-7,active:true};
}
test('conduct labels retain minus sign for UI, but MariaDB points are positive',async()=>{
 const r=rig(),p=Policy.project({id:8,code:'TEST',title:'ทดสอบ',category:'minor',
  points:7,warnings_free:2,active:1});
 assert.equal(p.points,-7);assert.equal(p.warnings_free,2);
 const b=await Score.rules(r.db,teacher);
 assert.equal(b.items[0].points,-5);
 assert.equal(b.items[1].points,8);
 assert.equal(b.items[1].category,'good');
});
test('every category has fixed warning counts and creates only a new rule, never student scores',async()=>{
 for(const [category,warnings] of [['minor',2],['moderate',1],
   ['serious',0],['very_serious',0]]){
  const r=rig();
  const save=await Policy.save(r.pool,affairs,body(category));
  assert.equal(save.id,42);assert.equal(r.data.commits,1);
  const insert=r.calls.find(x=>x[0].startsWith('INSERT INTO conduct_rules'));
  assert.equal(insert[1][2],category);
  assert.equal(insert[1][3],7);
  assert.equal(insert[1][4],warnings);
  assert.match(insert[1][0],/^RD-BH-[A-F0-9]{16}$/);
  assert.equal(r.calls.some(x=>/INSERT INTO (score_entries|behavior_incidents)/.test(x[0])),false);
  assert.ok(r.calls.some(x=>x[0].includes('INSERT INTO audit_logs')));
 }
});
test('updates warn policy but rejects any category/points alteration after historical incidents',async()=>{
 const old={id:5,code:'BH005',title:'เดิม',category:'minor',points:7,warnings_free:2,active:1};
 const used=rig(old,3);
 const rename=await Policy.save(used.pool,admin,{...body('minor',5),name:'เปลี่ยนคำอธิบาย'});
 assert.equal(rename.updated,true);
 const row=used.calls.find(x=>x[0].startsWith('UPDATE conduct_rules'));
 assert.deepEqual(row[1].slice(1,5),['minor',7,2,1]);
 const forbidden=rig(old,3);
 await assert.rejects(()=>Policy.save(forbidden.pool,admin,{...body('minor',5),points:-9}),
  {code:'conduct_rule_in_use'});
 assert.equal(forbidden.data.rollbacks,1);
 assert.equal(forbidden.data.changes,0);
 const beforeUse=rig(old,0);
 await Policy.save(beforeUse.pool,admin,{...body('moderate',5),points:-9});
 assert.equal(beforeUse.calls.find(x=>x[0].startsWith('UPDATE conduct_rules'))[1][3],1);
});
test('suspending a rule never deletes student history and cannot edit an automatic rule',async()=>{
 const old={id:5,code:'BH005',title:'เดิม',category:'minor',points:7,warnings_free:2,active:1};
 const r=rig(old,7);
 const result=await Policy.suspend(r.pool,admin,{id:5});
 assert.equal(result.history_retained,true);
 assert.ok(r.calls.some(x=>x[0].startsWith('UPDATE conduct_rules SET active=0')));
 assert.equal(r.calls.some(x=>/DELETE FROM|UPDATE behavior_incidents|UPDATE score_entries/.test(x[0])),false);
 await assert.rejects(()=>Policy.suspend(rig({...old,code:'TRUANCY'}).pool,admin,{id:5}),
  {code:'automatic_rule_locked'});
});
test('regular teachers and portal users cannot manage schoolwide misconduct criteria',async()=>{
 const invalid=[teacher,{role:'student',id:11},{role:'guardian',id:12}];
 for(const user of invalid){
  await assert.rejects(()=>Policy.save(null,user,body()),{code:'forbidden'});
  await assert.rejects(()=>Policy.suspend(null,user,{id:5}),{code:'forbidden'});
  await assert.rejects(()=>Policy.catalog({},user),{code:'forbidden'});
 }
 await assert.rejects(()=>Policy.save(null,admin,{...body(),points:5}),{code:'invalid_conduct_points'});
 await assert.rejects(()=>Policy.save(null,admin,{...body(),active:'yes'}),{code:'invalid_rule_active'});
 await assert.rejects(()=>Policy.save(null,admin,{...body(),category:'good'}),{code:'invalid_rule_category'});
});
test('school affairs catalog includes inactive conduct criteria and good rules without modifying them',async()=>{
 const r=rig();
 const view=await Policy.catalog(r.db,affairs);
 assert.equal(view.items[0].active,0);
 assert.equal(view.items[0].warnings_free,2);
 assert.equal(view.items[0].points,-5);
 assert.equal(view.items[1].category,'good');
 assert.equal(view.items[1].id,-2);
 assert.equal(view.merit_available,true);
 assert.ok(r.calls.every(([sql])=>sql.startsWith('SELECT')));
});
function served(name){
 const result={};
 preview({method:'GET'},{writeHead(code){result.code=code},end(data){result.content=String(data)}},
  {pathname:'/original-ui/'+name},
  config({RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_SECRET:'x'.repeat(64),
   RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
   RD_OPERATION_MODE:'live',RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'}),
  ()=>({'Content-Security-Policy':"script-src 'self'"}),()=>{throw Error('no fallthrough')});
 assert.equal(result.code,200);
 return result.content;
}
test('original student affairs workbench keeps protected manual editor and validated Excel import',()=>{
 const html=served('student-affairs.js');
 assert.match(html,/กติกาการตักเตือน: เล็กน้อยเตือน 2 ครั้ง/);
 assert.match(html,/\$\{criteria\.markup\(kind\)\}/);
 assert.match(html,/criteria\.bind\(kind,isAdjustment\?state\.adjustmentRules:state\.rules/);
 assert.doesNotMatch(html,/isGood\|\|isAdjustment\?'hidden':''/);
 assert.match(html,/id="affairsRuleForm" class="stack"/);
 assert.match(html,/isGood\?'\/api\/affairs\/behavior\/merit-rules'/);
 assert.doesNotMatch(html,/if\(isGood\|\|isAdjustment\)target\.querySelectorAll/);
 assert.match(html,/kind==='good'\?'\/api\/affairs\/behavior\/merit-rules\/delete'/);
 assert.match(html,/async function rules/);
 assert.match(fs.readFileSync(path.join(__dirname,'../legacy-original-web/student-affairs.js'),'utf8'),
  /\$\{criteria\.markup\(kind\)\}/);
});
test('original UI route forwards create, update, and soft archive through session CSRF and admin gate',()=>{
 const bridge=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 assert.match(bridge,/legacy-preview\/score\/conduct-policy/);
 assert.match(bridge,/staffRole\)\)return problem\('affairs_only',403\)/);
 assert.match(server,/LegacyConduct\.save\(p,u,body\)/);
 assert.match(server,/LegacyConduct\.suspend\(p,u,body\)/);
 assert.match(server,/!writeEnabled\(cfg,'admin'\)/);
 assert.match(server,/LegacyConduct\.catalog\(db,u\)/);
});

test('served live UI warns about missing score tables and never edits the archive',()=>{
 const ui=served('student-affairs.js');
 assert.match(ui,/adjustments\.available===false/);
 assert.match(ui,/data\.merit_available===false/);
 assert.match(ui,/disabled title="ระบบเกณฑ์คะแนนยังไม่พร้อม"/);
 assert.match(ui,/missing_tables/);
 const bridge=served('compat-preview.js');
 assert.match(bridge,/ยังไม่มีตารางระบบคะแนน\/ปรับพฤติกรรมที่จำเป็น/);
 assert.doesNotMatch(bridge,/ยังไม่สามารถบันทึกการปรับพฤติกรรมได้ กรุณาติดต่อผู้ดูแลระบบ/);
});

test('policy catalog read endpoints expose write readiness flags without enabling mutation',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 assert.match(source,/merit_write_enabled:writeEnabled\(cfg,'score'\)/);
 assert.match(source,/write_enabled:writeEnabled\(cfg,'adjust'\)/);
 const ui=served('student-affairs.js');
 assert.match(ui,/adjustments\.write_enabled===false/);
 assert.match(ui,/data\.merit_write_enabled===false/);
});
