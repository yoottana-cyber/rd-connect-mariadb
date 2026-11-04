'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const Preview=require('../src/legacy-preview.cjs'),
 Live=require('../src/legacy-live-ui.cjs'),
 Features=require('../src/legacy-read-features.cjs'),
 D=require('../src/database.cjs');
const dir=path.resolve(__dirname,'../legacy-original-web');
const source=fs.readFileSync(path.join(dir,'student-affairs.js'),'utf8');
function served(name){
 const out={};
 Preview.preview({method:'GET'},{
  writeHead(status){out.status=status},
  end(body){out.js=String(body)}
 },{pathname:'/original-ui/'+name},
 {mount:'/web/rd-connect-rebuild-lab',env:{
   RD_OPERATION_MODE:'live',RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'
 }},()=>({'Content-Security-Policy':"script-src 'self'"}),
 ()=>{throw Error('Unexpected fallthrough')});
 assert.equal(out.status,200,name);
 return out.js;
}
function assertScript(text){
 const js=text.replace(/^import .*;$/gm,'').replace(/^export /gm,'');
 assert.doesNotThrow(()=>new Function(js));
}
test('live Student Affairs adjustment ledger filters by grade, room, status, name and page size',()=>{
 const js=served('student-affairs.js');
 assert.match(js,/adjustmentGrade:0,adjustmentRoomId:0/);
 assert.match(js,/id="affairsAdjustmentRoom"/);
 assert.match(js,/id="affairsAdjustmentLimit"/);
 assert.match(js,/byRoom=state\.adjustmentRoomId\?byGrade\.filter/);
 assert.match(js,/state\.adjustmentStatus!=='all'/);
 assert.match(js,/state\.adjustmentQuery\.trim\(\)/);
 assert.match(js,/sum=key=>visible\.reduce/);
 assert.match(js,/visible\.slice\(0,state\.adjustmentLimit\|\|visible\.length\)/);
 assert.match(js,/state\.adjustmentRoomId=0;return trackAdjustments\(false\)/);
 assert.match(js,/bind\('#affairsAdjustmentRoom','change'/);
 assert.match(js,/bind\('#affairsAdjustmentLimit','change'/);
 assert.match(js,/คะแนนความดีแยกต่างหาก/);
 assert.equal(js.includes("api('/api/affairs/behavior/summary?date="),false);
 assert.equal((js.match(/api\('\/api\/affairs\/behavior\/monitor\/summary'\)/g)||[]).length,2);
 assert.match(js,/api\('\/api\/affairs\/behavior\/monitor\/history\?student_id=/);
 assert.match(js,/mode:'all',esc,readOnly:true/);
 assertScript(js);
});
test('student affairs UI source is unchanged, repeated patch and school variations cannot cause HTTP 500',()=>{
 const first=Live.cleanLiveUi('student-affairs.js',source);
 const twice=Live.cleanLiveUi('student-affairs.js',first);
 assert.equal(first,twice);
 assertScript(twice);
 const variant=source.replace("adjustmentGrade:0,adjustmentStatus:'all'",
  "adjustmentGrade:0,adjustmentStatus:'pending'");
 assert.notEqual(variant,source);
 const adapted=Live.cleanLiveUi('student-affairs.js',variant);
 assertScript(adapted);
 assert.ok(adapted.includes("api('/api/affairs/behavior/monitor/summary')"));
 assert.ok(!adapted.includes('id="affairsAdjustmentRoom"'),
  'no half-applied room filter when original layout differs');
 assert.match(fs.readFileSync(path.join(dir,'student-affairs.js'),'utf8'),
  /api\('\/api\/affairs\/behavior\/summary\?date=/);
});
test('score history shows actual approved adjustment rule and school date when extension exists',async()=>{
 const prevOne=D.one,prevRows=D.rows,queries=[];
 D.one=async(_db,sql,args)=>{
  queries.push({sql,args});return {id:22};
 };
 D.rows=async(_db,sql,args=[])=>{
  queries.push({sql,args});
  if(sql.includes('information_schema.TABLES')){
   const keys=sql.includes("'merit_rules'")?
    ['merit_rules','score_bulk_requests','merit_awards']:
    ['adjustment_rules','adjustment_awards'];
   return keys.map(TABLE_NAME=>({TABLE_NAME}));
  }
  if(sql.includes('UNION ALL'))return [
   {id:'27',student_id:22,score_type:'adjustment',points:5,
    reason:'ทำกิจกรรมปรับพฤติกรรม',action_name:'กิจกรรมจิตอาสา',
    record_date:'2026-11-05',created_at:'2026-11-05 08:00:00',
    warning_number:0,warning_only:0},
   {id:'28',student_id:22,score_type:'conduct',points:10,
    reason:'ผิดระเบียบ',action_name:'ขาดเรียนโดยไม่มีเหตุผล',
    record_date:'2026-11-04',created_at:'2026-11-04 08:00:00',
    warning_number:3,warning_only:0}
  ];
  if(sql.includes('GROUP BY score_type'))return [
   {score_type:'conduct',points:10},
   {score_type:'adjustment',points:5},
   {score_type:'merit',points:200}
  ];
  throw Error('Unexpected SQL: '+sql);
 };
 try{
  const result=await Features.scoreHistory({}, {id:3,role:'affairs'},22,0);
  assert.equal(result.read_only,true);
  assert.deepEqual(result.items.map(item=>item.points),[5,-10]);
  assert.equal(result.items[0].action_name,'กิจกรรมจิตอาสา');
  assert.equal(result.items[0].record_date,'2026-11-05');
  assert.equal(result.behavior_deducted,10);
  assert.equal(result.behavior_adjusted,5);
  assert.equal(result.behavior_remaining,5,
   'merit points must not offset behavior deductions');
  assert.equal(result.good_total,200);
  assert.ok(result.items.every(item=>item.can_delete===0));
  const sql=queries.find(x=>x.sql.includes('UNION ALL')).sql;
  assert.match(sql,/LEFT JOIN adjustment_awards aw ON aw.score_entry_id=x.id/);
  assert.match(sql,/LEFT JOIN adjustment_rules ar ON ar.id=aw.adjustment_rule_id/);
  assert.match(sql,/COALESCE\(ar.title,mr.title,c.title\)/);
  assert.match(sql,/COALESCE\(aw.school_date,m.school_date,b.school_date,DATE\(x.created_at\)\)/);
  assert.match(sql,/x.is_void=0/);
 }finally{D.one=prevOne;D.rows=prevRows}
});
test('score history still works without optional adjustment tables',async()=>{
 const oldOne=D.one,oldRows=D.rows,queries=[];
 D.one=async()=>({id:22});
 D.rows=async(_db,sql,args=[])=>{
  queries.push(sql);
  if(sql.includes('information_schema.TABLES')){
   if(sql.includes("'merit_rules'"))
    return ['merit_rules','score_bulk_requests','merit_awards'].map(TABLE_NAME=>({TABLE_NAME}));
   return [{TABLE_NAME:'adjustment_rules'}]; // missing award table
  }
  if(sql.includes('UNION ALL'))return [];
  if(sql.includes('GROUP BY score_type'))return [{score_type:'conduct',points:1}];
  throw Error('Unexpected SQL');
 };
 try{
  const result=await Features.scoreHistory({}, {id:3,role:'affairs'},22,0);
  assert.equal(result.behavior_remaining,1);
  const sql=queries.find(x=>x.includes('UNION ALL'));
  assert.doesNotMatch(sql,/adjustment_awards/);
  assert.match(sql,/COALESCE\(m.school_date,b.school_date,DATE\(x.created_at\)\)/);
 }finally{D.one=oldOne;D.rows=oldRows}
});
test('read only school monitoring totals never mix merit with behavior adjustment',()=>{
 const sql=fs.readFileSync(path.join(__dirname,'../src/legacy-read-features.cjs'),'utf8');
 assert.match(sql,/SUM\(CASE WHEN score_type='merit' THEN points ELSE 0 END\) AS good_total/);
 assert.match(sql,/SUM\(CASE WHEN score_type='conduct' THEN points ELSE 0 END\) AS behavior_deducted/);
 assert.match(sql,/SUM\(CASE WHEN score_type='adjustment' THEN points ELSE 0 END\) AS behavior_adjusted/);
 assert.match(sql,/GREATEST\(0,COALESCE\(x.behavior_deducted,0\)-COALESCE\(x.behavior_adjusted,0\)\)/);
});
