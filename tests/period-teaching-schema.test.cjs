'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path');
const schema=require('../scripts/schema.cjs');
const sql=fs.readFileSync(path.resolve(__dirname,'../db/002_period_teaching_notes_lab.sql'),'utf8');
function fake({addon=false,extra=null,wrongUnique=false,wrongFk=false,wrongChecksum=false}={}){
 const tabs=schema.TABLES.concat(addon?['period_teaching_notes']:[]).concat(extra?[extra]:[]);
 return {async execute(query,args=[]){
  if(query.includes('FROM information_schema.TABLES'))
   return [tabs.map(TABLE_NAME=>({TABLE_NAME}))];
  if(query.includes('FROM information_schema.TABLE_CONSTRAINTS'))
   return [[{n:schema.FK+(addon?2:0)+(wrongFk?1:0)}]];
  if(query.includes("FROM app_settings WHERE setting_key='schema_sha256'"))
   return [[{setting_value:wrongChecksum?'bad-checksum':schema.SHA}]];
  if(query.includes('FROM information_schema.COLUMNS'))
   return [['id','timetable_id','school_date','note_text','updated_by','created_at','updated_at'].map(COLUMN_NAME=>({COLUMN_NAME}))];
  if(query.includes('FROM information_schema.STATISTICS'))
   return [(wrongUnique?['school_date']:['timetable_id','school_date']).map(COLUMN_NAME=>({COLUMN_NAME}))];
  throw Error('Unexpected SQL '+query);
 }};
}
test('additive notes SQL preserves the immutable original 21-table schema and is not destructive',()=>{
 assert.match(sql,/CREATE TABLE period_teaching_notes \(/);
 assert.match(sql,/UNIQUE KEY uq_period_note\(timetable_id,school_date\)/);
 assert.match(sql,/FOREIGN KEY\(timetable_id\) REFERENCES timetables\(id\) ON DELETE RESTRICT/);
 assert.match(sql,/FOREIGN KEY\(updated_by\) REFERENCES accounts\(id\) ON DELETE RESTRICT/);
 assert.match(sql,/note_text TEXT NOT NULL/);
 assert.match(sql,/ENGINE=InnoDB/);
 assert.doesNotMatch(sql,/\bDROP\b|\bTRUNCATE\b|\bALTER TABLE\b|\bDELETE FROM\b/i);
 assert.equal(schema.TABLES.length,21,'immutable base schema');
 assert.equal(schema.FK,29,'immutable base FK count');
});
test('schema verification accepts original-only LAB or original + exactly one reviewed notes addon',async()=>{
 const base=await schema.verify(fake());
 assert.equal(base.tables,21);assert.equal(base.fks,29);
 assert.equal(base.teaching_notes_installed,false);
 const addon=await schema.verify(fake({addon:true}));
 assert.equal(addon.tables,22);assert.equal(addon.fks,31);
 assert.equal(addon.teaching_notes_installed,true);
 assert.equal(addon.checksum_valid,true);
});
test('schema verifier rejects unexpected tables, changed FK count, checksum and malformed notes unique key',async()=>{
 await assert.rejects(()=>schema.verify(fake({extra:'unknown_table'})),/schema_inventory_mismatch/);
 await assert.rejects(()=>schema.verify(fake({addon:true,extra:'unknown_table'})),/schema_inventory_mismatch/);
 await assert.rejects(()=>schema.verify(fake({addon:true,wrongFk:true})),/schema_inventory_mismatch/);
 await assert.rejects(()=>schema.verify(fake({addon:true,wrongChecksum:true})),/schema_checksum_mismatch/);
 await assert.rejects(()=>schema.verify(fake({addon:true,wrongUnique:true})),/teaching_notes_unique_key_missing/);
});
