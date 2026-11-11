'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const LiveUI=require('../src/legacy-live-ui.cjs');
const {MARK}=require('../src/rd-care-report-export-guard.cjs');
const file=path.join(__dirname,'../legacy-original-web/affairs-report.js');
const original=fs.readFileSync(file,'utf8');
const served=LiveUI.cleanLiveUi('affairs-report.js',original);
function transpile(s){return s.replace(/^import .*;$/gm,'').replace(/^export /gm,'')}
function rig(){
 const buttons={excel:{disabled:false},print:{disabled:false}};
 const elements=new Map([
  ['#rdAffairsReportXlsx',buttons.excel],
  ['#rdAffairsReportPrint',buttons.print],
  ['#rdAffairsReportExportNotice',{textContent:''}],
  ['#rdAffairsReportStudentArea',{innerHTML:''}],
  ['#rdAffairsReportRoom',{innerHTML:''}]
 ]);
 const document={querySelector:selector=>elements.get(selector)||null};
 const handlers=new Map(),calls=[],exports=[],alerts=[],renders=[];
 let failMain=false;
 class FakeFormData{
  constructor(form){this.form=form}
  get(k){return this.form[k]}
 }
 const panelFactory=new Function('document','FormData','downloadAffairsReportXlsx','window',
  transpile(served)+'\nreturn createAffairsReportPanel;')(
   document,FakeFormData,report=>exports.push(['xlsx',report.filters]),
   {open(){throw Error('window print should not open in this test')}});
 const panel=panelFactory({
  api:async endpoint=>{
   calls.push(endpoint);
   if(endpoint.startsWith('/api/affairs/report/attendance?')){
    const q=new URLSearchParams(endpoint.split('?')[1]);
    return {read_only:true,school_date:q.get('to'),enrolled:0,checked:0,unchecked:0};
   }
   if(endpoint.startsWith('/api/affairs/report/trends?'))
    return {read_only:true,months:[],categories:[],top_rules:[]};
   if(endpoint.startsWith('/api/affairs/report?')){
    if(failMain)throw Error('read timeout');
    const q=new URLSearchParams(endpoint.split('?')[1]);
    return {read_only:true,filters:{from:q.get('from'),to:q.get('to'),
      grade:Number(q.get('grade')),classroom_id:q.get('classroom_id')==='0'?null:q.get('classroom_id')},
      summary:{students:0},rooms:[],students:[]};
   }
   throw Error('unexpected endpoint '+endpoint);
  },
  bind:(selector,event,handler)=>handlers.set(selector+':'+event,handler),
  frame:html=>{renders.push(html)},
  rooms:()=>[{id:38,grade:3,room:8,label:'ม.3/8'}],
  toast:(text)=>alerts.push(text)
 });
 return {panel,handlers,calls,exports,alerts,renders,buttons,elements,setFailMain:v=>failMain=v};
}
test('live report export fix keeps original file immutable and compiles as browser JS',()=>{
 assert.doesNotMatch(original,/RD_CARE_REPORT_EXPORT_FILTER_GUARD_V1/);
 assert.match(served,/RD_CARE_REPORT_EXPORT_FILTER_GUARD_V1/);
 assert.equal(LiveUI.cleanLiveUi('affairs-report.js',served),served);
 assert.doesNotThrow(()=>new Function(transpile(served)));
 assert.match(served,/state\.exportDirty=false/);
 assert.match(served,/markExportDirty\(\)/);
 assert.match(served,/function exportCurrent\(action\)/);
 assert.equal(typeof MARK,'string');
});
test('Excel/PDF never exports the prior report after changing grade, room or dates',async()=>{
 const f=rig();
 await f.panel.load();
 const click=f.handlers.get('#rdAffairsReportXlsx:click');
 assert.equal(typeof click,'function');
 click();
 assert.equal(f.exports.length,1);
 f.handlers.get('#rdAffairsReportGrade:change')(null,{value:'3'});
 assert.equal(f.buttons.excel.disabled,true);
 assert.equal(f.buttons.print.disabled,true);
 assert.match(f.elements.get('#rdAffairsReportExportNotice').textContent,/กรุณากดแสดงรายงานใหม่/);
 click();
 assert.equal(f.exports.length,1,'never export a previous result after a filter change');
 assert.match(f.alerts.at(-1),/แสดงรายงานใหม่/);
 f.handlers.get('#rdAffairsReportRoom:change')(null,{value:'38'});
 f.handlers.get('#rdAffairsReportForm input[name="from"]:input')();
 f.handlers.get('#rdAffairsReportForm input[name="to"]:change')();
 assert.equal(f.buttons.excel.disabled,true);
 const form={from:'2026-11-02',to:'2026-11-08',grade:'3',classroom_id:'38'};
 await f.handlers.get('#rdAffairsReportForm:submit')({preventDefault(){}},form);
 click();
 assert.equal(f.exports.length,2);
 assert.deepEqual(f.exports.at(-1)[1],{
  from:'2026-11-02',to:'2026-11-08',grade:3,classroom_id:'38'});
 assert.match(f.renders.at(-1),/ข้อมูลวันที่ 2026-11-02 ถึง 2026-11-08/);
});
test('failed refresh retains export block and never falls back to stale data',async()=>{
 const f=rig();
 await f.panel.load();
 f.handlers.get('#rdAffairsReportGrade:change')(null,{value:'3'});
 f.setFailMain(true);
 const submit=f.handlers.get('#rdAffairsReportForm:submit');
 await assert.rejects(()=>submit({preventDefault(){}},{
  from:'2026-11-03',to:'2026-11-08',grade:'3',classroom_id:'0'
 }),/read timeout/);
 f.handlers.get('#rdAffairsReportXlsx:click')();
 assert.equal(f.exports.length,0);
 assert.equal(f.buttons.excel.disabled,true);
});
