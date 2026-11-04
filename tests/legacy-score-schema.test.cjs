'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const Schema=require('../scripts/schema.cjs');
const sql=fs.readFileSync(path.join(__dirname,'../db/003_score_bulk_lab.sql'),'utf8');
function mock({notes=true,scores=true,partial=false,extra=false,wrongForeignKey=false,wrongUnique=false}={}){
 const tables=[...Schema.TABLES,
  ...(notes?['period_teaching_notes']:[]),
  ...(scores?['merit_rules','score_bulk_requests','merit_awards']:[]),
  ...(partial?['merit_rules']:[]),...(extra?['unknown_table']:[])];
 return {async execute(q,params=[]){
  if(q.includes('FROM information_schema.TABLES'))return [tables.map(TABLE_NAME=>({TABLE_NAME}))];
  if(q.includes('FROM information_schema.TABLE_CONSTRAINTS'))
   return [[{n:Schema.FK+(notes?2:0)+(scores?3:0)+(wrongForeignKey?1:0)}]];
  if(q.includes("FROM app_settings WHERE setting_key='schema_sha256'"))
   return [[{setting_value:Schema.SHA}]];
  if(q.includes('FROM information_schema.COLUMNS')){
   let values=[];
   if(params[0]==='period_teaching_notes')
    values=['id','timetable_id','school_date','note_text','updated_by','created_at','updated_at'];
   if(params[0]==='score_bulk_requests')
    values=['id','actor_id','request_id','payload_sha256','result_json','created_at'];
   if(params[0]==='merit_rules')values=['id','code','title','points','active','created_at'];
   if(params[0]==='merit_awards')values=['score_entry_id','merit_rule_id','school_date'];
   return [values.map(COLUMN_NAME=>({COLUMN_NAME}))];
  }
  if(q.includes('FROM information_schema.STATISTICS')){
   const names=q.includes("INDEX_NAME='uq_period_note'")?['timetable_id','school_date']:
     wrongUnique?['request_id']:['actor_id','request_id'];
   return [names.map(COLUMN_NAME=>({COLUMN_NAME}))];
  }
  throw Error('Unexpected query '+q);
 }};
}
test('score migration is additive, FK-backed, and never inserts school policy defaults',()=>{
 assert.match(sql,/USE ratsadaa_rebuild_lab;/);
 for(const n of ['merit_rules','score_bulk_requests','merit_awards'])
  assert.match(sql,new RegExp('CREATE TABLE '+n+' \\('));
 assert.match(sql,/UNIQUE KEY uq_score_bulk_actor_request\(actor_id,request_id\)/);
 assert.match(sql,/FOREIGN KEY\(actor_id\) REFERENCES accounts\(id\) ON DELETE RESTRICT/);
 assert.match(sql,/FOREIGN KEY\(score_entry_id\) REFERENCES score_entries\(id\) ON DELETE RESTRICT/);
 assert.match(sql,/FOREIGN KEY\(merit_rule_id\) REFERENCES merit_rules\(id\) ON DELETE RESTRICT/);
 assert.match(sql,/school_date DATE NOT NULL/);
 const statements=sql.split('\n').filter(line=>!line.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(statements,/\bDROP\b|\bTRUNCATE\b|\bALTER TABLE\b|\bDELETE FROM\b|\bINSERT INTO merit_rules\b/i);
});
test('schema verification permits all combinations of complete additive migrations',async()=>{
 for(const [notes,scores,tables,fks] of [
  [false,false,21,29],
  [true,false,22,31],
  [false,true,24,32],
  [true,true,25,34]
 ]){
  const r=await Schema.verify(mock({notes,scores}));
  assert.equal(r.tables,tables);
  assert.equal(r.fks,fks);
  assert.equal(r.score_bulk_installed,scores);
  assert.equal(r.teaching_notes_installed,notes);
 }
});
test('schema guard rejects partial installation, extras, broken FK and missing unique idempotency key',async()=>{
 await assert.rejects(()=>Schema.verify(mock({notes:true,scores:false,partial:true})),/score_bulk_partial_install/);
 await assert.rejects(()=>Schema.verify(mock({extra:true})),/schema_inventory_mismatch/);
 await assert.rejects(()=>Schema.verify(mock({wrongForeignKey:true})),/schema_inventory_mismatch/);
 await assert.rejects(()=>Schema.verify(mock({wrongUnique:true})),/score_bulk_unique_key_missing/);
});
