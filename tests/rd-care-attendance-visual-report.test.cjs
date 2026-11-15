'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../src/rd-care-attendance-visual-report.cjs'),'utf8');
function fixture(){
 const queries=[];
 const C={bkkNow:()=>({day:'2026-11-15'}),
  err:(status,code)=>Object.assign(new Error(code),{status,code})};
 const D={
  one:async(db,sql,args)=>{queries.push({sql,args});
   if(sql.includes('FROM classrooms WHERE id=?'))return Number(args[0])===7?
    {id:7,grade:1,room:1,label:'ม.1/1'}:null;
   throw Error('unknown single query '+sql);
  },
  rows:async(db,sql,args)=>{queries.push({sql,args});
   if(sql.includes('FROM classrooms WHERE active=1'))return [
    {id:7,grade:1,room:1,label:'ม.1/1'},{id:8,grade:2,room:1,label:'ม.2/1'}];
   if(sql.includes('FROM student_enrollments e')&&sql.includes('d.status AS attendance_status'))
    return [{grade:1,classroom_label:'ม.1/1',student_id:1,attendance_status:'present'},
     {grade:1,classroom_label:'ม.1/1',student_id:2,attendance_status:null},
     {grade:1,classroom_label:'ม.1/1',student_id:3,attendance_status:'late'},
     {grade:2,classroom_label:'ม.2/1',student_id:4,attendance_status:'absent'},
     {grade:2,classroom_label:'ม.2/1',student_id:5,attendance_status:'leave'}];
   if(sql.includes('FROM student_enrollments e')&&sql.includes('e.start_date,e.end_date'))
    return [{student_id:1,student_no:'EX00001',full_name:'นักเรียน ก',roll_no:1,
      start_date:'2026-11-01',end_date:'2026-11-04'},
     {student_id:2,student_no:'EX00002',full_name:'นักเรียน ข',roll_no:2,
      start_date:'2026-11-01',end_date:null}];
   if(sql.includes('FROM daily_attendance WHERE school_date BETWEEN'))
    return [{student_id:1,school_date:'2026-11-02',status:'present'},
     {student_id:1,school_date:'2026-11-04',status:'absent'},
     {student_id:2,school_date:'2026-11-03',status:'late'}];
   throw Error('unknown rows query '+sql);
  }
 };
 const S={deny:(roles,u)=>{if(!roles.includes(u?.role))throw C.err(403,'forbidden')}};
 const m={exports:{}};
 new Function('require','module','exports',src)(
  name=>({'./core.cjs':C,'./database.cjs':D,'./service.cjs':S})[name]||
   (()=>{throw Error('unknown import '+name)})(),m,m.exports);
 return {service:m.exports,queries,db:{}};
}
test('daily grade summary distinguishes unchecked from absence and uses date-effective enrollment',async()=>{
 const h=fixture();
 const r=await h.service.daily(h.db,{role:'teacher',id:8},'2026-11-07');
 assert.equal(r.read_only,true);
 assert.equal(r.total.enrolled,5);
 assert.equal(r.total.checked,4);
 assert.equal(r.total.unchecked,1);
 assert.equal(r.total.absent,1);
 assert.equal(r.total.present,1);
 assert.equal(r.total.present_percent,20);
 assert.equal(r.total.coverage_percent,80);
 assert.deepEqual(r.grades.map(g=>g.grade),[1,2]);
 assert.equal(r.grades[0].classroom_count,1);
 assert.equal(r.grades[0].completed_rooms,0,'unrecorded pupil means room is incomplete');
 assert.equal(r.total.classroom_count,2);
 assert.equal(r.total.completed_rooms,1);
 assert.match(h.queries.find(q=>q.sql.includes('attendance_status')).sql,/student_enrollments/);
 assert.ok(h.queries.every(q=>q.sql.startsWith('SELECT ')));
});
test('monthly table handles a student leaving the room: no attendance cells after transfer',async()=>{
 const h=fixture();
 const r=await h.service.monthly(h.db,{role:'teacher',id:8},7,2026,11);
 assert.equal(r.period.days,30);
 assert.equal(r.classroom.label,'ม.1/1');
 assert.equal(r.items.length,2);
 assert.equal(r.items[0].days[1],'present');
 assert.equal(r.items[0].days[3],'not_enrolled',
  'recorded absence after exit must NOT be falsely shown under old classroom');
 assert.equal(r.items[0].counts.absent,0);
 assert.equal(r.items[0].counts.checked,1);
 assert.equal(r.items[0].days[15],'not_enrolled');
 assert.equal(r.items[1].days[2],'late');
 assert.equal(r.items[1].days[15],'future');
 assert.equal(r.totals.present,1);
 assert.equal(r.totals.late,1);
 assert.ok(h.queries.every(q=>q.sql.startsWith('SELECT ')));
});
test('future/invalid dates and guardian access are denied before reading sensitive data',async()=>{
 const h=fixture();
 for(const value of ['2026-11-31','2026-12-01','2026-11-1','2026-99-99'])
  await assert.rejects(()=>h.service.daily(h.db,{role:'teacher'},value));
 await assert.rejects(()=>h.service.monthly(h.db,{role:'teacher'},7,2026,13),/report_invalid_month/);
 await assert.rejects(()=>h.service.monthly(h.db,{role:'student'},7,2026,11),/forbidden/);
 await assert.rejects(()=>h.service.classrooms(h.db,{role:'guardian'}),/forbidden/);
 assert.equal((await h.service.classrooms(h.db,{role:'admin'})).items.length,2);
 assert.ok(!h.queries.some(q=>/\b(UPDATE|INSERT|DELETE)\b/.test(q.sql)));
});
test('report bridge and native menu expose only GET read endpoints and styled printable report',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const shim=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const preview=fs.readFileSync(path.join(__dirname,'../src/legacy-preview.cjs'),'utf8');
 const ui=fs.readFileSync(path.join(__dirname,'../src/rd-care-attendance-visual-addon.js'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'../src/rd-care-attendance-showcase.css'),'utf8');
 for(const route of ['classrooms','daily','monthly']){
  assert.match(server,new RegExp("attendance-report/"+route));
  assert.match(shim,new RegExp("attendance-report/"+route));
 }
 assert.match(preview,/attendance-report-addon\.js/);
 assert.match(preview,/attendance-report\.css/);
 assert.match(preview,/attendanceReports/);
 assert.match(ui,/RDAttendanceReports=Object\.freeze/);
 assert.match(ui,/ห้องบันทึกครบ/);
 assert.match(ui,/win\.print\(\)/);
 const printCss=fs.readFileSync(path.join(__dirname,'../src/rd-care-attendance-print.css'),'utf8');
 assert.match(printCss,/@page rd-monthly \{size:A3 landscape/);
 assert.match(printCss,/@page rd-daily \{size:A4 portrait/);
 assert.match(preview,/attendance-report-addon\.js\?rd_visual=20261115_print_v2/);
 assert.match(preview,/attendance-print\.css/);
 assert.match(ui,/attendance-print\.css/);
 assert.match(ui,/const printStyleURL=new URL\('attendance-print\.css',root\)/);
 assert.match(ui,/report-signatures/);
 assert.match(ui,/print-legend/);
 assert.match(css,/rd-ar-month-table/);
 assert.match(css,/rd-ar-summary/);
 assert.doesNotMatch(src,/\b(db\.execute|D\.tx|INSERT INTO|UPDATE students|DELETE FROM)\b/);
});


// Exercise the exact print controller under a simulated popup. This verifies
// that reports are derived from confirmed API data and never embed student data
// as executable HTML. No network, PDF viewer, student file or live DB is used.
function printHarness(mode,data,{crest='https://www.ratsada.ac.th/images/symbol.png'}={}){
 const ui=fs.readFileSync(path.join(__dirname,'../src/rd-care-attendance-visual-addon.js'),'utf8');
 const start=ui.indexOf(' function printReport(report){');
 const end=ui.indexOf('\n function open(){',start);
 assert.ok(start>=0&&end>start,'print controller has stable function boundaries');
 const fragment=ui.slice(start,end);
 const printed={html:'',calls:0,alerts:[],buttons:new Map()};
 const pop={
  closed:false,
  document:{
   fonts:{ready:Promise.resolve()},
   readyState:'complete',
   open(){},
   write(html){printed.html=String(html)},
   close(){},
   getElementById(id){
    return {addEventListener(type,handler){printed.buttons.set(id+':'+type,handler)}};
   }
  },
  addEventListener(){},
  close(){pop.closed=true},
  print(){printed.calls++}
 };
 const document={
  baseURI:'https://ratsada.ac.th/web/rd-care/',
  location:{origin:'https://ratsada.ac.th'},
  querySelector(key){if(key==='.rd-school-crest')return {getAttribute(){return crest}};
   return null}
 };
 const win={open(){return pop}};
 const reportState={mode,daily:mode==='daily'?data:null,
  monthly:mode==='monthly'?data:null,rooms:[{grade:1,label:'ม.1/1'},{grade:2,label:'ม.2/1'}]};
 const printReport=new Function('reportState','window','document','fmt','dateLong',
  'root','gradeLabel','alert',fragment+'\nreturn printReport;')(
  reportState,win,document,
  value=>Number(value||0).toLocaleString('th-TH'),
  ()=> 'ศุกร์ที่ 13 พฤศจิกายน 2569',
  'https://ratsada.ac.th/web/rd-care/',
  grade=> 'ม.'+grade,
  value=>printed.alerts.push(value));
 const call=()=>printReport({children:[{}]});
 return {printed,call,pop,reportState};
}
const printDailyFixture=()=>({
 ok:true,read_only:true,school_date:'2026-11-13',
 total:{enrolled:10,checked:8,present:6,leave:1,late:1,absent:0,
  unchecked:2,present_percent:60,coverage_percent:80,
  completed_rooms:1,classroom_count:2},
 grades:[
  {grade:1,enrolled:6,checked:5,present:4,leave:1,late:0,
   absent:0,unchecked:1,present_percent:66.67,coverage_percent:83.33,
   completed_rooms:0,classroom_count:1},
  {grade:2,enrolled:4,checked:3,present:2,leave:0,late:1,
   absent:0,unchecked:1,present_percent:50,coverage_percent:75,
   completed_rooms:1,classroom_count:1}
 ]
});
const printMonthFixture=()=>({
 ok:true,read_only:true,
 period:{from:'2026-11-01',year:2026,month:11,days:30},
 classroom:{id:7,label:'ม.1/1'},
 totals:{present:2,leave:1,late:1,absent:0,unchecked:12},
 items:[{student_no:'SAMPLE01',roll_no:1,full_name:'เด็กหญิง ทดสอบ',
  days:['present','leave','unchecked','not_enrolled',
    ...Array.from({length:26},()=> 'future')],
  counts:{present:1,leave:1,late:0,absent:0},present_percent:50},
  {student_no:'SAMPLE02',roll_no:2,full_name:'เด็กชาย <img src=x onerror=alert(1)>',
  days:['present','late',...Array.from({length:28},()=> 'future')],
  counts:{present:1,leave:0,late:1,absent:0},present_percent:50}
 ]
});
test('A4 daily print shows real grade counts, clear legend, totals and meaningful bars, without fake gender columns',async()=>{
 const h=printHarness('daily',printDailyFixture());
 h.call();await new Promise(resolve=>setImmediate(resolve));
 const html=h.printed.html;
 assert.match(html,/class="daily"/);
 assert.match(html,/โรงเรียนรัษฎา/);
 assert.match(html,/รายงานสถิติการมาเรียนรายวัน/);
 assert.match(html,/โรงเรียนรัษฎา · ข้อมูลจากระบบเช็กชื่อจริง/);
 assert.match(html,/นักเรียนในทะเบียน/);
 assert.match(html,/ห้องบันทึกครบ 1\/2 ห้อง/);
 assert.match(html,/สรุปแยกตามระดับชั้น/);
 assert.match(html,/class="chart-row"/);
 assert.match(html,/<svg class="bar-svg"/);
 assert.match(html,/ยังไม่เช็กชื่อ/);
 assert.match(html,/ไม่ได้แยกลาป่วยและลากิจ/);
 assert.doesNotMatch(html,/นักเรียนชาย|นักเรียนหญิง/);
 assert.equal(h.printed.calls,1);
});
test('A3 monthly print keeps full day columns, escape user data, and labels student movement',async()=>{
 const h=printHarness('monthly',printMonthFixture());
 h.call();await new Promise(resolve=>setImmediate(resolve));
 const html=h.printed.html;
 assert.match(html,/class="monthly"/);
 assert.match(html,/แบบบันทึกการมาเรียนรายเดือน/);
 assert.match(html,/ตารางบันทึกการมาเรียนประจำเดือน/);
 assert.match(html,/ม\.1\/1/);
 assert.match(html,/<th class="day"><b>30<\/b>/);
 assert.match(html,/class="day-status s-not_enrolled"/);
 assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
 assert.doesNotMatch(html,/<img src=x onerror=/);
 assert.match(html,/ครั้งที่บันทึก/);
 assert.equal(h.printed.calls,1);
});
test('Print HTML uses same-origin external CSS instead of blocked inline styles/scripts',()=>{
 const h=printHarness('daily',printDailyFixture());
 h.call();
 const html=h.printed.html;
 assert.match(html,/href="https:\/\/ratsada\.ac\.th\/web\/rd-care\/attendance-print\.css"/);
 assert.match(html,/rd-care-thsarabun\.css/);
 assert.doesNotMatch(html,/<style\b|<script\b|style="/i);
 assert.equal(h.printed.buttons.has('rdPrintNow:click'),true);
 assert.equal(h.printed.buttons.has('rdPrintClose:click'),true);
 const css=fs.readFileSync(path.join(__dirname,'../src/rd-care-attendance-print.css'),'utf8');
 assert.match(css,/@page rd-daily \{size:A4 portrait/);
 assert.match(css,/@page rd-monthly \{size:A3 landscape/);
 assert.match(css,/thead\{display:table-header-group\}/);
 assert.match(css,/\.report-table tbody tr:nth-child\(even\)/);
 assert.match(css,/print-color-adjust:exact/);
 const preview=fs.readFileSync(path.join(__dirname,'../src/legacy-preview.cjs'),'utf8');
 assert.match(preview,/'attendance-print\.css':'rd-care-attendance-print\.css'/);
});
test('Print refuses stale/unverified source data instead of fabricating a report',()=>{
 const invalid=printDailyFixture();invalid.read_only=false;
 const h=printHarness('daily',invalid);
 h.call();
 assert.equal(h.printed.html,'');
 assert.equal(h.printed.calls,0);
 const missing=printHarness('monthly',null);
 missing.call();
 assert.equal(missing.printed.html,'');
});


test('live print CSS is served with same-origin CSP and no-store, inaccessible in LAB',()=>{
 const {preview}=require('../src/legacy-preview.cjs');
 function visit(mode,method='GET'){
  const captured={status:null,headers:{},body:''};
  const cfg={mount:'/web/rd-care',env:{
   RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
  }};
  const req={method};
  const res={writeHead(status,headers){captured.status=status;captured.headers=headers},
   end(body){captured.body=String(body||'')}};
  const handled=preview(req,res,{pathname:'/original-ui/attendance-print.css'},cfg,
   ()=>({'Content-Security-Policy':"default-src 'self'; style-src 'self'"}),
   (_res,status,value)=>{captured.status=status;captured.body=JSON.stringify(value);return true});
  assert.equal(handled,true);
  return captured;
 }
 const live=visit('live');
 assert.equal(live.status,200);
 assert.match(live.headers['Content-Type'],/text\/css/);
 assert.equal(live.headers['Cache-Control'],'no-store');
 assert.match(live.body,/@page rd-daily/);
 assert.match(live.body,/\.report-signatures/);
 assert.equal(visit('live','HEAD').body,'');
 assert.equal(visit('lab').status,404);
});
