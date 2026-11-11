'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/student-statistics.js'),'utf8');
const served=Live.cleanLiveUi('student-statistics.js',original);
const compile=s=>new Function('document','Blob','URL','setTimeout',
 s.replace(/^export /gm,'')+'\nreturn createStudentStatistics;');
function harness(data){
 const bindings=new Map(),downloads=[],messages=[];
 let html='',generated=null;
 const elements=new Map();
 const make=()=>({
  addEventListener(type,fn){this.handlers??={};this.handlers[type]=fn},
  textContent:'',innerHTML:'',value:''
 });
 const root={
  querySelector:selector=>{
   if(!elements.has(selector))elements.set(selector,make());
   return elements.get(selector);
  },
  addEventListener(type,fn){bindings.set('root:'+type,fn)}
 };
 const document={
  querySelector:selector=>selector==='#rdStudentStatistics'?root:null,
  createElement(tag){assert.equal(tag,'a');return {
   click(){downloads.push(this.download)},remove(){}
  }},
  body:{appendChild(){}}
 };
 const URL={createObjectURL(blob){generated=blob;return 'blob:room-statistics'},
  revokeObjectURL(){}};
 const create=compile(served)(document,Blob,URL,fn=>fn());
 const component=create({
  api:async()=>({read_only:true,items:data}),
  mount:content=>{html=content},
  safeRun:fn=>Promise.resolve().then(fn),
  onRoom:()=>{},isActive:()=>true
 });
 return {component,elements,bindings,downloads,messages,getHtml:()=>html,getBlob:()=>generated};
}
const rooms=[
 {id:10,grade:1,room:1,label:'ม.1/1',student_count:42,inactive_count:2},
 {id:11,grade:1,room:2,label:'=ROOM UNSAFE',student_count:0,inactive_count:1},
 {id:12,grade:2,room:1,label:'ม.2/1',student_count:35,inactive_count:0}
];
test('served student statistics adds aggregate CSV without editing the original UI',()=>{
 assert.match(served,/RD_CARE_STUDENT_ROOM_CSV_V1/);
 assert.match(served,/rdStatExportCsv/);
 assert.match(served,/ดาวน์โหลด CSV ตามตัวกรอง/);
 assert.doesNotMatch(original,/RD_CARE_STUDENT_ROOM_CSV_V1/);
 assert.equal(Live.cleanLiveUi('student-statistics.js',served),served);
 assert.doesNotThrow(()=>compile(served));
 const originalApp=fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8');
 const servedApp=Live.cleanLiveUi('app.js',originalApp);
 assert.match(servedApp,/student-statistics\.js\?rd_statistics_csv=20261112_v1/);
});
test('CSV respects selected grade/status/search and includes correct active and inactive totals',async()=>{
 const h=harness(rooms);
 await h.component.load();
 assert.match(h.getHtml(),/นักเรียนพักข้อมูล/);
 const csvButton=h.elements.get('#rdStatExportCsv');
 assert.equal(typeof csvButton.handlers.click,'function');
 csvButton.handlers.click();
 let text=await h.getBlob().text();
 assert.equal(h.downloads.length,1);
 assert.match(text,/รวม 1 ห้อง/);
 assert.match(text,/=ROOM UNSAFE/);
 assert.match(text,/\b0\b/);
 assert.doesNotMatch(text,/ม\.1\/1/);
 // Select "all" status and grade 1; report should contain 2 rooms, not 3.
 h.elements.get('#rdStatStatus').handlers.change({target:{value:'all'}});
 h.elements.get('#rdStatGrade').handlers.change({target:{value:'1'}});
 h.elements.get('#rdStatExportCsv').handlers.click();
 text=await h.getBlob().text();
 assert.match(text,/รวม 2 ห้อง/);
 assert.match(text,/ม\.1\/1/);
 assert.doesNotMatch(text,/ม\.2\/1/);
 assert.match(text,/\b42\b/);
 assert.equal(h.downloads.length,2);
 // Active students 42 and paused students 3 are shown in a totals row.
 assert.match(text,/"รวม 2 ห้อง","","42","3",""/);
});
test('CSV outputs Thai UTF-8 BOM and prevents spreadsheet formula evaluation',async()=>{
 const h=harness(rooms);
 await h.component.load();
 h.elements.get('#rdStatExportCsv').handlers.click();
 const bytes=Buffer.from(await h.getBlob().arrayBuffer());
 assert.deepEqual([...bytes.subarray(0,3)],[0xef,0xbb,0xbf]);
 const csv=bytes.toString('utf8');
 assert.match(csv,/"'=ROOM UNSAFE"/);
 assert.equal(h.downloads[0],'RD_Care_Student_Room_Statistics.csv');
 assert.match(csv,/นักเรียนใช้งาน/);
 // The exported school-room aggregate contains no student names/IDs.
 assert.doesNotMatch(csv,/เลขประจำตัว|รหัสผ่าน|ผู้ปกครอง/);
});
