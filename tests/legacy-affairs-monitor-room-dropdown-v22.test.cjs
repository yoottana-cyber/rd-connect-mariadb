'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const oldAffairs=fs.readFileSync(
 path.resolve(__dirname,'../legacy-original-web/student-affairs.js'),'utf8');
const oldApp=fs.readFileSync(
 path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
const convert=js=>js.replace(/^import .*;$/gm,'').replace(/^export /gm,'');
function createPreview(source=oldAffairs){
 const code=Live.cleanLiveUi('student-affairs.js',source);
 const handlers=new Map(),nodes=new Map(),requests=[];
 let markup='';
 const document={
  body:{classList:{toggle(){}}},
  getElementById(){return null},
  querySelectorAll(selector){
   if(!selector.startsWith('#'))return [];
   const id=selector.slice(1);
   if(!markup.includes('id="'+id+'"'))return [];
   const node={value:'',addEventListener(type,fn){handlers.set(selector+':'+type,fn)}};
   nodes.set(selector,node);
   return [node];
  },
  querySelector(){return null}
 };
 const setup=new Function('document','createCriteriaExcelImport','scoreHistoryTables',
  'formatThaiDate','formatThaiDateTime','advisorManagementMarkup',
  'resolveTeacherId','filterAdvisorRoster','dailyAttendanceSummaryTable',
  'attendanceRoomTable','criteriaTableMarkup','RULE_GROUPS',
  convert(code)+'\nreturn createStudentAffairs;');
 const create=setup(document,()=>({markup:()=>'',bind(){}}),
  ()=>'',x=>x,x=>x,()=>'',()=>'',()=>'',()=>'',()=>'',()=>'',{});
 const summary=[
  {student_id:11,student_no:'AA001',full_name:'นักเรียน ก',grade:3,
   classroom_id:31,classroom_label:'ม.3/1',good_total:3,
   behavior_deducted:10,behavior_adjusted:4,behavior_remaining:6,events:2},
  {student_id:12,student_no:'AA002',full_name:'นักเรียน ข',grade:3,
   classroom_id:32,classroom_label:'ม.3/2',good_total:6,
   behavior_deducted:6,behavior_adjusted:2,behavior_remaining:4,events:1},
  {student_id:13,student_no:'AA003',full_name:'นักเรียน ค',grade:2,
   classroom_id:21,classroom_label:'ม.2/1',good_total:0,
   behavior_deducted:8,behavior_adjusted:0,behavior_remaining:8,events:1}
 ];
 const api=async url=>{
  requests.push(url);
  if(url==='/api/affairs/behavior/monitor/summary')return {items:summary};
  throw Error('Unexpected request '+url);
 };
 const app=create({api,mount:html=>{markup=html;handlers.clear();nodes.clear()},
  safeRun:fn=>fn(),toast:()=>{},rooms:()=>[]});
 return {app,requests,code,
  get html(){return markup},
  change(selector,value){
   const handler=handlers.get(selector+':change');
   assert.ok(handler,'Missing change listener for '+selector);
   const node=nodes.get(selector);assert.ok(node);
   node.value=value;
   return handler({target:node});
  }};
}
test('dropdown appears, filters by grade and room, and totals follow the visible roster',async()=>{
 const ui=createPreview();
 await ui.app.load('monitor');
 assert.match(ui.html,/id="affairsMonitorRoom"/);
 assert.match(ui.html,/ทุกห้องเรียน/);
 assert.match(ui.html,/ม\.3\/1/);
 assert.match(ui.html,/ม\.3\/2/);
 assert.match(ui.html,/ม\.2\/1/);
 assert.match(ui.html,/นักเรียนที่พบ<\/span><strong>3<\/strong>/);
 assert.match(ui.html,/คะแนนความผิดคงเหลือ<\/span><strong>18<\/strong>/);
 await ui.change('#affairsGradeSelect','3');
 assert.match(ui.html,/นักเรียนที่พบ<\/span><strong>2<\/strong>/);
 assert.doesNotMatch(ui.html,/ม\.2\/1/);
 await ui.change('#affairsMonitorRoom','32');
 assert.match(ui.html,/นักเรียนที่พบ<\/span><strong>1<\/strong>/);
 assert.match(ui.html,/คะแนนความผิดคงเหลือ<\/span><strong>4<\/strong>/);
 assert.match(ui.html,/นักเรียน ข/);
 assert.doesNotMatch(ui.html,/นักเรียน ก/);
 assert.match(ui.html,/data-monitor-detail="12"/);
 await ui.change('#affairsMonitorRoom','0');
 assert.match(ui.html,/นักเรียนที่พบ<\/span><strong>2<\/strong>/);
 await ui.change('#affairsGradeSelect','2');
 assert.match(ui.html,/นักเรียนที่พบ<\/span><strong>1<\/strong>/);
 assert.match(ui.html,/ม\.2\/1/);
 assert.doesNotMatch(ui.html,/ม\.3\/1/);
 assert.equal(ui.requests.length,1,'changing dropdowns filters locally without extra API calls');
});
test('search combines with classroom filtering, selection does not affect detail links',async()=>{
 const ui=createPreview();
 await ui.app.load('monitor');
 await ui.change('#affairsMonitorRoom','31');
 assert.match(ui.html,/นักเรียน ก/);
 assert.match(ui.html,/data-monitor-detail="11"/);
 await ui.change('#affairsMonitorQuery','AA002');
 assert.match(ui.html,/นักเรียนที่พบ<\/span><strong>0<\/strong>/);
 await ui.change('#affairsMonitorRoom','32');
 assert.match(ui.html,/นักเรียนที่พบ<\/span><strong>1<\/strong>/);
 assert.match(ui.html,/data-monitor-detail="12"/);
});
test('a school-customized original layout still receives room dropdown independently',async()=>{
 const variant=oldAffairs.replace('const sum=key=>byGrade.reduce',
  'const sum = key=>byGrade.reduce')
  .replace('const byGrade=state.grade?all.filter',
   'const byGrade = state.grade?all.filter');
 const ui=createPreview(variant);
 assert.match(ui.code,/RD_AFFAIRS_MONITOR_ROOM_V22/);
 await ui.app.load('monitor');
 assert.match(ui.html,/id="affairsMonitorRoom"/);
 await ui.change('#affairsMonitorRoom','31');
 assert.match(ui.html,/นักเรียนที่พบ<\/span><strong>1<\/strong>/);
});
test('patch remains repeatable and app imports new module URL without inline styles',()=>{
 const once=Live.cleanLiveUi('student-affairs.js',oldAffairs);
 const twice=Live.cleanLiveUi('student-affairs.js',once);
 assert.equal(once,twice);
 assert.doesNotThrow(()=>new Function(convert(twice)));
 assert.match(once,/RD_AFFAIRS_MONITOR_ROOM_V22/);
 assert.match(once,/await showMonitorDetail\(\)/);
 assert.match(once,/api\('\/api\/behavior\?student_id=/);
 assert.doesNotMatch(once,/<select id="affairsMonitorRoom"[^>]*style=/);
 const app=Live.cleanLiveUi('app.js',oldApp);
 assert.match(app,/student-affairs\.js\?rd_affairs_report=20261105_v25/);
 assert.equal(Live.cleanLiveUi('app.js',app),app);
});
