'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Terms=require('../src/legacy-term-snapshots-live.cjs');
const School=require('../src/legacy-school-settings-live.cjs');
const D=require('../src/database.cjs');
const admin={id:1,role:'admin'},teacher={id:4,role:'teacher'};
const currentSettings=()=>[{setting_key:'school_academic_year',setting_value:'2569'},
 {setting_key:'school_semester',setting_value:'2'}];
const students=[
 {id:'11',classroom_id:'3',roll_no:1,student_no:'019460',full_name:'ผู้เรียน ก.'},
 {id:'12',classroom_id:'4',roll_no:2,student_no:'019461',full_name:'ผู้เรียน ข.'}
];
const rooms=[
 {id:'3',grade:3,room:8,label:'ม.3/8'},
 {id:'4',grade:3,room:9,label:'ม.3/9'}
];
const lessons=[
 {id:'80',classroom_id:'3',day_of_week:1,period_start:2,period_end:3,
  subject_code:'ว23101',subject:'วิทยาศาสตร์',teacher_name:'ครู ก.'},
 {id:'81',classroom_id:'4',day_of_week:2,period_start:1,period_end:1,
  subject_code:'ค23101',subject:'คณิตศาสตร์',teacher_name:'ครู ข.'}
];
function fake(input={}){
 const old={one:D.one,rows:D.rows,tx:D.tx,log:D.log},calls=[];
 const db={async execute(sql,args=[]){
  calls.push({kind:'execute',sql,args});
  if(input.execute) return input.execute(sql,args);
  return [{insertId:82,affectedRows:1}];
 }};
 D.one=async(_db,sql,args=[])=>{
  calls.push({kind:'one',sql,args});
  if(input.one)return input.one(sql,args);
  if(sql.includes('information_schema.TABLES'))return {n:input.schema===false?0:1};
  if(sql.includes('SELECT id FROM term_snapshots'))return input.prior||null;
  if(sql.includes('FROM term_snapshots'))return input.saved||null;
  if(sql.includes("FROM accounts WHERE id="))return {display_name:'ผู้ดูแลระบบ'};
  return null;
 };
 D.rows=async(_db,sql,args=[])=>{
  calls.push({kind:'rows',sql,args});
  if(input.rows)return input.rows(sql,args);
  if(sql.includes('FROM app_settings'))return currentSettings();
  if(sql.includes('FROM term_snapshots'))return input.list||[];
  if(sql.includes('FROM classrooms WHERE active=1'))return rooms;
  if(sql.includes('FROM students s JOIN classrooms'))return students;
  if(sql.includes('FROM timetables t JOIN classrooms'))return lessons;
  throw Error('unrecognized SQL '+sql);
 };
 D.tx=async(_p,fn)=>{calls.push({kind:'tx'});return fn(db)};
 D.log=async(_db,actor,action,type,id)=>{calls.push({kind:'log',actor,action,type,id})};
 return {calls,restore(){Object.assign(D,old)}};
}
test('term snapshots require admin for view and capture before querying school database',async()=>{
 const x=fake({one(){throw Error('no DB')},rows(){throw Error('no DB')}});
 try{
  await assert.rejects(()=>Terms.read({},teacher,{}),{code:'forbidden'});
  await assert.rejects(()=>Terms.capture({},teacher,{
   academic_year:2569,semester:2,confirm:true}),{code:'forbidden'});
  assert.equal(x.calls.length,0);
 }finally{x.restore()}
});
test('missing optional snapshot table shows actual current preview and disables capture',async()=>{
 const x=fake({schema:false});
 try{
  const r=await Terms.read({},admin,{year:'2569',semester:'2',classroom_id:'3'});
  assert.equal(r.current.academic_year,2569);
  assert.equal(r.current.semester,2);
  assert.equal(r.snapshots.length,0);
  assert.equal(r.view.preview,true);
  assert.equal(r.view.setup_required,true);
  assert.equal(r.view.capture_allowed,false);
  assert.equal(r.view.rooms.length,2);
  assert.equal(r.view.rooms.find(v=>v.id===3).students,1);
  assert.equal(r.view.rooms.find(v=>v.id===3).lessons,1);
  assert.deepEqual(r.view.students.map(s=>s.student_no),['019460']);
  assert.deepEqual(r.view.lessons.map(s=>s.period),[2]);
  assert.equal(x.calls.some(c=>c.kind==='execute'||c.kind==='log'),false);
 }finally{x.restore()}
});
test('saved snapshot loads frozen roster and timetable, not current tables, and preserves leading zeros',async()=>{
 const original=Terms.sourceShape(rooms,students,lessons),value=Terms.serialized(original);
 const captured={academic_year:2568,semester:2,
  source_date:'2025-11-04',captured_at:new Date('2025-11-04T06:14:00Z'),
  captured_name:'ผู้อำนวยการ',rooms_json:value.parts[0],
  students_json:value.parts[1],lessons_json:value.parts[2],
  content_sha256:value.hash};
 const x=fake({saved:captured,list:[captured]});
 try{
  const r=await Terms.read({},admin,{year:'2568',semester:'2',classroom_id:'3'});
  assert.equal(r.view.preview,false);
  assert.equal(r.view.record.captured_by,'ผู้อำนวยการ');
  assert.equal(r.view.record.captured_at,'2025-11-04T06:14:00.000Z');
  assert.equal(r.view.source_date,'2025-11-04');
  assert.equal(r.view.students[0].student_no,'019460');
  assert.equal(r.view.lessons[0].period,2);
  assert.equal(r.view.lessons[0].end_period,3);
  assert.equal(r.view.capture_allowed,false);
  assert.equal(r.snapshots[0].academic_year,2568);
  assert.ok(!x.calls.some(c=>c.sql?.includes('FROM timetables t JOIN')));
 }finally{x.restore()}
});
test('snapshot integrity rejects tampering before returning historical student data',async()=>{
 const original=Terms.sourceShape(rooms,students,lessons),v=Terms.serialized(original);
 const bad={source_date:'2025-11-04',captured_name:'ผู้ดูแล',
  captured_at:new Date('2025-11-04T06:14:00Z'),
  rooms_json:v.parts[0],students_json:v.parts[1]+' ',
  lessons_json:v.parts[2],content_sha256:v.hash};
 const x=fake({saved:bad});
 try{
  await assert.rejects(()=>Terms.read({},admin,{year:2568,semester:1}),{
   code:'term_snapshot_integrity_failed'
  });
 }finally{x.restore()}
});
test('capture creates immutable single snapshot and audit, never alters roster, lessons, or attendance',async()=>{
 const x=fake();
 try{
  const r=await Terms.capture({},admin,{
   academic_year:2569,semester:2,confirm:true});
  assert.equal(r.ok,true);
  assert.equal(r.students,2);
  assert.equal(r.lessons,2);
  assert.equal(r.rooms,2);
  const writes=x.calls.filter(c=>c.kind==='execute');
  assert.equal(writes.length,1);
  assert.match(writes[0].sql,/INSERT INTO term_snapshots/);
  assert.equal(writes[0].args[0],2569);
  assert.equal(writes[0].args[1],2);
  assert.equal(writes[0].args[3],'1');
  const rows=JSON.parse(writes[0].args[6]);
  assert.equal(rows[0].student_no,'019460');
  assert.equal(writes[0].args[8].length,64);
  assert.deepEqual(x.calls.filter(c=>c.kind==='log').map(c=>c.action),
   ['term_snapshot_captured']);
  assert.equal(x.calls.filter(c=>c.kind==='tx').length,1);
  assert.ok(!writes.some(c=>/\b(?:UPDATE|DELETE|DROP|ALTER)\b/i.test(c.sql)));
 }finally{x.restore()}
});
test('snapshot create refuses different term, duplicate term and absent migration with no insert',async()=>{
 for(const opt of [{schema:false},{prior:{id:10}},{},{}]){
  const x=fake(opt);
  try{
   const expected=opt.schema===false?'term_snapshot_schema_not_installed':
    opt.prior?'term_snapshot_already_exists':'term_snapshot_current_term_only';
   await assert.rejects(()=>Terms.capture({},admin,{
    academic_year:opt.schema===false||opt.prior?2569:2568,semester:2,confirm:true}),
    {code:expected});
   assert.equal(x.calls.filter(c=>c.kind==='execute').length,0);
  }finally{x.restore()}
 }
});
test('invalid capture confirmation/term filters reject before database access',async()=>{
 const x=fake();
 try{
  for(const b of [
   {academic_year:2569,semester:2,confirm:false},
   {academic_year:2569,semester:2},
   {academic_year:'2569',semester:2,confirm:true,extra:1},
   {academic_year:2445,semester:2,confirm:true},
   {academic_year:2569,semester:3,confirm:true}
  ])await assert.rejects(()=>Terms.capture({},admin,b));
  for(const query of [{year:'2569'},{semester:'2'},
   {year:'2569',semester:'2',classroom_id:'-7'},{hello:'bad'}])
    await assert.rejects(()=>Terms.read({},admin,query));
  assert.equal(x.calls.length,0);
 }finally{x.restore()}
});
test('empty classroom/student source is refused rather than captured as an empty historical record',async()=>{
 const x=fake({rows(sql){
  if(sql.includes('FROM app_settings'))return currentSettings();
  if(sql.includes('FROM classrooms WHERE active=1'))return rooms;
  if(sql.includes('FROM students s JOIN classrooms'))return [];
  if(sql.includes('FROM timetables t JOIN classrooms'))return lessons;
 }});
 try{
  await assert.rejects(()=>Terms.capture({},admin,{
   academic_year:2569,semester:2,confirm:true}),{code:'term_snapshot_empty_source'});
  assert.equal(x.calls.filter(c=>c.kind==='execute').length,0);
 }finally{x.restore()}
});
test('duplicate commit race maps to already-captured instead of partial success',async()=>{
 const e=Object.assign(new Error('duplicate'),{code:'ER_DUP_ENTRY'});
 const x=fake({execute(sql){if(sql.startsWith('INSERT INTO term_snapshots'))throw e;}});
 try{
  await assert.rejects(()=>Terms.capture({},admin,{
   academic_year:2569,semester:2,confirm:true}),{code:'term_snapshot_already_exists'});
  assert.equal(x.calls.filter(c=>c.kind==='log').length,0);
 }finally{x.restore()}
});
test('browser original URL uses authorized, CSRF protected MariaDB term API',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const root='/web/rd-connect-rebuild-lab/',csrf='9'.repeat(64),calls=[];
 const window={fetch:async(url,init={})=>{
  calls.push({url:String(url),init});
  const body=String(url).endsWith('/api/me')?
   {account:{id:1,role:'admin',username:'admin'},csrf}:
   {current:{academic_year:2569,semester:2},snapshots:[],view:{year:2569,semester:2}};
  return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(source,{window,document:{currentScript:{src:'https://ratsada.ac.th'+root+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+root},
  URL,Headers,Response,console});
 const a=await window.fetch(root+'api/admin/term-snapshots?year=2569&semester=2&classroom_id=3');
 assert.equal(a.status,200);
 const b=await window.fetch(root+'api/admin/term-snapshots',{
  method:'POST',headers:{Authorization:'Bearer legacy'},
  body:'{"academic_year":2569,"semester":2,"confirm":true}'});
 assert.equal(b.status,200);
 assert.deepEqual(calls.map(c=>c.url),[
  root+'api/legacy-preview/admin/term-snapshots?year=2569&semester=2&classroom_id=3',
  root+'api/me',root+'api/legacy-preview/admin/term-snapshots'
 ]);
 assert.equal(calls[2].init.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[2].init.credentials,'same-origin');
 assert.equal(calls[2].init.headers.has('Authorization'),false);
});
test('original term capture UI shows prerequisite and disables capture without table',()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const raw=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/term-snapshots.js'),'utf8');
 const served=Live.cleanLiveUi('term-snapshots.js',raw);
 assert.match(served,/db\/007_term_snapshots_live\.sql/);
 assert.match(served,/busy\|\|!v\.capture_allowed/);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
 assert.equal(Live.cleanLiveUi('term-snapshots.js',served),served);
});
test('migration is additive, immutable and uniquely keyed by year and term',()=>{
 const sql=fs.readFileSync(path.resolve(__dirname,'../db/007_term_snapshots_live.sql'),'utf8');
 assert.match(sql,/USE ratsadaa_rebuild_lab;/);
 assert.match(sql,/CREATE TABLE term_snapshots/);
 assert.match(sql,/UNIQUE KEY uq_term_snapshot_year_semester \(academic_year,semester\)/);
 assert.match(sql,/FOREIGN KEY \(captured_by\)/);
 assert.match(sql,/content_sha256 CHAR\(64\) NOT NULL/);
 assert.match(sql,/CHECK \(JSON_VALID\(students_json\)\)/);
 const code=sql.split('\n').filter(s=>!s.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(code,/\b(?:DROP|TRUNCATE|DELETE FROM|ALTER TABLE|UPDATE|REPLACE INTO)\b/i);
});
test('server registers term GET & POST behind preview/auth and admin write-gates',()=>{
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/LegacyTermSnapshots\.read\(db,u,Object\.fromEntries\(uri\.searchParams\)\)/);
 assert.match(server,/LegacyTermSnapshots\.capture\(p,u,await reqBody\(req\)\)/);
 assert.match(server,/writeEnabled\(cfg,'admin'\)/);
});

test('schema verification accepts complete optional affairs and term snapshot migrations without changing base checksum',async()=>{
 const Schema=require('../scripts/schema.cjs');
 const baseNames=Schema.TABLES;
 function mock({affairs=true,term=true,brokenUnique=false,brokenColumn=false,wrongFk=false}={}){
  const tables=[...baseNames,...(affairs?['affairs_cases','affairs_case_reviews']:[]),
   ...(term?['term_snapshots']:[])];
  return {async execute(sql,args=[]){
   if(sql.includes('FROM information_schema.TABLES'))
    return [tables.map(TABLE_NAME=>({TABLE_NAME}))];
   if(sql.includes('FROM information_schema.TABLE_CONSTRAINTS'))
    return [[{n:Schema.FK+(affairs?4:0)+(term?1:0)+(wrongFk?1:0)}]];
   if(sql.includes("FROM app_settings WHERE setting_key='schema_sha256'"))
    return [[{setting_value:Schema.SHA}]];
   if(sql.includes('FROM information_schema.COLUMNS')){
    assert.equal(args[0],'term_snapshots');
    const names=['id','academic_year','semester','source_date','captured_by',
     'captured_name','captured_at','rooms_json','students_json','lessons_json','content_sha256'];
    return [(brokenColumn?names.slice(0,-1):names).map(COLUMN_NAME=>({COLUMN_NAME}))];
   }
   if(sql.includes('FROM information_schema.STATISTICS')){
    assert.equal(args[0],'term_snapshots');
    return [(brokenUnique?['semester','academic_year']:
     ['academic_year','semester']).map(COLUMN_NAME=>({COLUMN_NAME}))];
   }
   throw Error('unexpected schema query: '+sql);
  }};
 }
 const out=await Schema.verify(mock());
 assert.equal(out.tables,Schema.TABLES.length+3);
 assert.equal(out.fks,Schema.FK+5);
 assert.equal(out.affairs_cases_installed,true);
 assert.equal(out.term_snapshots_installed,true);
 assert.equal(out.checksum_valid,true);
 await assert.rejects(()=>Schema.verify(mock({brokenUnique:true})),/term_snapshot_unique_key_missing/);
 await assert.rejects(()=>Schema.verify(mock({brokenColumn:true})),/term_snapshot_schema_mismatch/);
 await assert.rejects(()=>Schema.verify(mock({wrongFk:true})),/schema_inventory_mismatch/);
 const termOnly=await Schema.verify(mock({affairs:false,term:true}));
 assert.equal(termOnly.term_snapshots_installed,true);
 assert.equal(termOnly.affairs_cases_installed,false);

});
