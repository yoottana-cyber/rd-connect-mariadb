'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Report=require('../src/legacy-affairs-report-live.cjs');
const D=require('../src/database.cjs');
const originalRoot=path.resolve(__dirname,'../legacy-original-web');
const dates={from:'2026-09-15',to:'2026-11-05',grade:'3',classroom_id:'38'};
function fixture(rows,room={id:38,grade:3}){
 const priorRows=D.rows,priorOne=D.one,calls=[];
 D.rows=async(_db,sql,args)=>{
  calls.push({sql,args});return rows;
 };
 D.one=async(_db,sql,args)=>{
  calls.push({sql,args});return room;
 };
 return {calls,restore(){D.rows=priorRows;D.one=priorOne}};
}
test('monthly trends include empty months, classify truancy separately and keep zero-score incidents',async()=>{
 const src=[
  {ym:'2026-09',category:'minor',rule_title:'การแต่งกาย',events:3,warnings:2,points_deducted:5},
  {ym:'2026-09',category:'truancy',rule_title:'หนีเรียน',events:2,warnings:0,points_deducted:20},
  {ym:'2026-11',category:'minor',rule_title:'การแต่งกาย',events:4,warnings:1,points_deducted:15},
  {ym:'2026-11',category:'unclassified',rule_title:'ไม่ระบุเกณฑ์',events:1,warnings:1,points_deducted:0},
  {ym:'2026-11',category:'serious',rule_title:'ทำผิดระเบียบ',events:1,warnings:0,points_deducted:15}
 ];
 const p=fixture(src);
 try{
  const result=await Report.trends({}, {id:1,role:'affairs'},dates);
  assert.equal(result.read_only,true);
  assert.equal(result.filters.classroom_id,'38');
  assert.deepEqual(result.months.map(x=>x.month),['2026-09','2026-10','2026-11']);
  assert.deepEqual(result.months.map(x=>x.events),[5,0,6]);
  assert.deepEqual(result.months.map(x=>x.warnings),[2,0,2]);
  assert.equal(result.summary.events,11);
  assert.equal(result.summary.warnings,4);
  assert.equal(result.summary.points_deducted,55);
  assert.equal(result.categories.find(x=>x.category==='minor').events,7);
  assert.equal(result.categories.find(x=>x.category==='truancy').events,2);
  assert.equal(result.categories.find(x=>x.category==='unclassified').events,1);
  assert.equal(result.top_rules[0].rule_title,'การแต่งกาย');
  assert.equal(result.top_rules[0].events,7);
  assert.equal(result.incident_date_basis,'behavior_incidents.school_date');
  assert.equal(p.calls.length,2);
  const q=p.calls[1];
  assert.match(q.sql,/FROM behavior_incidents b/);
  assert.match(q.sql,/b\.is_void=0/);
  assert.match(q.sql,/b\.school_date BETWEEN \? AND \?/);
  assert.match(q.sql,/JOIN students s ON s.id=b.student_id/);
   assert.match(q.sql,/JOIN classrooms c ON c.id=\\(/);
   assert.match(q.sql,/SELECT e.classroom_id FROM student_enrollments e/);
   assert.match(q.sql,/e.student_id=b.student_id AND e.start_date<=b.school_date/);
   assert.match(q.sql,/e.end_date>b.school_date/);
   assert.match(q.sql,/ORDER BY e.start_date DESC,e.id DESC LIMIT 1/);
   assert.doesNotMatch(q.sql,/JOIN student_enrollments e ON/);
   assert.doesNotMatch(q.sql,/s.active=1/);
   assert.equal(result.classroom_basis,'student_enrollments_on_incident_date');
  assert.match(q.sql,/LEFT JOIN conduct_rules cr ON cr.id=b.rule_id/);
  assert.match(q.sql,/b\.source='truancy'/);
  assert.match(q.sql,/b\.points_applied=0/);
  assert.deepEqual(q.args,['2026-09-15','2026-11-05',3,3,'38','38']);
  assert.ok(!p.calls.some(x=>/\b(?:INSERT|UPDATE|DELETE|DROP)\b/i.test(x.sql)));
 }finally{p.restore()}
});
test('only affairs/admin access trends and invalid input rejected before queries',async()=>{
 const p=fixture([]);
 try{
  for(const role of ['teacher','student','guardian']){
   await assert.rejects(()=>Report.trends({}, {id:2,role},dates),{code:'forbidden'});
  }
  assert.equal(p.calls.length,0);
  await assert.rejects(()=>Report.trends({}, {id:1,role:'admin'},{
    ...dates,from:'2023-01-01'}),{code:'invalid_report_period'});
  assert.equal(p.calls.length,0);
 }finally{p.restore()}
});
test('invalid grade/classroom pair is rejected without fetching sensitive data',async()=>{
 const p=fixture([],{id:38,grade:2});
 try{
  await assert.rejects(()=>Report.trends({}, {id:1,role:'admin'},dates),
   {code:'report_classroom_grade_mismatch'});
  assert.equal(p.calls.length,1);
 }finally{p.restore()}
});
test('unexpected result, oversized result and invalid point counts fail closed',async()=>{
 for(const rows of [
  [{ym:'2026-09',category:'typo',rule_title:'x',events:1,warnings:0,points_deducted:0}],
  [{ym:'2026-09',category:'minor',rule_title:'x',events:1,warnings:2,points_deducted:0}],
  Array(10001).fill({ym:'2026-09',category:'minor',rule_title:'x',events:1,
   warnings:0,points_deducted:0})
 ]){
  const p=fixture(rows);
  try{
   await assert.rejects(()=>Report.trends({}, {id:1,role:'admin'},dates),
    {code:rows.length>10000?'report_trends_too_large':'invalid_trend_result'});
  }finally{p.restore()}
 }
});
function transpile(s){return s.replace(/^import .*;$/gm,'').replace(/^export /gm,'')}
function file(pathName){return fs.readFileSync(path.join(originalRoot,pathName),'utf8')}
function entry(bytes,name){
 const b=Buffer.from(bytes);let pos=0;
 while(pos+30<b.length&&b.readUInt32LE(pos)===0x04034b50){
  const len=b.readUInt32LE(pos+18),n=b.readUInt16LE(pos+26),
   extra=b.readUInt16LE(pos+28),filename=b.subarray(pos+30,pos+30+n).toString('utf8'),
   data=pos+30+n+extra;
  if(filename===name)return b.subarray(data,data+len).toString('utf8');
  pos=data+len;
 }
 throw Error('XLSX item not found '+name);
}
const trends={
 read_only:true,summary:{events:5,warnings:2,points_deducted:20},
 months:[{month:'2026-10',events:0,warnings:0,points_deducted:0},
  {month:'2026-11',events:5,warnings:2,points_deducted:20}],
 categories:[{category:'minor',events:3,warnings:2,points_deducted:5},
  {category:'truancy',events:2,warnings:0,points_deducted:15}],
 top_rules:[{rule_title:'=HYPERLINK("bad") <ชื่อเกณฑ์>',category:'minor',
  events:3,warnings:2,points_deducted:5}],
 filters:dates
};
test('Excel includes a 4th native Trends sheet and escapes hostile rule titles as text',()=>{
 const build=new Function(transpile(file('affairs-report-xlsx.js'))+
  '\nreturn buildAffairsReportXlsx;')();
 const data={read_only:true,filters:dates,
  generated_at:'2026-11-05T07:00:00Z',
  summary:{students:0},rooms:[],students:[],trends};
 const buffer=build(data);
 const book=entry(buffer,'xl/workbook.xml');
 assert.match(book,/sheet name="Classrooms"/);
 assert.match(book,/sheet name="Students"/);
 assert.match(book,/sheet name="Notes"/);
 assert.match(book,/sheet name="Trends"/);
 const workbookRels=entry(buffer,'xl/_rels/workbook.xml.rels');
 assert.match(workbookRels,/Id="rId5".*styles/);
 const xml=entry(buffer,'xl/worksheets/sheet4.xml');
 assert.match(xml,/2026-10/);assert.match(xml,/2026-11/);
 assert.match(xml,/หนีเรียน/);
 assert.match(xml,/&lt;ชื่อเกณฑ์&gt;/);
 assert.doesNotMatch(xml,/<f>/);
 const contentTypes=entry(buffer,'[Content_Types].xml');
 assert.match(contentTypes,/sheet4.xml/);
});
test('rendered report and print show non-void incident categories, and escape rule names',()=>{
 const js=file('affairs-report.js');
 let printed='',html='';
 const window={open:()=>({document:{open(){},write(x){printed=x},close(){}},
  focus(){},print(){}})};
 const lib=new Function('window','downloadAffairsReportXlsx',transpile(js)+
  '\nreturn {trendSection,printAffairsReport};')(window,()=>{});
 html=lib.trendSection(trends);
 assert.match(html,/แนวโน้มรายเดือน/);
 assert.match(html,/เหตุการณ์ 0 คะแนน/);
 assert.match(html,/&lt;ชื่อเกณฑ์&gt;/);
 assert.doesNotMatch(html,/<ชื่อเกณฑ์>/);
 assert.match(html,/<progress value="5" max="5"/);
 const report={read_only:true,filters:dates,summary:{students:0},rooms:[],
  students:[],trends};
 lib.printAffairsReport(report);
 assert.match(printed,/แนวโน้มรายเดือน/);
 assert.match(printed,/&lt;ชื่อเกณฑ์&gt;/);
 assert.match(printed,/รายงานฝ่ายกิจการนักเรียน โรงเรียนรัษฎา/);
});
test('main report remains usable if optional trends endpoint fails and both filters match',async()=>{
 const js=file('affairs-report.js');
 const htmls=[],nodes=new Map([['#rdAffairsReportStudentArea',{innerHTML:''}]]);
 const document={querySelector:selector=>nodes.get(selector)||null};
 const window={open:()=>null};
 const lib=new Function('document','window','downloadAffairsReportXlsx',
  transpile(js)+'\nreturn createAffairsReportPanel;')(document,window,()=>{});
 const urls=[];
 const panel=lib({api:async uri=>{
  urls.push(uri);
  if(uri.includes('/trends?'))throw Error('temporary');
  return {read_only:true,summary:{students:1},filters:dates,rooms:[],students:[]};
 },frame:html=>htmls.push(html),bind:()=>{},
 rooms:()=>[{id:38,grade:3,room:8,label:'ม.3/8'}],toast:()=>{}});
 await panel.load();
 assert.equal(urls.length,2);
 assert.ok(urls[0].includes('/api/affairs/report?'));
 assert.equal(urls[1].replace('/report/trends?','/report?'),urls[0]);
 assert.match(htmls.at(-1),/ยังไม่สามารถโหลดสถิติประเภทความผิดได้/);
 assert.match(htmls.at(-1),/สรุปแยกตามห้องเรียน/);
});
test('browser bridge enforces same-origin route for trends',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const prefix='/web/rd-connect-rebuild-lab/',calls=[];
 const window={fetch:async(url,options={})=>{
  calls.push({url,options});return new Response(JSON.stringify({ok:true}));
 }};
 vm.runInNewContext(source,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+prefix+'compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+prefix,origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console});
 await window.fetch(prefix+'api/affairs/report/trends?from=2026-09-15&to=2026-11-05&grade=3&classroom_id=38');
 assert.equal(calls[0].url,prefix+'api/legacy-preview/affairs/report/trends?from=2026-09-15&to=2026-11-05&grade=3&classroom_id=38');
 assert.equal(calls[0].options.credentials,'same-origin');
 assert.equal(calls[0].options.cache,'no-store');
});

test('overlapping transfer history cannot multiply an incident in monthly counts',async()=>{
 const p=fixture([{ym:'2026-11',category:'minor',rule_title:'การแต่งกาย',events:1,
  warnings:0,points_deducted:5}]);
 try{
  const result=await Report.trends({}, {id:1,role:'admin'},dates);
  assert.equal(result.summary.events,1);
  const query=p.calls.find(x=>x.sql?.includes('FROM behavior_incidents b'));
  assert.ok(query);
  // Exactly one effective enrollment is resolved, even when overlapping
  // enrollment records exist for the same child and incident date.
  assert.match(query.sql,/JOIN classrooms c ON c.id=\\(\\s*SELECT e.classroom_id/);
  assert.match(query.sql,/ORDER BY e.start_date DESC,e.id DESC LIMIT 1/);
  assert.doesNotMatch(query.sql,/JOIN student_enrollments e ON/);
  assert.ok(!p.calls.some(x=>/\\b(?:INSERT|UPDATE|DELETE|DROP)\\b/i.test(x.sql)));
 }finally{p.restore()}
});
