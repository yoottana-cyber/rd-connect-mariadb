'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {cleanLiveUi}=require('../src/legacy-live-ui.cjs');
const original=readFileSync(join(__dirname,'../legacy-original-web/student-affairs.js'),'utf8');
const adapted=cleanLiveUi('student-affairs.js',original);
function getUI(){
 const registry=new Map();
 let html='',focusCount=0;
 const person={dataset:{monitorDetail:'22'},addEventListener(type,fn){registry.set('student:'+type,fn)}};
 const retry={addEventListener(type,fn){registry.set('retry:'+type,fn)}};
 const doc={
  body:{classList:{toggle(){}}},
  querySelectorAll(selector){
   if(selector==='[data-monitor-detail]')return [person];
   if(selector==='#affairsMonitorRetry'&&html.includes('id="affairsMonitorRetry"'))return [retry];
   return [];
  },
  getElementById(id){return id==='affairsMonitorClose'?{focus(){focusCount++}}:null},
  querySelector(){return null}
 };
 const bare=adapted.replace(/^import .*;$/gm,'').replace(/^export /gm,'');
 const setup=new Function('document','createCriteriaExcelImport','scoreHistoryTables',
  'formatThaiDate','formatThaiDateTime','advisorManagementMarkup',
  'resolveTeacherId','filterAdvisorRoster','dailyAttendanceSummaryTable',
  'attendanceRoomTable','criteriaTableMarkup','RULE_GROUPS',
  bare+'\nreturn createStudentAffairs;');
 const create=setup(doc,()=>({markup:()=>'',bind(){}}),
  ({items})=>'<section>ประวัติคะแนน '+items.length+' รายการ</section>',
  x=>x,x=>x,()=>'',()=>'',()=>'',()=>'',()=>'',()=>'',{});
 let history=(path)=>({items:[],read_only:true,good_total:0,
  behavior_deducted:0,behavior_adjusted:0,behavior_remaining:0,has_more:false});
 const paths=[];
 const api=async path=>{
  paths.push(path);
  if(path.includes('/monitor/summary'))return {items:[{student_id:22,student_no:'19460',
   full_name:'นักเรียนตัวอย่าง',classroom_label:'ม.3/8',classroom_id:1,grade:3,
   behavior_deducted:10,behavior_adjusted:5,behavior_remaining:5,
   good_total:20,events:3}]};
  if(path.includes('/api/behavior?student_id='))return history(path);
  throw Error('Unexpected API: '+path);
 };
 const app=create({api,mount:body=>{html=body},toast:()=>{},
  safeRun:fn=>fn(),rooms:()=>[]});
 return {app,registry,paths,get html(){return html},get focusCount(){return focusCount},
  setHistory(fn){history=fn}};
}
test('clicking student name opens modal while MariaDB history request is still pending',async()=>{
 const ui=getUI();await ui.app.load('monitor');
 assert.match(ui.html,/data-monitor-detail="22"/);
 let release,notify;
 const called=new Promise(resolve=>notify=resolve);
 ui.setHistory(async()=>{
  notify();
  return new Promise(resolve=>{release=resolve});
 });
 const run=ui.registry.get('student:click')({});
 await called;
 assert.match(ui.html,/id="affairsStudentOverlay"/);
 assert.match(ui.html,/รายละเอียดนักเรียน: นักเรียนตัวอย่าง/);
 assert.match(ui.html,/กำลังโหลดประวัติคะแนนจากระบบ/);
 assert.match(ui.html,/display:none/,'do not show misleading zero totals while loading');
 release({items:[{score_type:'conduct',points:-10}],read_only:true,
  good_total:20,behavior_deducted:10,behavior_adjusted:5,
  behavior_remaining:5,has_more:false});
 await run;
 assert.match(ui.html,/ประวัติคะแนน 1 รายการ/);
 assert.doesNotMatch(ui.html,/กำลังโหลดประวัติคะแนนจากระบบ/);
 assert.ok(ui.focusCount>0);
 assert.ok(ui.paths.some(p=>p.includes('monitor/history?student_id=22&offset=0')));
});
test('history API error shows a visible modal error and Retry can load details',async()=>{
 const ui=getUI();await ui.app.load('monitor');
 ui.setHistory(async()=>{throw Error('HTTP 500')});
 await ui.registry.get('student:click')({});
 assert.match(ui.html,/id="affairsStudentOverlay"/);
 assert.match(ui.html,/ไม่สามารถโหลดประวัติได้: HTTP 500/);
 assert.match(ui.html,/id="affairsMonitorRetry"/);
 ui.setHistory(async()=>({items:[],read_only:true,good_total:0,
  behavior_deducted:0,behavior_adjusted:0,behavior_remaining:0,has_more:false}));
 await ui.registry.get('retry:click')({});
 assert.match(ui.html,/ประวัติคะแนน 0 รายการ/);
 assert.doesNotMatch(ui.html,/ไม่สามารถโหลดประวัติได้: HTTP 500/);
});
test('served code is JavaScript, repeatable, and tolerates a different school UI',()=>{
 assert.doesNotThrow(()=>new Function(adapted.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
 assert.equal(cleanLiveUi('student-affairs.js',adapted),adapted);
 assert.match(adapted,/await showMonitorDetail\(\)/);
 assert.match(adapted,/bind\('#affairsMonitorRetry','click'/);
 assert.match(adapted,/readOnly:true/);
 const different=original.replace("monitorStudent:null,monitorScore:null,monitorCases:[],",
  "monitorStudent:null,monitorScore:null,monitorCases:[],schoolExtra:true,");
 const value=cleanLiveUi('student-affairs.js',different);
 assert.doesNotThrow(()=>new Function(value.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
});
