'use strict';
// Offline verification only; does not connect to school MariaDB.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Report=require('../src/legacy-affairs-report-live.cjs');
const D=require('../src/database.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const admin={id:1,role:'admin'},affairs={id:2,role:'affairs'},teacher={id:3,role:'teacher'};
const f={from:'2026-11-01',to:'2026-11-07',grade:'3',classroom_id:'38'};
const sample={enrolled:120,checked:116,present:103,absent:8,leave_count:3,late:2};
function stub(data=sample,{room={id:38,grade:3}}={}){
 const saved=D.one,calls=[];
 D.one=async(db,sql,args=[])=>{
  calls.push({sql,args});
  if(sql.startsWith('SELECT id,grade FROM classrooms'))return room;
  if(sql.includes('COUNT(DISTINCT e.student_id)'))return data;
  throw Error('Unexpected SQL '+sql);
 };
 return {calls,restore(){D.one=saved}};
}
test('executive snapshot uses as-of-date enrolled roster, not current student room',async()=>{
 const m=stub();
 try{
  const v=await Report.attendanceSnapshot({},admin,f);
  assert.equal(v.read_only,true);
  assert.equal(v.school_date,'2026-11-07');
  assert.equal(v.enrolled,120);
  assert.equal(v.checked,116);
  assert.equal(v.unchecked,4);
  assert.equal(v.present,103);
  assert.equal(v.absent,8);
  assert.equal(v.leave_count,3);
  assert.equal(v.late,2);
  assert.equal(v.coverage_percent,96.67);
  assert.equal(v.roster_basis,'student_enrollments_on_school_date');
  const q=m.calls[1];
  assert.match(q.sql,/FROM student_enrollments e/);
  assert.match(q.sql,/JOIN classrooms c ON c.id=e.classroom_id/);
  assert.match(q.sql,/COUNT\(DISTINCT e.student_id\)/);
  assert.match(q.sql,/LEFT JOIN daily_attendance d ON d.student_id=e.student_id AND d.school_date=\?/);
  assert.match(q.sql,/e.start_date<=\?/);
  assert.match(q.sql,/e.end_date>\?/);
  assert.doesNotMatch(q.sql,/JOIN students s ON s.classroom_id/);
  assert.match(q.sql,/e.id=\(\s*SELECT x.id FROM student_enrollments x/);
  assert.match(q.sql,/ORDER BY x.start_date DESC,x.id DESC LIMIT 1/);
  assert.deepEqual(q.args,['2026-11-07','2026-11-07','2026-11-07',
   '2026-11-07','2026-11-07',3,3,'38','38']);
 }finally{m.restore()}
});
test('the report distinguishes no attendance records from absent students',async()=>{
 const m=stub({enrolled:100,checked:0,present:0,absent:0,leave_count:0,late:0});
 try{
  const v=await Report.attendanceSnapshot({},affairs,{...f,classroom_id:'0',grade:'0'});
  assert.equal(v.unchecked,100);assert.equal(v.absent,0);assert.equal(v.coverage_percent,0);
  assert.equal(m.calls.length,1);
 }finally{m.restore()}
});
test('empty school or empty filtered grade returns zero without NaN',async()=>{
 const m=stub({enrolled:0,checked:0,present:0,absent:0,leave_count:0,late:0});
 try{
  const result=await Report.attendanceSnapshot({},admin,{...f,classroom_id:'0'});
  assert.equal(result.coverage_percent,0);
  assert.equal(result.unchecked,0);
 }finally{m.restore()}
});
test('reject impossible or corrupted aggregate statistics rather than misleading leadership',async()=>{
 for(const row of [
  {...sample,checked:121},
  {...sample,present:999},
  {...sample,absent:-1},
  {...sample,checked:111},
  {...sample,checked:'not a number'}
 ]){
  const m=stub(row);
  try{await assert.rejects(()=>Report.attendanceSnapshot({},admin,f),{code:'invalid_attendance_snapshot'})}
  finally{m.restore()}
 }
});
test('role and date checks reject requests before reading identifiable school data',async()=>{
 const m=stub();
 try{
  for(const u of [teacher,{id:4,role:'student'},{id:5,role:'guardian'}])
   await assert.rejects(()=>Report.attendanceSnapshot({},u,f),{code:'forbidden'});
  for(const params of [
   {...f,from:'2026-11-08',to:'2026-11-07'},
   {...f,to:'2099-01-01'},
   {...f,classroom_id:'38 OR 1=1'}
  ])await assert.rejects(()=>Report.attendanceSnapshot({},admin,params));
  assert.equal(m.calls.length,0);
 }finally{m.restore()}
});
test('grade mismatch prevents access to filtered classroom data',async()=>{
 const m=stub(sample,{room:{id:38,grade:4}});
 try{
  await assert.rejects(()=>Report.attendanceSnapshot({},admin,f),{code:'report_classroom_grade_mismatch'});
  assert.equal(m.calls.length,1);
 }finally{m.restore()}
});
test('API and compatibility routes remain GET-only and under existing session authorization',()=>{
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const compat=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 assert.match(server,/api\/legacy-preview\/affairs\/report\/attendance/);
 assert.match(server,/LegacyAffairsReport\.attendanceSnapshot\(db,u/);
 assert.match(compat,/method==='GET'&&route==='affairs\/report\/attendance'/);
 assert.match(compat,/legacy-preview\/affairs\/report\/attendance/);
});
function original(file){return fs.readFileSync(path.resolve(__dirname,'../legacy-original-web',file),'utf8')}
const transpile=s=>s.replace(/^import .*;$/gm,'').replace(/^export /gm,'');
test('served reports preserve original UI while correcting historical trend wording',()=>{
 const panel=Live.cleanLiveUi('affairs-report.js',original('affairs-report.js'));
 const xlsx=Live.cleanLiveUi('affairs-report-xlsx.js',original('affairs-report-xlsx.js'));
 assert.match(panel,/RD_EXECUTIVE_ATTENDANCE_SNAPSHOT_V1/);
 assert.match(xlsx,/RD_EXECUTIVE_EXCEL_NOTES_V1/);
 assert.doesNotMatch(original('affairs-report.js'),/RD_EXECUTIVE_ATTENDANCE_SNAPSHOT_V1/);
 assert.equal(Live.cleanLiveUi('affairs-report.js',panel),panel);
 assert.equal(Live.cleanLiveUi('affairs-report-xlsx.js',xlsx),xlsx);
 assert.match(panel,/ห้องเรียนยึดตามประวัติสังกัด ณ วันเกิดเหตุ/);
 assert.doesNotMatch(panel,/ห้องเรียนยึดตามทะเบียนนักเรียนปัจจุบัน<\/p>/);
 assert.doesNotThrow(()=>new Function(transpile(panel)));
 assert.doesNotThrow(()=>new Function(transpile(xlsx)));
});
test('executive attendance appears on existing report page and printed summary',async()=>{
 let html='',printed='',urls=[];
 const panel=Live.cleanLiveUi('affairs-report.js',original('affairs-report.js'));
 const lib=new Function('document','window','downloadAffairsReportXlsx',transpile(panel)+
  '\nreturn {createAffairsReportPanel,printAffairsReport};')(
  {querySelector:()=>null},
  {open:()=>({document:{open(){},write(v){printed=v},close(){}},focus(){},print(){}})},
  ()=>{});
 const data={read_only:true,filters:{from:f.from,to:f.to,grade:3,classroom_id:'38'},
  summary:{students:120},rooms:[],students:[],trends:null};
 const api=async url=>{
  urls.push(url);
  if(url.includes('/report/attendance?'))return {read_only:true,school_date:new URL('https://local'+url).searchParams.get('to'),
   ...sample,unchecked:4,coverage_percent:96.67};
  if(url.includes('/report/trends?'))return {read_only:true,months:[],categories:[],summary:{}};
  if(url.includes('/report?'))return data;
  throw Error('Unexpected API '+url);
 };
 await lib.createAffairsReportPanel({api,frame:v=>{html=v},bind:()=>{},
  rooms:()=>[{id:38,grade:3,room:8,label:'ม.3/8'}],toast:()=>{}}).load();
 assert.match(html,/สรุปเช็กชื่อรายวัน ณ วันที่เลือก|เช็กชื่อรายวัน ณ วันที่/);
 assert.match(html,/ยังไม่บันทึก/);
 assert.match(html,/อัตราการบันทึกเช็กชื่อ/);
 assert.ok(urls.some(x=>x.includes('/api/affairs/report/attendance?')));
 lib.printAffairsReport({...data,attendance_snapshot:{read_only:true,school_date:f.to,...sample,
  unchecked:4,coverage_percent:96.67}});
 assert.match(printed,/เช็กชื่อรายวัน ณ วันที่/);
 assert.match(printed,/ยังไม่เช็กชื่อไม่ถือเป็นขาดเรียน/);
});
function zipEntry(bytes,name){
 const buf=Buffer.from(bytes);let pos=0;
 while(pos+30<buf.length&&buf.readUInt32LE(pos)===0x04034b50){
  const n=buf.readUInt16LE(pos+26),extra=buf.readUInt16LE(pos+28);
  const entry=buf.subarray(pos+30,pos+30+n).toString('utf8');
  const value=pos+30+n+extra,len=buf.readUInt32LE(pos+18);
  if(entry===name)return buf.subarray(value,value+len).toString('utf8');
  pos=value+len;
 }
 throw Error('Not in XLSX: '+name);
}
test('existing native XLSX notes include dated attendance but preserve the 4-sheet workbook',()=>{
 const source=Live.cleanLiveUi('affairs-report-xlsx.js',original('affairs-report-xlsx.js'));
 const build=new Function(transpile(source)+'\nreturn buildAffairsReportXlsx;')();
 const report={read_only:true,summary:{students:120},students:[],rooms:[],filters:f,
  attendance_snapshot:{read_only:true,school_date:f.to,...sample,unchecked:4,coverage_percent:96.67}};
 const out=build(report);
 const notes=zipEntry(out,'xl/worksheets/sheet3.xml');
 assert.match(notes,/เช็กชื่อรายวัน ณ วันที่/);
 assert.match(notes,/อัตราบันทึกเช็กชื่อ/);
 assert.match(notes,/นักเรียนในวันที่เลือก/);
 assert.match(notes,/ต่างจากคะแนนที่ใช้ห้องปัจจุบัน/);
 const book=zipEntry(out,'xl/workbook.xml');
 assert.match(book,/sheet name="Classrooms"/);
 assert.match(book,/sheet name="Students"/);
 assert.match(book,/sheet name="Notes"/);
 assert.match(book,/sheet name="Trends"/);
 assert.doesNotMatch(notes,/<f>/);
});
