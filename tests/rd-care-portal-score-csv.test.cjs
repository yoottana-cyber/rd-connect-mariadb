'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildCsv,csvCell}=require('../src/rd-care-portal-score-csv.cjs');
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const Live=require('../src/legacy-live-ui.cjs');
const student={id:17,student_no:'000127',full_name:'นักเรียน ตัวอย่าง'};
const term={available:true,academic_year:2569,semester:2,start:'2026-08-01',effective_end:'2026-11-12'};
const scores={behavior:[
 {record_date:'2026-09-10',score_type:'conduct',is_warning:true,points:0,reason:'เตือนเรื่องระเบียบ'},
 {record_date:'2026-10-01',score_type:'conduct',points:10,reason:'หนีเรียน',source:'truancy'},
 {record_date:'2026-10-09',score_type:'adjustment',points:5,reason:'ปรับพฤติกรรม'}
],good:[{record_date:'2026-09-15',points:7,reason:'ช่วยงานโรงเรียน'}],
 behavior_deducted:10,behavior_adjusted:5,behavior_remaining:5,good_total:7,partial_history:false};
test('authorized current-term CSV preserves Thai and exports all warning/score categories without duplication',()=>{
 const csv=buildCsv({scope:'term',student,period:term,score:scores});
 assert.equal(csv.charCodeAt(0),65279);
 assert.ok(csv.includes('นักเรียน ตัวอย่าง'));
 assert.ok(csv.includes('000127'));
 assert.ok(csv.includes('2026-08-01'));
 assert.ok(csv.includes('2026-11-12'));
 assert.ok(csv.includes('"คำเตือนที่ไม่หักคะแนน","1"'));
 assert.ok(csv.includes('"หนีเรียน","หักคะแนน","-10"'));
 assert.ok(csv.includes('"พฤติกรรม","ตักเตือน","0"'));
 assert.ok(csv.includes('"ความดี","เพิ่มคะแนน","7"'));
 assert.ok(csv.includes('"ปรับพฤติกรรม","เพิ่มคะแนน","5"'));
 assert.equal(csv.trim().split('\r\n').filter(x=>x.includes('"หนีเรียน"')).length,1);
});
test('CSV protects spreadsheet cells from formula injection and formats all quotes and linebreaks',()=>{
 const csv=buildCsv({scope:'selected',student:{full_name:'=HYPERLINK("example")',student_no:'001'},
  from:'2026-11-01',to:'2026-11-12',score:{
   ...scores,good:[{record_date:'2026-11-09',points:1,reason:'=2+2'}],
   behavior:[{record_date:'2026-11-10',score_type:'conduct',points:0,is_warning:true,
     reason:'"hello",\n+cmd'}]
  }});
 assert.ok(csv.includes('\'=HYPERLINK(""example"")'));
 assert.ok(csv.includes('\'=2+2'));
 assert.ok(csv.includes('""hello"", +cmd'));
 assert.equal(csvCell('-SUM(A1)'),'"\'-SUM(A1)"');
 assert.equal(csvCell(-10),'"-10"');
});
test('no partial, unconfigured, malformed or cross-mode reports are exported as complete',()=>{
 const valid={scope:'term',student,period:term,score:scores};
 const invalid=[
  {...valid,period:{available:false}},
  {...valid,score:{...scores,partial_history:true}},
  {...valid,score:{...scores,good:null}},
  {...valid,student:null},
  {...valid,scope:'all'},
  {...valid,score:{...scores,behavior:[...scores.behavior,{points:-1,score_type:'conduct'}]}}
 ];
 for(const input of invalid)assert.throws(()=>buildCsv(input));
 assert.throws(()=>buildCsv({scope:'selected',student,score:scores,
  from:'2026-11-12',to:'2026-11-01'}));
});
test('served student and parent score report offers a scoped download and keeps original archive unchanged',()=>{
 const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const served=Live.cleanLiveUi('portal-ui.js',original);
 assert.match(served,/data-portal-export-scores/);
 assert.match(served,/function downloadScoreCsv/);
 assert.match(served,/function buildCsv/);
 assert.match(served,/function csvCell/);
 assert.match(served,/period:state\.termScoreInfo/);
 assert.match(served,/state\.children\.find/);
 assert.match(served,/URL\.createObjectURL/);
 assert.match(served,/scoreExportActionMarkup\(r\)/);
 assert.equal(Live.cleanLiveUi('portal-ui.js',served),served);
 assert.doesNotMatch(original,/data-portal-export-scores/);
 const check=spawnSync(process.execPath,['--input-type=module','--check'],{
  input:served,encoding:'utf8',timeout:10000});
 assert.equal(check.status,0,check.stderr?.slice(0,1200));
});
