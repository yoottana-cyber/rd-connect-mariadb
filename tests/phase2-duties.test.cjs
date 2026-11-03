'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module'),fs=require('node:fs');
const old=Module._load;Module._load=function(request,parent,main){if(request==='mysql2/promise')return {createPool(){throw Error('offline_test_only')}};return old.apply(this,arguments)};
const R=require('../src/staff-duties.cjs'),P=require('../scripts/phase2-migrate.cjs'),A=require('../src/attendance-monitor.cjs'),CR=require('../scripts/attendance-reminder-cron.cjs');Module._load=old;
const admin={id:1,role:'admin'},teacher={id:7,role:'teacher',affairs_duty:false,head_grades:[2]},affairs={id:8,role:'affairs'};
const stub=handler=>{const log=[];return {log,async execute(sql,args=[]){log.push({sql,args});return [await handler(sql,args)]}}};
function pMock(handler){const events=[];const db={async beginTransaction(){events.push('BEGIN')},async commit(){events.push('COMMIT')},async rollback(){events.push('ROLLBACK')},release(){events.push('RELEASE')},async execute(sql,args=[]){events.push({sql,args});return [await handler(sql,args)]}};return {events,db,async getConnection(){return db}}}
test('roles remain separate: teacher may gain affairs duty while remaining teacher',()=>{
 assert.equal(R.isAffairs(teacher),false);assert.equal(R.isAffairs({...teacher,affairs_duty:true}),true);
 assert.equal(R.isAffairs(affairs),true);assert.equal(R.isAffairs(admin),true);
 assert.equal(R.isAffairs({role:'student',affairs_duty:true}),false);assert.equal(R.isAffairs({role:'guardian',affairs_duty:true}),false);
});
test('heads have no implicit affairs access',()=>assert.equal(R.isAffairs({...teacher,head_grades:[1,2,3]}),false));
test('teachers and guardians cannot assign duties',async()=>{
 const p=pMock(()=>{throw Error('db_should_not_be_called')});
 for(const u of [teacher,{id:11,role:'guardian'},{id:12,role:'student'}]){
  await assert.rejects(()=>R.grantAffairs(p,u,{account_id:7,enabled:true}),/admin_required/);
  await assert.rejects(()=>R.assignHead(p,u,{grade:2,account_id:7}),/admin_required/);
  await assert.rejects(()=>R.inventory(p.db,u),/admin_required/);
 }
 assert.equal(p.events.length,0);
});
test('invalid grade and boolean are rejected with zero writes',async()=>{
 const p=pMock(()=>{throw Error('must_not_query')});
 await assert.rejects(()=>R.assignHead(p,admin,{grade:7,account_id:7}),/invalid_grade/);
 await assert.rejects(()=>R.assignHead(p,admin,{grade:'2 OR 1=1',account_id:7}),/invalid_grade/);
 await assert.rejects(()=>R.grantAffairs(p,admin,{account_id:7,enabled:'true'}),/enabled_boolean_required/);
 assert.equal(p.events.length,0);
});
test('head sees assigned grade aggregates but cannot query unassigned grade',async()=>{
 const db=stub(()=>[{id:1,label:'ม.2/1',total:30,checked:29,present:28,absent:1,leave_count:0,late:0}]);
 const x=await R.gradeReport(db,teacher,{grade:2,date:'2026-11-03'});assert.equal(x.grade,2);assert.equal(x.items.length,1);
 assert.deepEqual(db.log[0].args,['2026-11-03',2]);assert.match(db.log[0].sql,/c.grade=\?/);
 await assert.rejects(()=>R.gradeReport(db,teacher,{grade:3,date:'2026-11-03'}),/grade_not_assigned/);
 await assert.rejects(()=>R.gradeReport(db,{role:'guardian'},{grade:2,date:'2026-11-03'}),/forbidden/);
 assert.equal(db.log.length,1);
});
test('ownDuties asks database each time; never stores stale permission in cookie',async()=>{
 let assigned=false;const db=stub(sql=>sql.includes('staff_affairs_assignments')?(assigned?[{account_id:7}]:[]):[{grade:2}]);
 let x=await R.ownDuties(db,teacher);assert.equal(x.affairs_duty,false);
 assigned=true;x=await R.ownDuties(db,teacher);assert.equal(x.affairs_duty,true);assert.deepEqual(x.head_grades,[2]);
 assigned=false;x=await R.ownDuties(db,teacher);assert.equal(x.affairs_duty,false);
 assert.equal(db.log.length,6);
});
test('approved teacher duty grant writes transaction and audit without changing primary role',async()=>{
 const p=pMock(sql=>sql.includes('SELECT id,role,active')?[{id:7,role:'teacher',active:1}]:[{insertId:1}]);
 const res=await R.grantAffairs(p,admin,{account_id:7,enabled:true});assert.equal(res.ok,true);
 assert.ok(p.events.includes('BEGIN'));assert.ok(p.events.includes('COMMIT'));
 assert.equal(p.events.some(x=>x.sql?.includes('UPDATE accounts SET role')),false);
 assert.ok(p.events.some(x=>x.sql?.startsWith('INSERT INTO staff_affairs_assignments')));
 assert.ok(p.events.some(x=>x.sql?.includes('affairs_duty_granted'))===false); // SQL is parametrized
 assert.ok(p.events.some(x=>x.args?.includes('affairs_duty_granted')));
});
test('cannot grant teacher duty to inactive, student, or guardian accounts',async()=>{
 for(const role of ['student','guardian','teacher']){
  const p=pMock(sql=>sql.includes('SELECT id,role,active')?[{id:7,role,active:role==='teacher'?0:1}]:[]);
  await assert.rejects(()=>R.grantAffairs(p,admin,{account_id:7,enabled:true}),/active_teacher_required/);
  assert.ok(p.events.includes('ROLLBACK'));
 }
});
test('grade head assignment locks classroom row and refuses inactive person',async()=>{
 const p=pMock(sql=>sql.includes('FROM classrooms')?[{id:1}]:sql.includes('FROM accounts')?[{id:7,role:'teacher',active:0}]:[]);
 await assert.rejects(()=>R.assignHead(p,admin,{grade:2,account_id:7}),/active_teacher_required/);
 assert.ok(p.events.includes('ROLLBACK'));
 assert.equal(p.events.some(x=>x.sql?.startsWith('INSERT INTO grade_level_heads')),false);
});
test('phase2 migration has four add-only tables and exactly seven foreign keys',()=>{
 assert.equal(P.TABLES.length,4);assert.equal(P.STATEMENTS.length,4);
 assert.equal((P.SQL.match(/FOREIGN KEY\s*\(/g)||[]).length,7);
 assert.equal(P.STATEMENTS.every(x=>/ENGINE=InnoDB/.test(x)),true);
 assert.doesNotMatch(P.SQL,/\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b/);
});
test('migration guard checks exact LAB and explicit confirmation',()=>{
 const env={RD_DB_HOST:'localhost',RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_USER:'unit',RD_DB_PASSWORD:'unit'};
 assert.equal(P.guard(env,'--preflight').database,'ratsadaa_rebuild_lab');
 assert.throws(()=>P.guard(env,'--apply'),/explicit_migration_confirmation_required/);
 assert.throws(()=>P.guard({...env,RD_DB_NAME:'ratsadaa_connect_lab',RD_PHASE2_CONFIRM:P.CONFIRM},'--apply'));
 assert.throws(()=>P.guard({...env,RD_DB_NAME:'ratsadaa_prod',RD_PHASE2_CONFIRM:P.CONFIRM},'--apply'));
});
test('migration inventory recognizes only exact baseline or completed expansion',()=>{
 const B=require('../scripts/schema.cjs');const v={tables:B.TABLES,fks:B.FK};
 assert.equal(P.matches(v,false),true);assert.equal(P.matches({...v,tables:[...v.tables,...P.TABLES],fks:v.fks+P.FK},true),true);
 assert.equal(P.matches({...v,tables:[...v.tables,...P.TABLES.slice(0,2)],fks:v.fks+4},true),false);
});
test('cron is opt-in LAB and never enabled with default config',()=>{
 const env={RD_DB_HOST:'localhost',RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_USER:'unit',RD_DB_PASSWORD:'unit'};
 assert.throws(()=>CR.guard(env),/lab_reminder_confirmation_required/);
 assert.throws(()=>CR.guard({...env,RD_DB_NAME:'ratsadaa_prod',RD_REMINDER_CONFIRM:CR.CONFIRM}));
 assert.doesNotThrow(()=>CR.guard({...env,RD_REMINDER_CONFIRM:CR.CONFIRM}));
});
test('frontend includes grade report and affairs monitor nav with allowlisted asset',()=>{
 const app=fs.readFileSync(require.resolve('../public/app.js'),'utf8'),srv=fs.readFileSync(require.resolve('../src/server.cjs'),'utf8');
 assert.match(app,/case 'gradeHead'/);assert.match(app,/case 'affairsMonitor'/);
 assert.match(srv,/school-operations\.js/);assert.match(srv,/phase2_migration_required/);
 assert.match(srv,/\/api\/grade-head\/attendance/);assert.match(srv,/\/api\/affairs\/attendance-remind/);
});
