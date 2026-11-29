'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const C=require('../src/core.cjs'),D=require('../src/database.cjs');
const Duty=require('../src/rd-care-personnel-duty-policy.cjs');
const Report=require('../src/rd-care-truancy-report.cjs');
const root=path.resolve(__dirname,'..');
const file=p=>fs.readFileSync(path.join(root,p),'utf8');
test('academic staff requires explicit Admin-controlled position 25 and management work level',()=>{
 assert.equal(Duty.academic('4','25'),true);
 assert.equal(Duty.academic('3','25'),true);
 for(const [level,code] of [['4','13'],['4','21'],['5','25'],['0','25'],['3','3']])
  assert.equal(Duty.academic(level,code),false);
 assert.equal(Duty.executive('5','2'),true);
 assert.equal(Duty.academic('5','2'),false);
 assert.match(file('src/legacy-personnel-profile-addon.js'),/\['25','เจ้าหน้าที่วิชาการ'\]/);
 assert.match(file('src/legacy-personnel-import-live.cjs'),/23 24 25 26/);
});
test('report SQL enrollment condition is complete with one AND between predicates',()=>{
 for(const scope of ['school','assigned_rooms']){
  for(const roomId of [null,10]){
   const query={from:'2026-10-31',to:'2026-11-29',roomId};
   const {where,args}=Report.whereClause(scope,query,21);
   assert.doesNotMatch(where,/\bAND\s+AND\b/i);
   assert.doesNotMatch(where,/\bWHERE\s+AND\b/i);
   assert.match(where,/EXISTS \(SELECT 1 FROM student_enrollments e WHERE e\.student_id=b\.student_id AND e\.classroom_id=t\.classroom_id AND e\.start_date<=b\.school_date AND \(e\.end_date IS NULL OR e\.end_date>b\.school_date\)\)/);
   assert.match(where,/b\.source='truancy'/);
   assert.match(where,/b\.is_void=0/);
   assert.equal((where.match(/\?/g)||[]).length,args.length,'bound SQL placeholders');
   assert.equal(where.includes('classroom_advisors a'),scope==='assigned_rooms');
   assert.equal(where.includes('t.classroom_id=?'),roomId!==null);
   if(scope==='assigned_rooms')assert.equal(String(args[2]),'21');
   if(roomId!==null)assert.equal(args.at(-1),roomId);
  }
 }
});
test('authorized report: adviser assigned rooms only; executive, academic and admin schoolwide',async()=>{
 const save={one:D.one,rows:D.rows};
 const records=[],rooms=[
  {id:10,grade:3,room:1,label:'ม.3/1'},
  {id:11,grade:3,room:2,label:'ม.3/2'}
 ];
 let profile=null;
 D.one=async(_db,sql,args=[])=>{
  records.push({kind:'one',sql,args});
  if(sql.includes('personnel_profiles'))return profile;
  if(sql.includes('COUNT(*) AS events'))return {events:2,students:1,classrooms:1};
  throw Error('unexpected one');
 };
 D.rows=async(_db,sql,args=[])=>{
  records.push({kind:'rows',sql,args});
  if(sql.includes('FROM classrooms c')&&!sql.includes('FROM behavior_incidents'))return rooms;
  if(sql.includes('GROUP BY c.id,c.grade,c.room,c.label'))
   return [{classroom_id:10,classroom_label:'ม.3/1',grade:3,room:1,events:2,students:1}];
  if(sql.includes('LIMIT ? OFFSET ?'))
   return [{id:88,student_id:900,student_no:'19460',full_name:'ผู้เรียนตัวอย่าง',
    classroom_id:10,classroom_label:'ม.3/1',school_date:'2026-11-27',period:2,
    subject:'ภาษาไทย',subject_code:'ท23101',teacher_name:'ครูผู้สอนจากตารางสอน',recorded_by:19}];
  throw Error('unexpected rows: '+sql.slice(0,90));
 };
 try{
  const admin={id:1,role:'admin'};
  const all=await Report.access({},admin);
  assert.deepEqual([all.scope,all.allowed,all.rooms.length],['school',true,2]);
  profile={source_role:'5',position_code:'2'};
  const exec=await Report.access({}, {id:15,role:'teacher'});
  assert.equal(exec.scope,'school');
  profile={source_role:'4',position_code:'25'};
  const academic=await Report.access({}, {id:20,role:'teacher'});
  assert.deepEqual([academic.scope,academic.access_source],['school','academic']);
  profile={source_role:'4',position_code:'13'};
  const adviser={id:21,role:'teacher'};
  const restricted=await Report.access({},adviser);
  assert.equal(restricted.scope,'assigned_rooms');
  assert.ok(records.some(x=>x.sql.includes('classroom_advisors')&&String(x.args[0])==='21'));
  assert.throws(()=>Report.filters({from:'2026-11-01',to:'2026-11-28',classroom_id:'99'},restricted,'2026-11-29'),/truancy_report_room_forbidden/);
  const result=await Report.report({},adviser,{from:'2026-11-01',to:'2026-11-28',classroom_id:10});
  assert.equal(result.read_only,true);
  assert.deepEqual(result.summary,{events:2,students:1,classrooms:1});
  assert.equal(result.items[0].student_no,'19460');
  assert.equal(result.items[0].teacher_name,'ครูผู้สอนจากตารางสอน');
  assert.equal(result.items[0].recorded_by,19);
  assert.equal(result.by_room[0].events,2);
  assert.equal(result.scope,'assigned_rooms');
  const queries=records.filter(x=>x.sql.includes('behavior_incidents b'));
  assert.equal(queries.length,3);
  const detailQuery=queries.find(x=>x.sql.includes('LIMIT ? OFFSET ?'));
  assert.match(detailQuery.sql,/teaching\.display_name AS teacher_name/);
  assert.match(detailQuery.sql,/LEFT JOIN accounts teaching ON teaching\.id=t\.teacher_id/);
  assert.doesNotMatch(detailQuery.sql,/teaching\.id=b\.recorded_by/);
  assert.ok(queries.filter(x=>!x.sql.includes('LIMIT ? OFFSET ?')).every(x=>!x.sql.includes('JOIN accounts teaching')),'do not add instructor lookup to aggregate/count queries');
  for(const q of queries){
   assert.doesNotMatch(q.sql,/\bAND\s+AND\b/i,'no invalid duplicated SQL operators');
   assert.match(q.sql,/b\.source='truancy'/);
   assert.match(q.sql,/b\.is_void=0/);
   assert.match(q.sql,/classroom_advisors a/);
   assert.match(q.sql,/t\.classroom_id=\?/);
   assert.ok(q.args.some(arg=>String(arg)==='21'));
   assert.ok(q.args.some(arg=>String(arg)==='10'));
  }
  assert.equal(records.some(x=>x.sql.includes('INSERT ')||x.sql.includes('UPDATE ')),false);
 }finally{D.one=save.one;D.rows=save.rows}
});
test('truancy report renders the lesson teacher as an escaped printable and mobile-friendly column',async()=>{
 const ui=file('src/rd-care-truancy-report-ui.js');
 const css=file('src/rd-care-truancy-report.css');
 assert.match(ui,/<th scope="col">ครูผู้สอน<\/th>/);
 assert.match(ui,/r\.teacher_name/);
 assert.match(ui,/colspan="8"/);
 assert.match(css,/rd-truancy-report-detail-table/);
 assert.match(css,/@media print/);
 const rendered=[];
 const script=ui.replace(/^export /gm,'');
 const create=new Function('document','window','URLSearchParams',script+
  '\nreturn createTruancyReport;')({querySelector:()=>null},{print(){}},URLSearchParams);
 const report={read_only:true,scope:'assigned_rooms',from:'2026-11-01',to:'2026-11-29',
  page:1,page_size:100,pages:1,summary:{events:2,students:1,classrooms:1},
  rooms:[{id:10,label:'ม.3/1'}],
  by_room:[{classroom_id:10,classroom_label:'ม.3/1',events:2,students:1}],
  items:[
   {id:101,student_no:'19460',full_name:'ผู้เรียน ก',classroom_label:'ม.3/1',
    school_date:'2026-11-28',period:2,subject:'วิชาทดสอบ',
    teacher_name:'ครูสอน <ทดสอบ> & โรงเรียน'},
   {id:102,student_no:'19460',full_name:'ผู้เรียน ก',classroom_label:'ม.3/1',
    school_date:'2026-11-27',period:3,subject:'วิชาทดสอบ',teacher_name:''}
  ]};
 const screen=create({api:async()=>report,mount:html=>rendered.push(html),
  safeRun:fn=>fn(),getTab:()=> 'truancyReport',getUser:()=>({id:21}),
  dateToday:()=> '2026-11-29'});
 await screen.load();
 const html=rendered.at(-1);
 assert.match(html,/ครูผู้สอน/);
 assert.match(html,/ครูสอน &lt;ทดสอบ&gt; &amp; โรงเรียน/);
 assert.doesNotMatch(html,/ครูสอน <ทดสอบ>/);
 assert.match(html,/ไม่ระบุครูผู้สอน/);
 assert.match(html,/class="rd-truancy-report-detail-table"/);
 assert.match(html,/colspan="8"|<td>ไม่ระบุครูผู้สอน<\/td>/);
 assert.match(html,/id="rdTruancyPrint"/);
});
test('no assigned room denies report; untrusted room, forged date and pagination are rejected',async()=>{
 const save={one:D.one,rows:D.rows};
 D.one=async()=>null;D.rows=async()=>[];
 try{
  const permission=await Report.access({}, {id:34,role:'teacher'});
  assert.equal(permission.allowed,false);
  await assert.rejects(()=>Report.report({}, {id:34,role:'teacher'}),/truancy_report_no_assigned_room/);
  assert.throws(()=>Report.filters({from:'2025-01-01',to:'2026-11-01'},permission,'2026-11-29'),/truancy_report_invalid_date_range/);
  assert.throws(()=>Report.filters({from:'2026-11-27',to:'2026-11-28',page:999},permission,'2026-11-29'),/invalid_report_page/);
  assert.throws(()=>Report.filters({from:'2026-11-27',to:'2026-11-28',classroom_id:'10 OR 1=1'},permission,'2026-11-29'),/invalid_classroom_id/);
  assert.throws(()=>Report.filters({from:'2026-11-27',to:'2026-12-10'},permission,'2026-11-29'),/truancy_report_invalid_date_range/);
 }finally{D.one=save.one;D.rows=save.rows}
});
test('server, cookie bridge, menu and responsive view are all wired to the same report',()=>{
 const server=file('src/server.cjs'),bridge=file('src/legacy-compat-preview.js');
 const nav=file('src/rd-care-truancy-report-navigation.cjs'),preview=file('src/legacy-preview.cjs');
 assert.match(server,/api\/legacy-preview\/truancy-report\/access/);
 assert.match(server,/\.report\(db,u,Object\.fromEntries\(uri\.searchParams\)\)/);
 assert.match(bridge,/route==='truancy-report\/access'/);
 assert.match(bridge,/route==='truancy-report'/);
 assert.match(nav,/state\.truancyReportAccess\?\.allowed/);
 assert.match(nav,/\['truancyReport','รายงานนักเรียนหนีเรียน'/);
 assert.match(file('src/rd-care-navigation-categories.cjs'),/truancyReport/);
 assert.match(preview,/\['truancy-report\.js','truancy-report\.css'\]\.includes\(name\)/);
 assert.match(preview,/rd-care-truancy-report\.css/);
 assert.match(file('src/rd-care-truancy-report-ui.js'),/read_only!==true/);
 assert.match(file('src/rd-care-truancy-report.css'),/max-width:780px/);
 assert.match(file('src/rd-care-truancy-report.css'),/@media print/);
});
