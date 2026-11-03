'use strict';
const t=require('node:test'),a=require('node:assert/strict'),Module=require('node:module'),fs=require('node:fs'),vm=require('node:vm');
const orig=Module._load;
Module._load=function(name,parent,main){if(name==='mysql2/promise')return {createPool(){throw Error('no_lab_db')}};return orig.apply(this,arguments)};
const Week=require('../src/weekly-timetable.cjs'),Service=require('../src/service.cjs');
Module._load=orig;
t('week start and end are Bangkok school dates expressed as UTC Monday through Sunday',()=>{
 a.equal(Week.monday('2026-11-04'),'2026-11-02');
 a.equal(Week.sunday('2026-11-02'),'2026-11-08');
 a.equal(Week.monday('2026-11-08'),'2026-11-02');
});
t('week status API only queries timetables already authorized for the logged-in teacher',async()=>{
 const old=Service.timetableList;
 const calls=[];
 try{
  Service.timetableList=async(db,u)=>{
   a.equal(u.id,2);return [{id:100,teacher_id:2},{id:101,teacher_id:2}]
  };
  const db={async execute(sql,args){calls.push({sql,args});return [[{
   timetable_id:100,school_date:'2026-11-02',recorded:22,present:20,absent:1,absence_leave:1
  }]]}};
  const result=await Week.summary(db,{id:2,role:'teacher'},'2026-11-04');
  a.equal(result.start,'2026-11-02');a.equal(result.end,'2026-11-08');
  a.equal(result.items.length,1);a.equal(result.items[0].recorded,22);
  a.deepEqual(calls[0].args,[100,101,'2026-11-02','2026-11-08']);
  a.match(calls[0].sql,/timetable_id IN \(\?,\?\)/);
  a.match(calls[0].sql,/GROUP BY timetable_id,school_date/);
 }finally{Service.timetableList=old}
});
t('empty authorized timetable set performs no attendance SQL reads',async()=>{
 const old=Service.timetableList;
 try{
  Service.timetableList=async()=>[];
  const db={execute:async()=>{throw Error('should_not_query_period_records')}};
  const result=await Week.summary(db,{id:6,role:'teacher'},'2026-11-04');
  a.deepEqual(result.items,[]);a.equal(result.total_lessons,0);
 }finally{Service.timetableList=old}
});
t('weekly UI uses original period-center grid, double period spans and authorized item navigation',()=>{
 const source=fs.readFileSync(require.resolve('../public/rd-original-weekly.js'),'utf8');
 const sandbox={window:{},Date,Set,Map,Number,Math,String};
 vm.runInNewContext(source,sandbox,{filename:'rd-original-weekly.js'});
 const html={current:''};
 const context={state:{me:{id:2,role:'teacher'},date:'2026-11-04',todayForPeriod:'2026-11-04'},
  shell:output=>{html.current=output}};
 sandbox.window.RDOriginalWeek.render(context,[{id:31,teacher_id:2,classroom_id:1,classroom_label:'ม.1/1',
  day_of_week:3,period_start:2,period_end:3,subject:'วิทยาศาสตร์',subject_code:'ว11101'}],
  {start:'2026-11-02',end:'2026-11-08',items:[{timetable_id:31,school_date:'2026-11-04',recorded:42,absent:1}]});
 for(const part of ['period-center','period-week-grid','period-occupied','colspan="2"',
  'period-slot absent','data-period-slot="31:2026-11-04"','period-week-controls','period-week-next','period-week-current'])
  a.ok(html.current.includes(part),part);
 a.ok(!html.current.includes('<script'));
});
t('period weekly API is GET only and uses MariaDB service, never legacy Worker',()=>{
 const server=fs.readFileSync(require.resolve('../src/server.cjs'),'utf8');
 const app=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
 a.match(server,/uri.pathname==='\/api\/timetable\/week-status'&&req.method==='GET'/);
 a.match(server,/Week.summary\(db,u/);
 a.match(app,/window\.RDOriginalWeek\.render/);
 a.match(app,/data-period-slot/);
 a.match(app,/case 'period'/);
});
