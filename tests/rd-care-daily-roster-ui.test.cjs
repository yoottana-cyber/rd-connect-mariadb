'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/affairs-report.js'),'utf8');
const served=Live.cleanLiveUi('affairs-report.js',original);
const transpile=s=>s.replace(/^import .*;$/gm,'').replace(/^export /gm,'');
function rig(){
 const handlers=new Map(),calls=[],renders=[],messages=[],downloads=[],nodes=new Map();
 let exportBlob=null;
 nodes.set('#rdDailyRosterRows',{innerHTML:''});
 nodes.set('#rdAffairsReportStudentArea',{innerHTML:''});
 nodes.set('#rdAffairsReportExportNotice',{textContent:''});
 for(const id of ['#rdAffairsReportXlsx','#rdAffairsReportPrint','#rdDailyRosterCsv'])
  nodes.set(id,{disabled:false});
 const document={querySelector:key=>nodes.get(key)||null,
  body:{appendChild(){}},createElement:tag=>({click(){downloads.push(this.download)},remove(){}})};
 const URL={createObjectURL(blob){exportBlob=blob;return 'blob:school-roster'},
  revokeObjectURL(){}};
 const ui=new Function('document','window','downloadAffairsReportXlsx','URL','Blob','setTimeout',
  transpile(served)+'\nreturn createAffairsReportPanel;')(
  document,{open(){throw Error('no print in this test')}},()=>{},URL,Blob,fn=>fn());
 const items=[
  {student_no:'0012345',full_name:'=HYPERLINK("unsafe") <svg>',classroom_label:'ม.3/8',
   roll_no:1,status:'present'},
  {student_no:'0012346',full_name:'นักเรียน ข',classroom_label:'ม.3/8',
   roll_no:2,status:'unchecked'},
  {student_no:'0012347',full_name:'นักเรียน ค',classroom_label:'ม.3/8',
   roll_no:3,status:'absent'}
 ];
 const panel=ui({frame:v=>renders.push(v),
  bind:(selector,event,fn)=>handlers.set(selector+':'+event,fn),
  rooms:()=>[{id:38,label:'ม.3/8',grade:3,room:8}],
  toast:(message)=>messages.push(message),
  api:async uri=>{
   calls.push(uri);
   if(uri.startsWith('/api/affairs/report/attendance/roster?')){
    const q=new URLSearchParams(uri.split('?')[1]);
    return {read_only:true,school_date:q.get('to'),items,summary:{enrolled:3,checked:2,unchecked:1}};
   }
   if(uri.startsWith('/api/affairs/report/attendance?')){
    const q=new URLSearchParams(uri.split('?')[1]);
    return {read_only:true,school_date:q.get('to'),enrolled:3,checked:2,
     unchecked:1,present:1,absent:1,late:0,leave_count:0,coverage_percent:66.67};
   }
   if(uri.startsWith('/api/affairs/report/trends?'))
    return {read_only:true,months:[],categories:[],top_rules:[]};
   if(uri.startsWith('/api/affairs/report?')){
    const q=new URLSearchParams(uri.split('?')[1]);
    return {read_only:true,filters:{from:q.get('from'),to:q.get('to'),
      grade:Number(q.get('grade')),classroom_id:q.get('classroom_id')},
     summary:{students:3},rooms:[],students:[]};
   }
   throw Error('unexpected request '+uri);
  }});
 return {panel,handlers,calls,renders,messages,downloads,nodes,getBlob:()=>exportBlob};
}
test('daily roster is an optional module in the original report, without modifying RAR source',()=>{
 assert.match(served,/RD_CARE_DAILY_ROSTER_REPORT_V1/);
 assert.match(served,/RD_CARE_REPORT_EXPORT_FILTER_GUARD_V1/);
 assert.match(served,/RD_EXECUTIVE_ATTENDANCE_SNAPSHOT_V1/);
 assert.doesNotMatch(original,/RD_CARE_DAILY_ROSTER_REPORT_V1/);
 assert.equal(Live.cleanLiveUi('affairs-report.js',served),served);
 assert.doesNotThrow(()=>new Function(transpile(served)));
});
test('daily historical roster loads only when requested and sanitizes all student fields',async()=>{
 const r=rig();
 await r.panel.load();
 assert.equal(r.calls.length,3,'do not download sensitive roster automatically');
 assert.match(r.renders.at(-1),/id="rdDailyRosterLoad"/);
 await r.handlers.get('#rdDailyRosterLoad:click')();
 assert.equal(r.calls.length,4);
 assert.match(r.calls.at(-1),/^\/api\/affairs\/report\/attendance\/roster\?/);
 const html=r.nodes.get('#rdDailyRosterRows').innerHTML;
 assert.match(html,/0012345/);
 assert.match(html,/ยังไม่เช็กชื่อ/);
 assert.match(html,/&lt;svg&gt;/);
 assert.doesNotMatch(html,/<svg>/);
 r.handlers.get('#rdDailyRosterSearch:input')(null,{value:'นักเรียน ข'});
 assert.match(r.nodes.get('#rdDailyRosterRows').innerHTML,/พบ 1 จาก 3 คน/);
});
test('daily CSV includes the entire roster, escapes formula and refuses stale filter exports',async()=>{
 const r=rig();
 await r.panel.load();
 await r.handlers.get('#rdDailyRosterLoad:click')();
 r.handlers.get('#rdDailyRosterCsv:click')();
 assert.equal(r.downloads.length,1);
 assert.match(r.downloads[0],/^RD_Care_Daily_Attendance_\d{4}-\d{2}-\d{2}\.csv$/);
 const bytes=Buffer.from(await r.getBlob().arrayBuffer());
 assert.deepEqual([...bytes.subarray(0,3)],[0xef,0xbb,0xbf]);
 const content=bytes.toString('utf8');
 assert.match(content,/'=HYPERLINK/);
 assert.match(content,/0012345/);
 assert.match(content,/ยังไม่เช็กชื่อ/);
 assert.equal(content.split('\r\n').length,4);
 r.handlers.get('#rdAffairsReportGrade:change')(null,{value:'3'});
 r.handlers.get('#rdDailyRosterCsv:click')();
 assert.equal(r.downloads.length,1,'reject stale report after grade changes');
 assert.match(r.messages.at(-1),/แสดงรายงานใหม่/);
});
