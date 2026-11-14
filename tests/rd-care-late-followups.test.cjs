'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

function sandbox(){
 let installed=false,adviserAllowed=true,version=1;
 const activity=[];
 const err=(status,code)=>Object.assign(new Error(code),{status,code});
 const C={err,id:x=>{const n=Number(x);if(!Number.isSafeInteger(n)||n<1)throw err(400,'bad_id');return n},
  ymd:x=>String(x),bkkNow:()=>({day:'2026-11-14'})};
 const columns={
  late_followup_cases:['id','student_id','academic_year','semester','state','reason_category',
   'summary','plan','assigned_to','next_check_date','version'],
  late_followup_events:['id','case_id','event_type','note','actor_id']
 };
 const D={
  rows:async(_db,sql,args)=>{
   activity.push({op:'read',sql,args});
   if(sql.includes('information_schema.tables'))
    return installed?[{table_name:'late_followup_cases'},{table_name:'late_followup_events'}]:[];
   if(sql.includes('information_schema.columns'))
    return Object.entries(columns).flatMap(([table_name,keys])=>
     keys.map(column_name=>({table_name,column_name})));
   if(sql.includes('COUNT(d.id) AS late_count'))
    return [{student_id:7,student_no:'123',full_name:'นักเรียน ก.',
     classroom_id:3,classroom_label:'ม.1/1',late_count:5,followup_id:9,
     followup_state:'monitoring',assigned_name:'ครูที่ปรึกษา',version:1}];
   if(sql.includes('SELECT DISTINCT c.id'))return [{id:3,label:'ม.1/1'}];
   if(sql.includes('FROM late_followup_events'))return [{id:4,event_type:'conversation',
    note:'พูดคุยแล้ว',actor_name:'ครูที่ปรึกษา',created_at:'2026-11-14 09:00'}];
   if(sql.includes('ca.teacher_id AS id'))return [{id:11,name:'ครูที่ปรึกษา'}];
   return [];
  },
  one:async(_db,sql,args)=>{
    activity.push({op:'read',sql,args});
    if(sql.includes('AS open_total'))return {overdue:2,today:1,next7:3,unscheduled:4,open_total:10};
   if(sql.includes('FROM students WHERE id=? FOR UPDATE'))return {id:7,active:1};
   if(sql.includes('FROM late_followup_cases WHERE student_id=?'))return null;
   if(sql.includes('FROM late_followup_cases WHERE id=? FOR UPDATE'))
    return {id:9,student_id:7,version,state:'monitoring'};
   if(sql.includes('FROM late_followup_cases f JOIN students'))
    return {id:9,student_id:7,full_name:'นักเรียน ก.',student_no:'123',
     classroom_label:'ม.1/1',academic_year:2569,semester:2,reason_category:'travel',
     summary:'รถมาสาย',plan:'ปรับเวลา',assigned_to:11,version};
   if(sql.includes('FROM students s'))return adviserAllowed?{id:7}:null;
   return null;
  },
  tx:async(_p,fn)=>fn(db),
  log:async(_db,actor,action)=>activity.push({op:'audit',actor,action})
 };
 const S={
  deny:(roles,u)=>{if(!roles.includes(u.role))throw err(403,'forbidden')},
  admin:u=>{if(u.role!=='admin')throw err(403,'forbidden')},
  rooms:async()=>[{id:3,label:'ม.1/1'}]
 };
 const Term={catalog:async()=>({current_available:true,now:'2026-11-14',
  current:{academic_year:2569,semester:2,start:'2026-10-28',end:'2027-03-31'},history:[]})};
 const Stats={selection:async()=>({term:'current',min_late:3,
  term_options:[{value:'current',label:'ภาคเรียนปัจจุบัน',from:'2026-10-28',to:'2026-11-14'}]})};
 const db={
  query:async sql=>{activity.push({op:'ddl',sql});installed=true;return []},
  execute:async(sql,args)=>{activity.push({op:'write',sql,args});return [{insertId:9,affectedRows:1}]}
 };
 const m={exports:{}};
 new Function('require','module','exports',read('src/rd-care-late-followups.cjs'))(
  name=>({
   './core.cjs':C,'./database.cjs':D,'./service.cjs':S,
   './rd-care-late-statistics.cjs':Stats,'./rd-care-semester-overview.cjs':Term
  })[name],m,m.exports);
 return {api:m.exports,activity,db,setVersion:x=>version=x,
  setAdviserAllowed:x=>adviserAllowed=x};
}

test('GET never creates followup tables and only admin can explicitly install',async()=>{
 const h=sandbox();
 const initial=await h.api.list(h.db,{role:'teacher',id:11});
 assert.equal(initial.installed,false);
 assert.equal(initial.reason,'missing');
 assert.equal(h.activity.filter(x=>x.op==='ddl').length,0);
 await assert.rejects(()=>h.api.install(h.db,{role:'affairs',id:5}),/forbidden/);
 const result=await h.api.install(h.db,{role:'admin',id:5});
 assert.equal(result.installed,true);
 assert.equal(h.activity.filter(x=>x.op==='ddl').length,2);
 assert.equal((await h.api.install(h.db,{role:'admin',id:5})).already_installed,true);
 assert.equal(h.activity.filter(x=>x.op==='ddl').length,2);
 assert.match(h.api.CREATE_CASES,/UNIQUE KEY uq_late_followup_term/);
 assert.match(h.api.CREATE_EVENTS,/ON DELETE SET NULL/);
 assert.doesNotMatch(h.api.CREATE_CASES,/DROP TABLE|TRUNCATE|ALTER TABLE/);
});
test('advisor list and case details are confined to current advisee rooms',async()=>{
 const h=sandbox();
 await h.api.install(h.db,{role:'admin',id:5});
 const result=await h.api.list(h.db,{role:'teacher',id:11});
 assert.equal(result.items[0].late_count,5);
 const candidate=h.activity.find(x=>x.sql?.includes('COUNT(d.id) AS late_count'));
 assert.match(candidate.sql,/EXISTS\(SELECT 1 FROM classroom_advisors ca/);
 assert.ok(candidate.args.includes(11));
 assert.deepEqual(result.rooms,[{id:3,label:'ม.1/1'}]);
 assert.equal((await h.api.get(h.db,{role:'teacher',id:11},9)).item.full_name,'นักเรียน ก.');
 h.setAdviserAllowed(false);
 await assert.rejects(()=>h.api.get(h.db,{role:'teacher',id:12},9),/forbidden/);
 await assert.rejects(()=>h.api.list(h.db,{role:'guardian',id:50}),/forbidden/);
});
test('case creation and update keep their own tables, version and immutable notes',async()=>{
 const h=sandbox();
 await h.api.install(h.db,{role:'admin',id:5});
 const created=await h.api.create(h.db,{role:'affairs',id:5},{
  student_id:7,academic_year:2569,semester:2,reason_category:'travel',
  summary:'สอบถามสาเหตุการเดินทาง',plan:'ปรับเวลารถรับส่ง',
  assigned_to:null,next_check_date:'2026-11-21'
 });
 assert.equal(created.state,'open');
 const updated=await h.api.update(h.db,{role:'affairs',id:5},9,{
  expected_version:1,state:'monitoring',reason_category:'travel',
  summary:'ปรับการเดินทาง',plan:'พูดคุยผู้ปกครอง',assigned_to:null,
  next_check_date:'2026-11-22',note:'ได้รับข้อมูลเพิ่มเติม'
 });
 assert.equal(updated.version,2);
 h.setVersion(2);
 await assert.rejects(()=>h.api.update(h.db,{role:'affairs',id:5},9,{
  expected_version:1,state:'resolved',reason_category:'travel',
  summary:'ข้อมูลเดิม',plan:'',assigned_to:null,next_check_date:null,note:'แก้ไข'
 }),/late_followup_changed_reload/);
 const note=await h.api.addNote(h.db,{role:'teacher',id:11},9,
  {event_type:'conversation',note:'พูดคุยกับนักเรียนและนัดติดตามครั้งหน้า'});
 assert.equal(note.recorded,true);
 await assert.rejects(()=>h.api.update(h.db,{role:'teacher',id:11},9,{
  expected_version:2,state:'resolved',reason_category:'unknown',
  summary:'ไม่อนุญาต',plan:'',assigned_to:null,next_check_date:null,note:''
 }),/forbidden/);
 const writes=h.activity.filter(x=>x.op==='write').map(x=>x.sql);
 assert.ok(writes.length>=5);
 for(const sql of writes)assert.match(sql,/late_followup_cases|late_followup_events/);
 assert.equal(h.activity.filter(x=>x.op==='audit').length,4);
});
test('staff UI mounts adviser-safe followup navigation and explicit setup',()=>{
 const first=require('../src/rd-care-late-statistics-ui.cjs');
 const follow=require('../src/rd-care-late-followups-ui.cjs');
 const app=follow.patchApp(first.patchApp(read('legacy-original-web/app.js')));
 const nav=follow.patchNavigation(first.patchNavigation(read('legacy-original-web/navigation-ui.js')));
 assert.match(app,/lateFollowups','ติดตามนักเรียนมาสาย/);
 assert.match(app,/return loadLateFollowups\(\)/);
 assert.match(nav,/lateFollowups/);
 assert.equal(follow.patchApp(app),app);
 for(const s of [app,nav]){
  const plain=s.replace(/^import .*?;\s*$/gm,'').replace(/^export\s+(?=(function|const|let|class|async))/gm,'');
  assert.doesNotThrow(()=>new Function(plain));
 }
 assert.match(read('src/rd-care-student-ui-runtime-check.cjs'),/late_followups_rendered/);
});

test('followup due views preserve semester, advisor and room boundaries',async()=>{
 const h=sandbox();await h.api.install(h.db,{role:'admin',id:5});
 const result=await h.api.list(h.db,{role:'teacher',id:11},{due:'overdue',classroom_id:3});
 assert.equal(result.due,'overdue');assert.equal(result.today,'2026-11-14');
 assert.deepEqual(result.due_summary,{overdue:2,today:1,next7:3,unscheduled:4,open_total:10});
 const entry=h.activity.filter(x=>x.sql?.includes('COUNT(d.id) AS late_count')).at(-1);
 assert.match(entry.sql,/f.state<>'resolved'.*f.next_check_date < \?/);
 assert.ok(entry.args.includes('2026-11-14'));
 const counter=h.activity.find(x=>x.sql?.includes('AS open_total'));
 for(const needle of ['f.academic_year=?','f.semester=?','ca.teacher_id=?','s.classroom_id=?'])
  assert.ok(counter.sql.includes(needle));
 assert.ok(counter.args.includes(11));assert.ok(counter.args.includes(3));
 for(const due of ['today','next7','unscheduled','all'])
  assert.equal((await h.api.list(h.db,{role:'teacher',id:11},{due})).due,due);
 await assert.rejects(()=>h.api.list(h.db,{role:'teacher',id:11},{due:'invalid'}),/invalid_late_followup_due/);
 await assert.rejects(()=>h.api.list(h.db,{role:'student',id:7},{due:'overdue'}),/forbidden/);
});
