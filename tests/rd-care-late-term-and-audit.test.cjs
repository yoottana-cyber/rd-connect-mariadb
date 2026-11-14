'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Report=require('../src/rd-care-late-statistics.cjs');
const Audit=require('../src/rd-care-late-audit.cjs');
const Terms=require('../src/rd-care-semester-overview.cjs');
const C=require('../src/core.cjs');
const D=require('../src/database.cjs');
const S=require('../src/service.cjs');
const Ui=require('../src/rd-care-late-statistics-ui.cjs');
const fixedCalendar={now:'2026-11-14',current_available:true,
 current:{academic_year:2569,semester:2,start:'2026-10-28',end:'2027-03-31'},
 history:[
  {academic_year:2569,semester:1,start:'2026-05-01',end:'2026-09-30'},
  {academic_year:2570,semester:1,start:'2027-05-12',end:'2027-09-30'}
 ]};
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const err=(status,message)=>Object.assign(new Error(message),{status});

test('late report automatically selects current term and counts repeat students accurately',async()=>{
 const previous={catalog:Terms.catalog,rows:D.rows,rooms:S.rooms,bkkNow:C.bkkNow};
 try{
  Terms.catalog=async()=>fixedCalendar;
  C.bkkNow=()=>({day:'2026-11-14'});
  S.rooms=async()=>[{id:12,label:'ม.1/2'}];
  const queries=[];
  D.rows=async(_db,sql,args)=>{
   queries.push({sql,args});
   if(sql.includes('AS late_total'))return [{late_total:20,students_total:8,days_total:12}];
   if(sql.includes('AS student_count'))return [{student_count:3}];
   if(sql.includes('AS date,COUNT(*)'))return [{date:'2026-11-14',count:2}];
   if(sql.includes('AS month,COUNT(*)'))return [{month:'2026-11',count:20}];
   if(sql.includes('GROUP BY e.classroom_id'))return [{classroom_id:12,classroom_label:'ม.1/2',count:20,students:8}];
   if(sql.includes('GROUP BY s.id,s.student_no'))return [{student_id:7,student_no:'4001',full_name:'นักเรียน ก.',count:5}];
   return [{daily_id:11,student_id:7,student_no:'4001',full_name:'นักเรียน ก.',
    school_date:'2026-11-14',auto_id:13,arrived_at:'08:34',daily_actor:101,
    student_account_id:101,roll_no:4,classroom_label:'ม.1/2',updated_at:'2026-11-14 08:34:00'}];
  };
  const result=await Report.overview(null,{role:'affairs',id:4},{min_late:'3'});
  assert.equal(result.term,'current');
  assert.deepEqual([result.from,result.to],['2026-10-28','2026-11-14']);
  assert.equal(result.totals.frequent_students,3);
  assert.equal(result.frequent[0].count,5);
  assert.deepEqual(result.term_options.map(x=>x.value),['current','2569-1','custom']);
  assert.equal(queries.length,7);
  assert.match(queries.find(x=>x.sql.includes('AS student_count')).sql,/HAVING COUNT\(\*\)>=\?/);
  assert.equal(result.items[0].can_manage,true);
  const old=await Report.selection(null,{term:'2569-1',min_late:'5'},'2026-11-14');
  assert.deepEqual([old.from,old.to],['2026-05-01','2026-09-30']);
  assert.equal(old.min_late,5);
  await assert.rejects(()=>Report.selection(null,{term:'2570-1'},'2026-11-14'),
   /invalid_late_statistics_term/);
  await assert.rejects(()=>Report.selection(null,{term:'current',min_late:'2'},'2026-11-14'),
   /invalid_late_statistics_threshold/);
 }finally{
  Terms.catalog=previous.catalog;D.rows=previous.rows;S.rooms=previous.rooms;C.bkkNow=previous.bkkNow;
 }
});

test('audit history parses old and new QR and teacher corrections without losing cancelled cases',()=>{
 const cases=[
  ['late_qr_time_0833_to_0845_school_review','08:33','08:45'],
  ['late_qr_corrected_leave_wrong_scan','สาย','ลา'],
  ['late_qr_cancelled_affairs_school_review','สาย','ยังไม่เช็กชื่อ'],
  ['late_qr_cancelled_admin','สาย','ยังไม่เช็กชื่อ'],
  ['manual_late_correct_school_review_to_present','สาย','มา'],
  ['manual_late_cancel_wrong_entry','สาย','ยังไม่เช็กชื่อ']
 ];
 for(const [code,from,to] of cases){
  const parsed=Audit.readAction(code);
  assert.ok(parsed,code);
  assert.equal(parsed.before,from,code);
  assert.equal(parsed.after,to,code);
 }
 assert.match(Audit.readAction('manual_late_corrected').reason,/ข้อมูลเดิม/);
 const q=Audit.auditSQL({from:'2026-10-28',to:'2026-11-14',classroom_id:4,
  search:'นักเรียน',offset:50});
 assert.match(q.sql,/UNION ALL/);
 assert.match(q.sql,/JOIN late_records l/);
 assert.match(q.sql,/entity_type='student_late_day'/);
 assert.match(q.sql,/ORDER BY changed_at DESC,id DESC LIMIT \? OFFSET \?/);
 assert.deepEqual(q.args.slice(-2),[51,50]);
 assert.equal(q.args.length,12);
});

test('historical audit is limited to admin and affairs and returns before-after fields',async()=>{
 const previous={catalog:Terms.catalog,rows:D.rows,bkkNow:C.bkkNow};
 try{
  Terms.catalog=async()=>fixedCalendar;
  C.bkkNow=()=>({day:'2026-11-14'});
  D.rows=async()=>[{id:57,action:'manual_late_correct_school_review_to_leave',
   entity_type:'student_late_day',student_id:7,student_no:'4001',
   full_name:'นักเรียน ก.',school_date:'2026-11-13',
   classroom_label:'ม.1/2',changed_at:'2026-11-14 09:00:00',actor:'ครูฝ่ายกิจการ'}];
  const response=await Audit.history(null,{role:'affairs',id:5},
   {from:'2026-10-28',to:'2026-11-14'});
  assert.equal(response.items[0].before,'สาย');
  assert.equal(response.items[0].after,'ลา');
  assert.equal(response.items[0].actor,'ครูฝ่ายกิจการ');
  await assert.rejects(()=>Audit.history(null,{role:'guardian',id:3},
    {from:'2026-10-28',to:'2026-11-14'}),/forbidden/);
 }finally{Terms.catalog=previous.catalog;D.rows=previous.rows;C.bkkNow=previous.bkkNow}
});

test('school affairs lateness UI starts at current semester and loads audit automatically',async()=>{
 const late=Ui.patch(read('legacy-original-web/late-gate.js'));
 const script=late.replace(/^import .*?;\s*$/gm,'').replace(/^export\s+(?=(function|const|let|class|async))/gm,'');
 const factory=new Function('document','window','formatThaiDate','URLSearchParams',
  script+';return createLateGate;')(
   {querySelector:()=>null,querySelectorAll:()=>[]},
   {confirm:()=>true},v=>String(v),URLSearchParams);
 const requests=[];let markup='';
 const stats={from:'2026-10-28',to:'2026-11-14',term:'current',min_late:3,
  has_current_term:true,totals:{late:5,students:3,days:3,frequent_students:1},
  term_options:[{value:'current',label:'ภาคเรียนปัจจุบัน 2/2569'}],
  items:[],rooms:[],by_room:[],by_day:[],by_month:[],frequent:[],has_more:false};
 const changes={items:[{actor:'ครูฝ่ายกิจการ',kind:'แก้เวลามาสาย',before:'08:15',
  after:'08:25',reason:'ฝ่ายกิจการตรวจสอบ',student_no:'123',
  full_name:'นักเรียน ก.',school_date:'2026-11-13',
  classroom_label:'ม.1/2',changed_at:'2026-11-14 10:00:00'}],has_more:false};
 const page=factory({api:async url=>{
  requests.push(url);return url.includes('/history?')?changes:stats;
 },mount:html=>markup=html,safeRun:f=>f(),toast:()=>{}});
 await page.loadStatistics();
 assert.equal(requests.length,2);
 assert.match(requests[0],/^\/api\/affairs\/late-statistics\?/);
 assert.match(requests[1],/^\/api\/affairs\/late-statistics\/history\?/);
 assert.match(markup,/ภาคเรียนปัจจุบัน 2\/2569/);
 assert.match(markup,/นักเรียนมาสายบ่อย \(ตั้งแต่ 3 ครั้ง\)/);
 assert.match(markup,/08:15 → 08:25/);
 assert.match(markup,/ครูฝ่ายกิจการ/);
});
