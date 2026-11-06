'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),Schema=require('../scripts/schema.cjs');
const sql=fs.readFileSync(path.join(__dirname,'../db/004_adjustment_lab.sql'),'utf8');
function mock({notes=true,score=true,adjust=true,partial=false,extra=false,wrongFks=false}={}){
 const tables=[...Schema.TABLES,...(notes?['period_teaching_notes']:[]),
  ...(score?['merit_rules','score_bulk_requests','merit_awards']:[]),
  ...(adjust?['adjustment_rules','adjustment_awards']:[]),
  ...(partial?['adjustment_rules']:[]),
  ...(extra?['unexpected_table']:[])];
 return {async execute(query,args=[]){
  if(query.includes('FROM information_schema.TABLES'))
   return [tables.map(TABLE_NAME=>({TABLE_NAME}))];
  if(query.includes('FROM information_schema.TABLE_CONSTRAINTS'))
   return [[{n:Schema.FK+(notes?2:0)+(score?3:0)+(adjust?2:0)+(wrongFks?1:0)}]];
  if(query.includes("FROM app_settings WHERE setting_key='schema_sha256'"))
   return [[{setting_value:Schema.SHA}]];
  if(query.includes('FROM information_schema.STATISTICS')){
   const columns=query.includes("INDEX_NAME='uq_period_note'")?['timetable_id','school_date']:
    ['actor_id','request_id'];
   return [columns.map(COLUMN_NAME=>({COLUMN_NAME}))];
  }
  if(query.includes('FROM information_schema.COLUMNS')){
   const data={
    period_teaching_notes:['id','timetable_id','school_date','note_text','updated_by','created_at','updated_at'],
    score_bulk_requests:['id','actor_id','request_id','payload_sha256','result_json','created_at'],
    merit_rules:['id','code','title','points','active'],
    merit_awards:['score_entry_id','merit_rule_id','school_date'],
    adjustment_rules:['id','code','title','points','active'],
    adjustment_awards:['score_entry_id','adjustment_rule_id','school_date']
   };
   return [(data[args[0]]||[]).map(COLUMN_NAME=>({COLUMN_NAME}))];
  }
  throw Error('Unexpected query '+query);
 }};
}
test('004 contains only additive structures with two FK constraints and no default school-policy rows',()=>{
 assert.match(sql,/USE ratsadaa_rebuild_lab/);
 assert.match(sql,/CREATE TABLE adjustment_rules/);
 assert.match(sql,/CREATE TABLE adjustment_awards/);
 assert.match(sql,/FOREIGN KEY\(score_entry_id\) REFERENCES score_entries\(id\)/);
 assert.match(sql,/FOREIGN KEY\(adjustment_rule_id\) REFERENCES adjustment_rules\(id\)/);
 assert.match(sql,/school_date DATE NOT NULL/);
 const statements=sql.split('\n').filter(x=>!x.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(statements,/\bDROP\b|\bTRUNCATE\b|\bALTER TABLE\b|\bDELETE FROM\b|\bINSERT INTO\b/i);
});
test('schema gate accepts the full 27-table 36-FK LAB without touching base checksum',async()=>{
 const r=await Schema.verify(mock());
 assert.equal(r.tables,27);assert.equal(r.fks,36);assert.equal(r.checksum_valid,true);
 assert.equal(r.teaching_notes_installed,true);
 assert.equal(r.score_bulk_installed,true);
 assert.equal(r.adjustment_installed,true);
});
test('schema gate accepts only previous complete combinations, refuses partial or unbacked adjustments',async()=>{
 const prev=await Schema.verify(mock({adjust:false}));
 assert.equal(prev.tables,25);assert.equal(prev.fks,34);assert.equal(prev.adjustment_installed,false);
 await assert.rejects(()=>Schema.verify(mock({adjust:false,partial:true})),/adjustment_partial_install/);
 await assert.rejects(()=>Schema.verify(mock({score:false,adjust:true})),/adjustment_requires_score_schema/);
 await assert.rejects(()=>Schema.verify(mock({extra:true})),/schema_inventory_mismatch/);
 await assert.rejects(()=>Schema.verify(mock({wrongFks:true})),/schema_inventory_mismatch/);
});
