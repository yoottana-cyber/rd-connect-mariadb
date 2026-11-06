'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Report=require('../src/legacy-affairs-report-live.cjs');
const D=require('../src/database.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const originalRoot=path.resolve(__dirname,'../legacy-original-web');
const actor={id:3,role:'affairs'},admin={id:1,role:'admin'};
const schoolRows=[
 {student_id:11,student_no:'0019460',full_name:'นักเรียน ก',grade:3,room:8,
  classroom_id:38,classroom_label:'ม.3/8',conduct_period:'10',
  adjustment_period:'4',merit_period:'7',conduct_all:'20',adjustment_all:'5',
  remaining_all:'15',reprimand_count:'1',probation_count:'0',active_cases:'1',
  resolved_cases:'0',cancelled_cases:'0'},
 {student_id:12,student_no:'0019461',full_name:'นักเรียน ข',grade:3,room:8,
  classroom_id:38,classroom_label:'ม.3/8',conduct_period:'4',
  adjustment_period:'2',merit_period:'8',conduct_all:'5',adjustment_all:'5',
  remaining_all:'0',reprimand_count:'0',probation_count:'1',active_cases:'0',
  resolved_cases:'1',cancelled_cases:'0'},
 {student_id:13,student_no:'0019470',full_name:'นักเรียน ค',grade:3,room:9,
  classroom_id:39,classroom_label:'ม.3/9',conduct_period:'0',
  adjustment_period:'0',merit_period:'0',conduct_all:'0',adjustment_all:'0',
  remaining_all:'0',reprimand_count:'0',probation_count:'0',active_cases:'0',
  resolved_cases:'0',cancelled_cases:'0'}
];
function rig({rows=schoolRows,classroom=null}={}){
 const oldRows=D.rows,oldOne=D.one,calls=[];
 D.rows=async(_db,sql,args)=>{
  calls.push({sql,args});
  assert.match(sql,/FROM students s JOIN classrooms c/);
  assert.match(sql,/LEFT JOIN/);
  assert.match(sql,/FROM score_entries WHERE is_void=0/);
  assert.match(sql,/FROM affairs_cases WHERE school_date BETWEEN \? AND \?/);
  assert.match(sql,/GREATEST\(0/);
  assert.match(sql,/s\.active=1/);
  return rows;
 };
 D.one=async(_db,sql,args)=>{
  calls.push({sql,args});return classroom||{id:38,grade:3};
 };
 return {calls,restore(){D.rows=oldRows;D.one=oldOne}};
}
const input={from:'2026-11-01',to:'2026-11-05',grade:'3',classroom_id:'0'};
test('current roster, period score points and case statuses aggregate correctly per room',async()=>{
 const fixture=rig();
 try{
  const result=await Report.report({},actor,input);
  assert.equal(result.read_only,true);
  assert.equal(result.filters.grade,3);
  assert.equal(result.summary.students,3);
  assert.equal(result.summary.conduct_period,14);
  assert.equal(result.summary.adjustment_period,6);
  assert.equal(result.summary.merit_period,15);
  assert.equal(result.summary.remaining_all,15);
  assert.equal(result.summary.reprimand_count,1);
  assert.equal(result.summary.probation_count,1);
  assert.equal(result.summary.active_cases,1);
  assert.equal(result.summary.resolved_cases,1);
  assert.equal(result.summary.students_with_conduct,2);
  assert.equal(result.summary.students_with_cases,2);
  assert.equal(result.rooms.length,2);
  assert.deepEqual(result.rooms.map(x=>x.students),[2,1]);
  assert.equal(result.students[0].student_no,'0019460');
  assert.equal(result.students[0].conduct_period,10);
  assert.equal(result.students[0].remaining_all,15,
   'current remaining score is lifetime, not report-period conduct minus adjustment');
  assert.equal(result.score_period_basis,'score_entries.created_at (database session time)');
  assert.equal(result.case_period_basis,'affairs_cases.school_date');
  assert.equal(result.case_state_basis,'current_case_state');
  assert.equal(fixture.calls.length,1);
  assert.deepEqual(fixture.calls[0].args.slice(0,8),Array(4).fill(['2026-11-01','2026-11-05']).flat());
  assert.deepEqual(fixture.calls[0].args.slice(8),[3,3,null,null]);
  assert.ok(!fixture.calls.some(x=>/\b(INSERT|UPDATE|DELETE|DROP)\b/i.test(x.sql)));
 }finally{fixture.restore()}
});
test('report is restricted to affairs/admin; teacher, student and guardian are denied before SQL',async()=>{
 const fixture=rig();
 try{
  for(const role of ['teacher','student','guardian']){
   await assert.rejects(()=>Report.report({}, {id:12,role},input),{code:'forbidden'});
  }
  assert.equal(fixture.calls.length,0);
  const result=await Report.report({},admin,input);
  assert.equal(result.summary.students,3);
 }finally{fixture.restore()}
});
test('date, grade, classroom and range are validated before queries',()=>{
 assert.throws(()=>Report.filters({from:'2026-11-05',to:'2026-11-01'}),{code:'invalid_report_period'});
 assert.throws(()=>Report.filters({from:'2024-01-01',to:'2026-11-05'}),{code:'invalid_report_period'});
 assert.throws(()=>Report.filters({from:'2026-11-01',to:'2026-11-40'}),{code:'invalid_date'});
 assert.throws(()=>Report.filters({from:'2026-11-01',to:'2026-11-05',grade:'7'}),{code:'invalid_report_grade'});
 assert.throws(()=>Report.filters({from:'2026-11-01',to:'2026-11-05',classroom_id:'1 OR 1=1'}),{code:'invalid_id'});
});
test('classroom and grade mismatch is rejected without exposing student rows',async()=>{
 const fixture=rig({classroom:{id:38,grade:3}});
 try{
  await assert.rejects(()=>Report.report({},admin,{...input,grade:'2',classroom_id:'38'}),
   {code:'report_classroom_grade_mismatch'});
  assert.equal(fixture.calls.length,1);
 }finally{fixture.restore()}
});
test('limit prevents silent truncation if school outgrows 5000 active students',async()=>{
 const fixture=rig({rows:Array(5001).fill(schoolRows[0])});
 try{
  await assert.rejects(()=>Report.report({},admin,input),{code:'affairs_report_too_large'});
 }finally{fixture.restore()}
});
function transpile(s){return s.replace(/^import .*;$/gm,'').replace(/^export /gm,'')}
function localModule(file,args={}){
 const s=fs.readFileSync(path.join(originalRoot,file),'utf8');
 const names=Object.keys(args);
 return (new Function(...names,transpile(s)+'\nreturn {buildAffairsReportXlsx,createAffairsReportPanel,printAffairsReport};'))(...Object.values(args));
}
function zipEntry(bytes,name){
 const buf=Buffer.from(bytes);
 let pos=0;
 while(pos+30<buf.length&&buf.readUInt32LE(pos)===0x04034b50){
  const len=buf.readUInt32LE(pos+18),fnLen=buf.readUInt16LE(pos+26),
   extra=buf.readUInt16LE(pos+28);
  const filename=buf.subarray(pos+30,pos+30+fnLen).toString('utf8');
  const start=pos+30+fnLen+extra;
  if(filename===name)return buf.subarray(start,start+len).toString('utf8');
  pos=start+len;
 }
 throw Error('File not in XLSX: '+name);
}
test('report exports a real three-sheet XLSX, keeps leading-zero numbers and escapes formulas',()=>{
 const source=fs.readFileSync(path.join(originalRoot,'affairs-report-xlsx.js'),'utf8');
 const exported=new Function(transpile(source)+'\nreturn buildAffairsReportXlsx;')();
 const report={read_only:true,filters:{from:'2026-11-01',to:'2026-11-05',grade:3},
  generated_at:'2026-11-05T12:00:00Z',
  summary:{...Report.emptyTotals(),students:1,conduct_period:10},
  rooms:[{...Report.emptyTotals(),classroom_label:'ม.3/8',grade:3,students:1,conduct_period:10}],
  students:[{student_no:'0019460',full_name:'=HYPERLINK("http://bad") <script>',classroom_label:'ม.3/8',
   grade:3,...Report.emptyTotals(),conduct_period:10}]
 };
 const bytes=exported(report);
 assert.equal(Buffer.from(bytes).readUInt32LE(0),0x04034b50,'must be XLSX OOXML ZIP');
 const workbook=zipEntry(bytes,'xl/workbook.xml');
 assert.match(workbook,/sheet name="Classrooms"/);
 assert.match(workbook,/sheet name="Students"/);
 assert.match(workbook,/sheet name="Notes"/);
 const students=zipEntry(bytes,'xl/worksheets/sheet2.xml');
 assert.match(students,/<t>0019460<\/t>/);
 assert.match(students,/&lt;script&gt;/);
 assert.doesNotMatch(students,/<f>/,'no formula injection');
 assert.match(students,/HYPERLINK/);
 const notes=zipEntry(bytes,'xl/worksheets/sheet3.xml');
 assert.match(notes,/ช่วงวันที่/);
 assert.match(notes,/ข้อมูลส่วนบุคคลนักเรียน/);
});
test('original Student Affairs reports tab and native UI preserve prior menu and score click',async()=>{
 const original=fs.readFileSync(path.join(originalRoot,'student-affairs.js'),'utf8');
 const app=fs.readFileSync(path.join(originalRoot,'app.js'),'utf8');
 const adapted=Live.cleanLiveUi('student-affairs.js',original);
 const current=Live.cleanLiveUi('app.js',app);
 assert.match(adapted,/RD_AFFAIRS_REPORT_V25/);
 assert.match(adapted,/\['reports','🧾','รายงานฝ่ายกิจการ'\]/);
 assert.match(adapted,/if\(tab==='reports'\)return createAffairsReportPanel\(\{api,frame,bind,rooms,toast\}\)\.load\(\)/);
 assert.match(adapted,/from '\.\/affairs-report\.js\?rd_affairs_trends=20261105_v26'/);
 assert.match(adapted,/await showMonitorDetail\(\)/);
 assert.match(adapted,/id="affairsMonitorRoom"/);
 assert.match(adapted,/data-affairs-case-notify/);
 assert.match(current,/student-affairs\.js\?rd_affairs_trends=20261105_v26/);
 assert.equal(Live.cleanLiveUi('student-affairs.js',adapted),adapted);
 assert.doesNotThrow(()=>new Function(transpile(adapted)));
});
test('report UI fetches school data once, provides grade/room/date filters and prints escaped student names',async()=>{
 const source=fs.readFileSync(path.join(originalRoot,'affairs-report.js'),'utf8');
 let printHtml='',frames=[];
 const window={open:()=>({
  document:{open(){},write(s){printHtml=s},close(){}},
  focus(){},print(){}})};
 const nodes=new Map([['#rdAffairsReportStudentArea',{innerHTML:''}]]);
 const document={querySelector:key=>nodes.get(key)||null};
 const downloadAffairsReportXlsx=()=>{};
 const lib=new Function('document','window','downloadAffairsReportXlsx',
  transpile(source)+'\nreturn {createAffairsReportPanel,printAffairsReport};')(
   document,window,downloadAffairsReportXlsx);
 const handlers=new Map(),calls=[],toasts=[];
 const item={student_id:'11',student_no:'0019460',full_name:'<img src=x onerror=evil()>',
  grade:3,room:8,classroom_id:'38',classroom_label:'ม.3/8',
  ...Report.emptyTotals(),students:1,conduct_period:10,remaining_all:10};
 const result={read_only:true,filters:{from:'2026-11-01',to:'2026-11-05',grade:3,classroom_id:null},
  summary:{...Report.emptyTotals(),students:1,conduct_period:10,remaining_all:10},
  rooms:[{...item,students:1}],
  students:[item]};
 const panel=lib.createAffairsReportPanel({
  api:async url=>{calls.push(url);return result},
  frame:html=>frames.push(html),
  bind:(selector,event,fn)=>handlers.set(selector+':'+event,fn),
  rooms:()=>[{id:38,grade:3,room:8,label:'ม.3/8'}],
  toast:(msg)=>toasts.push(msg)
 });
 await panel.load();
 assert.equal(calls.length,2);
 assert.match(calls[0],/^\/api\/affairs\/report\?/);
 assert.match(calls[1],/^\/api\/affairs\/report\/trends\?/);
 assert.match(frames.at(-1),/id="rdAffairsReportForm"/);
 assert.match(frames.at(-1),/ส่งออก Excel \(\.xlsx\)/);
 assert.match(frames.at(-1),/พิมพ์ \/ บันทึก PDF/);
 assert.match(frames.at(-1),/ม\.3\/8/);
 assert.match(nodes.get('#rdAffairsReportStudentArea').innerHTML,/&lt;img src=x onerror=evil\(\)&gt;/);
 assert.doesNotMatch(nodes.get('#rdAffairsReportStudentArea').innerHTML,/<img src=x/);
 lib.printAffairsReport(result);
 assert.match(printHtml,/รายงานฝ่ายกิจการนักเรียน โรงเรียนรัษฎา/);
 assert.match(printHtml,/&lt;img src=x/);
 assert.match(printHtml,/@page\{size:A4 landscape/);
});
test('legacy browser API maps reports to secured read route with original query',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const prefix='/web/rd-connect-rebuild-lab/',calls=[];
 const window={fetch:async(url,opt={})=>{
  calls.push({url,opt});return new Response(JSON.stringify({ok:true,items:[]}));
 }};
 vm.runInNewContext(source,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+prefix+'compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+prefix,origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console});
 await window.fetch(prefix+'api/affairs/report?from=2026-11-01&to=2026-11-05&grade=3&classroom_id=38');
 assert.equal(calls[0].url,prefix+'api/legacy-preview/affairs/report?from=2026-11-01&to=2026-11-05&grade=3&classroom_id=38');
 assert.equal(calls[0].opt.credentials,'same-origin');
 assert.equal(calls[0].opt.cache,'no-store');
});
