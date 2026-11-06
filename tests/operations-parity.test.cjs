'use strict';
const t=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const old=Module._load;Module._load=function(r,p,m){if(r==='mysql2/promise')return {createPool(){throw Error('offline_only')}};return old.apply(this,arguments)};
const O=require('../src/operations.cjs'),T=require('../src/server.cjs');Module._load=old;
const admin={id:1,role:'admin'},teacher={id:2,role:'teacher'},affairs={id:3,role:'affairs'},guardian={id:4,role:'guardian'};
const mock=(fn)=>({execute:async(sql,params)=>[await fn(sql,params)]});
const pool=(execute)=>{const actions=[];const c={execute:async(sql,args)=>{actions.push({sql,args});return execute(sql,args)},beginTransaction:async()=>actions.push('BEGIN'),commit:async()=>actions.push('COMMIT'),rollback:async()=>actions.push('ROLLBACK'),release:()=>actions.push('RELEASE')};return {getConnection:async()=>c,actions};};

t('roster refuses non-admin, controls page size and parameterizes search',async()=>{
 await assert.rejects(()=>O.roster(mock(()=>[]),teacher,{search:'x'}),/forbidden/);
 await assert.rejects(()=>O.roster(mock(()=>[]),admin,{page_size:10000}),/invalid_pagination/);
 const calls=[];const db=mock((sql,args)=>{calls.push({sql,args});return sql.includes('COUNT(')?[{total:1}]:[{id:5,full_name:'Synthetic'}]});
 const result=await O.roster(db,admin,{search:"x' OR 1=1 --",page:'2',page_size:40,classroom_id:1});
 assert.equal(result.total,1);assert.equal(result.page,2);assert.equal(result.items.length,1);
 assert.equal(calls[1].args[1],"%x' OR 1=1 --%");assert.match(calls[1].sql,/LIMIT \? OFFSET \?/);
});
t('advisor overview renders several advisors from 48 school rooms without duplicating room',async()=>{
 const db=mock(()=>[{classroom_id:1,label:'ม.1/1',teacher_id:3,teacher_name:'A'},{classroom_id:1,label:'ม.1/1',teacher_id:4,teacher_name:'B'},{classroom_id:2,label:'ม.1/2',teacher_id:null,teacher_name:null}]);
 const x=await O.advisorOverview(db,admin);assert.equal(x.items.length,2);assert.equal(x.items[0].advisors.length,2);assert.deepEqual(x.items[1].advisors,[]);
 await assert.rejects(()=>O.advisorOverview(db,teacher),/forbidden/);
});
t('attendance overview teacher is restricted to advisor rooms and aggregates numbers',async()=>{
 const seen=[];const db=mock((sql,args)=>{seen.push([sql,args]);return [{id:1,label:'ม.1/1',total:30,checked:29,present:27,absent:1,leave_count:1,late:0}]});
 const x=await O.attendanceOverview(db,teacher,'2026-11-03');assert.equal(x.items[0].checked,29);
 assert.match(seen[0][0],/EXISTS \(SELECT 1 FROM classroom_advisors/);assert.deepEqual(seen[0][1],['2026-11-03','2']);
 await O.attendanceOverview(db,affairs,'2026-11-03');assert.doesNotMatch(seen[1][0],/EXISTS/);
 await assert.rejects(()=>O.attendanceOverview(db,guardian,'2026-11-03'),/forbidden/);
});
t('admin cannot disable themselves or another administrator',async()=>{
 await assert.rejects(()=>O.accountStatus(null,admin,1,false),/cannot_change_own_account/);
 const db=pool(async(sql)=>sql.includes('SELECT id,role,active')?[[{id:7,role:'admin',active:1}]]:[[]]);
 await assert.rejects(()=>O.accountStatus(db,admin,7,false),/protected_or_missing_account/);
 assert.ok(db.actions.includes('ROLLBACK'));
});
t('disabling teacher removes active sessions and records audit atomically',async()=>{
 const db=pool(async(sql)=>sql.includes('SELECT id,role,active')?[[{id:8,role:'teacher',active:1}]]:[{affectedRows:1}]);
 const x=await O.accountStatus(db,admin,8,false);assert.equal(x.changed,true);
 assert.ok(db.actions.some(y=>y.sql?.includes('DELETE FROM sessions')));assert.ok(db.actions.some(y=>y.sql?.includes('audit_logs')));
 assert.ok(db.actions.includes('COMMIT'));assert.equal(db.actions.includes('ROLLBACK'),false);
});
t('student and guardian portal links cannot cross student rights; revocation requires exact link',async()=>{
 await assert.rejects(()=>O.portalLinkByKey(null,teacher,{student_no:'123',account_username:'guardian1',role:'guardian',operation:'unlink'}),/forbidden/);
 await assert.rejects(()=>O.portalLinkByKey(null,admin,{student_no:'123',account_username:'guardian1',role:'admin',operation:'link'}),/invalid_portal_link_request/);
 const db=pool(async(sql)=>{
  if(sql.includes('SELECT id,active FROM accounts'))return [[{id:6,active:1}]];
  if(sql.includes('SELECT id FROM students'))return [[{id:31}]];
  if(sql.includes('guardian_student_links WHERE guardian_id'))return [[{existing:1}]];
  return [{affectedRows:1}];
 });
 const x=await O.portalLinkByKey(db,admin,{student_no:'123',account_username:'guardian1',role:'guardian',operation:'unlink'});
 assert.equal(x.ok,true);assert.ok(db.actions.some(y=>y.sql?.includes('DELETE FROM guardian_student_links')));assert.ok(db.actions.includes('COMMIT'));
});
t('new UI route is explicitly allowed and legacy D1 is absent',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const page=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
 const script=fs.readFileSync(path.join(__dirname,'../public/parity.js'),'utf8');
 assert.match(server,/\/'\/parity\.js\'|'\/parity\.js'/);assert.match(page,/parity\.js\?v=ui20261104/);
 assert.ok(page.indexOf('parity.js')<page.indexOf('app.js'));
 assert.doesNotMatch(script,/wrangler|\.pages\.dev|d1_database|Cloudflare Worker/i);
 assert.match(script,/data-form="p:advisors/);
});

t('teacher cannot apply adjustment points; only authorized affairs/admin can',async()=>{
 const S=require('../src/service.cjs');
 await assert.rejects(()=>S.scoreAdd(null,teacher,{student_id:1,score_type:'adjustment',points:5,reason:'test'}),/affairs_only_adjustment/);
 await assert.rejects(()=>S.scoreAdd(null,guardian,{student_id:1,score_type:'merit',points:5,reason:'test'}),/forbidden/);
});
t('adjustment rejects points greater than outstanding conduct, with rollback',async()=>{
 const S=require('../src/service.cjs');
 const db=pool(async(sql)=>{
  if(sql.includes('SELECT id FROM students WHERE id=?'))return [[{id:88}]];
  if(sql.includes('FROM score_entries WHERE student_id=?'))return [[{score_type:'conduct',amount:10},{score_type:'adjustment',amount:8}]];
  return [[]];
 });
 await assert.rejects(()=>S.scoreAdd(db,admin,{student_id:88,score_type:'adjustment',points:5,reason:'review'}),/adjustment_exceeds_remaining_conduct/);
 assert.ok(db.actions.includes('ROLLBACK'));assert.equal(db.actions.some(x=>x.sql?.includes('INSERT INTO score_entries')),false);
});

t('unified school import is admin-only, has a strict batch limit and checks duplicate student ids',async()=>{
 const A=require('../src/admin.cjs');
 await assert.rejects(()=>A.unifiedImport(null,teacher,{items:[{student_no:'TEST1'}]}),/forbidden/);
 await assert.rejects(()=>A.unifiedImport(null,admin,{items:Array.from({length:21},(_,i)=>({student_no:'S'+i}))}),/invalid_unified_batch/);
 await assert.rejects(()=>A.unifiedImport(null,admin,{items:[{student_no:'D1'},{student_no:'D1'}]}),/duplicate_student_no_in_batch/);
});
t('unified import rolls back invalid classroom coordinates without changing schema',async()=>{
 const A=require('../src/admin.cjs');
 const p=pool(async()=>[[]]);
 await assert.rejects(()=>A.unifiedImport(p,admin,{items:[{student_no:'T',full_name:'Student',grade:6,room:9,roll_no:1}]}),/invalid_student_room_or_roll/);
 assert.ok(p.actions.includes('ROLLBACK'));assert.equal(p.actions.some(x=>x.sql?.startsWith('INSERT INTO students')),false);
});
t('unified import writes synthetic student and guardian links in one transaction',async()=>{
 const A=require('../src/admin.cjs');let next=10;
 const p=pool(async(sql)=>{
  if(sql.includes('SELECT id FROM classrooms WHERE'))return [[{id:1}]];
  if(sql.includes('SELECT id,classroom_id FROM students'))return [[]];
  if(sql.includes('SELECT id,role FROM accounts WHERE'))return [[]];
  if(sql.includes('SELECT account_id,student_id FROM student_account_links'))return [[]];
  if(sql.includes('SELECT 1 AS linked FROM guardian_student_links'))return [[]];
  if(sql.startsWith('INSERT INTO'))return [{insertId:++next}];
  return [[]];
 });
 const x=await A.unifiedImport(p,admin,{items:[{student_no:'T1001',full_name:'นักเรียนทดสอบ',grade:1,room:1,roll_no:1,student_username:'student_t1',student_password:'TestSecret123!',guardian_username:'guardian_t1',guardian_password:'TestSecret123!',guardian_display_name:'ผู้ปกครองตัวอย่าง'}],update:false});
 assert.equal(x.count,1);assert.equal(x.created,1);
 assert.ok(p.actions.some(x=>x.sql?.includes('INSERT INTO guardian_student_links')));
 assert.ok(p.actions.some(x=>x.sql?.includes('INSERT INTO student_account_links')));
 assert.ok(p.actions.includes('COMMIT'));
});


t('daily attendance room menu uses advisor assignments for teacher and affairs, not teaching rooms',async()=>{
 const S=require('../src/service.cjs');
 const queries=[];
 const db=mock((sql,args)=>{queries.push({sql,args});return [{id:7,grade:1,room:1,label:'ม.1/1'}]});
 assert.equal((await S.dailyRooms(db,admin)).length,1);
 assert.equal((await S.dailyRooms(db,teacher)).length,1);
 assert.equal((await S.dailyRooms(db,affairs)).length,1);
 assert.match(queries[0].sql,/FROM classrooms WHERE active=1/);
 for(const q of queries.slice(1)){
  assert.match(q.sql,/JOIN classroom_advisors a ON a.classroom_id=c.id/);
  assert.doesNotMatch(q.sql,/JOIN timetables/);
 }
 assert.deepEqual(queries[1].args,[teacher.id]);
 assert.deepEqual(queries[2].args,[affairs.id]);
 await assert.rejects(()=>S.dailyRooms(db,guardian),/forbidden/);
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/\/api\/classrooms\/daily/);
});
