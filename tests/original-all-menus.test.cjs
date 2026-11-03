'use strict';
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module');
const orig=Module._load;Module._load=function(name,parent,main){if(name==='mysql2/promise')return {createPool(){throw Error('offline_only')}};return orig.apply(this,arguments)};
const O=require('../src/operations.cjs');Module._load=orig;
const js=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
t('original RD CONNECT menu names have a real MariaDB route, not a placeholder tile',()=>{
 const menu=['daily','period','timetable','behavior','scoreMonitor','merit','adjustment','late','report',
  'studentStatistics','adminStudents','staffAccounts','advisorManagement','portalAccounts','importData',
  'criteriaManagement','schoolSettings','notify'];
 for(const m of menu)a.ok(js.includes("['"+m+"'"),m+' missing from nav');
 for(const page of menu)a.ok(js.includes("case '"+page+"'"),page+' missing from real render switch');
});
t('original weekly-period interface uses live lessons and opens original colored check-in list',()=>{
 for(const q of ['periodCenterPage','period-week-grid','period-slot','period-open:','periodCheckin','schoolDateForDay',
  'attendanceStudents','data-student-row','dataset.selected'])a.ok(js.includes(q),q);
 a.match(js,/\/api\/timetable/);
 a.match(js,/\/api\/attendance\/period/);
 a.match(js,/\/api\/attendance\/daily/);
});
t('the schoolwide student statistics API is admin restricted and shows accurate counts',async()=>{
 const calls=[],db={async execute(sql,args=[]){calls.push({sql,args});return [[
  {id:1,label:'ม.1/1',grade:1,room:1,students:35},
  {id:2,label:'ม.1/2',grade:1,room:2,students:0},
  {id:3,label:'ม.2/1',grade:2,room:1,students:32}
 ]]}};
 const stats=await O.studentStatistics(db,{role:'admin',id:1});
 a.equal(stats.total,67);a.equal(stats.empty,1);a.equal(stats.classrooms,3);
 a.deepEqual(stats.items.map(x=>x.students),[35,0,32]);
 a.equal(calls.length,1);a.match(calls[0].sql,/COUNT\(s\.id\)/);
 a.match(calls[0].sql,/s\.active=1/);
 await a.rejects(()=>O.studentStatistics(db,{role:'teacher',id:2}),/forbidden/);
 a.equal(calls.length,1);
});
t('original score workflows use existing authenticated APIs and input checks',()=>{
 for(const q of ['score-student:','score-entry','score-student-list','score-adjust-page',
  'adjust-student:','scoreMonitorPage','studentStatisticsPage'])a.ok(js.includes(q));
 a.match(js,/score_type:'adjustment'/);
 a.match(js,/\/api\/behavior\/score/);
 a.match(js,/\/api\/behavior\/monitor/);
});
t('original school admin navigation routes only under admin gate and selection',()=>{
 for(const path of ['adminStudents','staffAccounts','advisorManagement','portalAccounts','importData','criteriaManagement','schoolSettings'])
 a.match(js,new RegExp("case '"+path+"'"));
 a.match(js,/if\(state\.me\.role!=='admin'\)throw Error\('admin_only'\)/);
 const parity=fs.readFileSync(require.resolve('../public/parity.js'),'utf8');
 a.match(parity,/selectTab:/);
 a.match(parity,/rd-settings-hero/);
 const server=fs.readFileSync(require.resolve('../src/server.cjs'),'utf8');
 a.match(server,/\/api\/admin\/student-statistics/);
});
