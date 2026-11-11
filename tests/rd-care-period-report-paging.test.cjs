'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs'),Paged=require('../src/rd-care-period-report-paging.cjs');
const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/period-center.js'),'utf8');
const served=Live.cleanLiveUi('period-center.js',original);
const transpile=s=>s.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'');
function harness(){
 const calls=[],handlers=new Map(),renders=[],downloads=[],toasts=[];
 let failPage=0,seenBlob=null;
 const buttons={
  report:{dataset:{periodView:'report'},addEventListener(ev,fn){handlers.set('view-report:'+ev,fn)}},
  week:{dataset:{periodView:'week'},addEventListener(ev,fn){handlers.set('view-week:'+ev,fn)}},
  lesson:{dataset:{reportLesson:'49'},addEventListener(ev,fn){handlers.set('lesson:'+ev,fn)}}
 };
 const textElem=selector=>({value:selector.endsWith('From')?'2026-10-13':'2026-11-11',
  addEventListener(ev,fn){handlers.set(selector+':'+ev,fn)},
  set disabled(value){this.disabledState=value},get disabled(){return this.disabledState||false}});
 const document={
  querySelector:selector=>textElem(selector),
  querySelectorAll:selector=>
   selector==='[data-period-view]'?[buttons.week,buttons.report]:
   selector==='[data-report-lesson]'?[buttons.lesson]:[],
  body:{appendChild(){}},
  createElement:tag=>{
   assert.equal(tag,'a');
   return {click(){downloads.push({name:this.download})},remove(){}};
  }
 };
 const url={createObjectURL(blob){seenBlob=blob;return 'blob:rd-report'},revokeObjectURL(){}};
 const ctor=new Function('document','URL','Blob','setTimeout','periodClockRows',
  'lessonClockLabel','formatThaiDate','formatThaiDateTime',
  transpile(served)+'\nreturn createPeriodCenter;');
 const build=ctor(document,url,Blob,cb=>cb(),
  ()=>Array(10).fill({start:'08:00',end:'08:50'}),()=>'08:00–08:50',x=>x,x=>x);
 const firstPage=Array.from({length:500},(_,i)=>({
  school_date:'2026-11-09',roll_no:i+1,
  student_no:String(i+1).padStart(7,'0'),full_name:'นักเรียน '+i,status:'absent'
 }));
 firstPage[0].full_name='=HYPERLINK("http://evil")';
 const nextPage=[{school_date:'2026-11-09',roll_no:501,student_no:'0000501',
  full_name:'นักเรียนถัดไป',status:'truancy'},
  {school_date:'2026-11-08',roll_no:502,student_no:'0000502',
  full_name:'นักเรียนก่อน',status:'leave'}];
 const model=build({
  api:async endpoint=>{
   calls.push(endpoint);
   if(endpoint==='/api/my-timetable')return {items:[]};
   if(endpoint.startsWith('/api/my-timetable/week-status?'))return {items:[]};
   if(endpoint==='/api/school/period-clock')return {first_period_start_time:'08:00',period_duration_minutes:50};
   if(endpoint.startsWith('/api/my-timetable/report?')){
    const params=new URLSearchParams(endpoint.split('?')[1]);
    if(!params.has('timetable_id'))return {items:[{
     timetable_id:49,classroom_label:'ม.1/1',subject_code:'M101',subject:'คณิตศาสตร์',
     day_of_week:1,period:1,end_period:1,dates_recorded:10,recorded:502,
     present:0,absent:500,truancy:1,leave:1,late:0
    }]};
    const page=Number(params.get('page')||1);
    if(page===failPage)throw Error('failed read page '+page);
    if(page===1)return {read_only:true,page:1,page_size:500,has_more:true,limited:true,
      items:firstPage,teaching_logs:[{school_date:'2026-11-09',note:'ทบทวน'}]};
    if(page===2)return {read_only:true,page:2,page_size:500,has_more:false,limited:false,
      items:nextPage,teaching_logs:[]};
   }
   throw Error('Unexpected API '+endpoint);
  },mount:html=>renders.push(html),safeRun:fn=>Promise.resolve().then(fn),
  openLesson:()=>{},openEditor:()=>{},toast:(message)=>toasts.push(message),
  today:()=>'2026-11-11'
 });
 return {model,calls,handlers,renders,downloads,toasts,
  setFailurePage(value){failPage=value},getBlob:()=>seenBlob};
}
test('report paging is live-only and preserves existing late-status corrections',()=>{
 assert.notEqual(original,served);
 assert.match(served,/RD_CARE_PERIOD_REPORT_PAGING_V1/);
 assert.match(served,/RD_CARE_PERIOD_REPORT_LATE_NOT_TRACKED_V1/);
 assert.match(served,/exportPeriodAllCsv/);
 assert.equal(Live.cleanLiveUi('period-center.js',served),served);
 assert.equal(Paged.patch(served),served);
 assert.doesNotThrow(()=>new Function(transpile(served)));
});
test('teacher can browse second page without losing first-page teaching notes',async()=>{
 const h=harness();
 await h.model.load();
 await h.handlers.get('view-report:click')();
 await h.handlers.get('lesson:click')();
 assert.match(h.renders.at(-1),/หน้า 1 · แสดง 500 รายการ/);
 assert.match(h.renders.at(-1),/หน้าถัดไป/);
 assert.match(h.renders.at(-1),/ทบทวน/);
 await h.handlers.get('#periodDetailNext:click')();
 assert.match(h.renders.at(-1),/หน้า 2 · แสดง 2 รายการ/);
 assert.match(h.renders.at(-1),/นักเรียนถัดไป/);
 assert.match(h.renders.at(-1),/ทบทวน/);
 assert.doesNotMatch(h.renders.at(-1),/id="periodDetailNext"/);
 await h.handlers.get('#periodDetailPrevious:click')();
 assert.match(h.renders.at(-1),/หน้า 1 · แสดง 500 รายการ/);
 const pages=h.calls.filter(x=>x.includes('timetable_id=49')).map(x=>new URLSearchParams(x.split('?')[1]).get('page'));
 assert.deepEqual(pages,['1','2','1']);
});
test('CSV export fetches all pages, preserves Thai UTF-8, and neutralizes formula inputs',async()=>{
 const h=harness();
 await h.model.load();
 await h.handlers.get('view-report:click')();
 await h.handlers.get('lesson:click')();
 await h.handlers.get('#exportPeriodCsv:click')();
 assert.equal(h.downloads.length,1);
 assert.match(h.downloads[0].name,/RD_Care_Period_49_.*\.csv$/);
 const csv=await h.getBlob().text();
 const firstBytes=Buffer.from(await h.getBlob().arrayBuffer()).subarray(0,3);
 assert.deepEqual([...firstBytes],[0xef,0xbb,0xbf],'Thai CSV UTF-8 BOM');
 assert.match(csv,/0000501/);
 assert.match(csv,/'=HYPERLINK/);
 assert.match(csv,/นักเรียนถัดไป/);
 assert.equal(csv.split('\r\n').length,503,'header plus all 502 rows');
 assert.match(h.toasts.at(-1),/ครบ 502 รายการ/);
});
test('CSV export refuses partial files when any page fails',async()=>{
 const h=harness();
 await h.model.load();
 await h.handlers.get('view-report:click')();
 await h.handlers.get('lesson:click')();
 h.setFailurePage(2);
 await assert.rejects(()=>h.handlers.get('#exportPeriodCsv:click')(),/failed read page 2/);
 assert.equal(h.downloads.length,0);
 assert.equal(h.getBlob(),null);
 assert.match(h.toasts.at(-1),/ไม่ได้ครบทุกหน้า/);
});
