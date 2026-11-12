'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const Live=require('../src/legacy-live-ui.cjs');
const Import=require('../src/legacy-unified-import-live.cjs');
const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/unified-import.js'),'utf8');
test('served student roster import validates the same max sizes as the MariaDB backend',()=>{
 const served=Live.cleanLiveUi('unified-import.js',original);
 for(const item of [
  'values.student_no.length>32','values.full_name.length>180',
  'values.roll_no>200','{3,80}$/i.test(values.username)',
  'values.password.length<8||values.password.length>128',
  'Password ต้องยาว 8–128 ตัว','เลขที่ต้องอยู่ในช่วง 1–200']){
  assert.ok(served.includes(item),'missing served validation: '+item);
 }
 assert.ok(original.includes('values.student_no.length>40'),'archived UI must remain unmodified');
 assert.ok(original.includes('values.password.length<4'),'archived UI must remain unmodified');
 assert.equal(Live.cleanLiveUi('unified-import.js',original),served);
 const check=spawnSync(process.execPath,['--input-type=module','--check'],
  {input:served,encoding:'utf8',timeout:10000});
 assert.equal(check.status,0,check.stderr.slice(0,900));
});
test('MariaDB import conversion enforces all corresponding boundaries',()=>{
 const row={classroom:'ม.3/8',roll_no:200,student_no:'S'.repeat(32),
  full_name:'ท'.repeat(180),username:'u'.repeat(80),password:'a'.repeat(8)};
 const converted=Import.convert(row,'with_accounts');
 assert.equal(converted.roll_no,200);
 assert.equal(converted.student_no.length,32);
 assert.equal(converted.full_name.length,180);
 assert.equal(converted.student_username.length,80);
 assert.throws(()=>Import.convert({...row,student_no:'S'.repeat(33)},'roster_only'),{code:'invalid_text'});
 assert.throws(()=>Import.convert({...row,roll_no:201},'roster_only'),{code:'invalid_roll_no'});
 assert.throws(()=>Import.convert({...row,full_name:'ท'.repeat(181)},'roster_only'),{code:'invalid_text'});
 assert.throws(()=>Import.convert({...row,password:'abcdefg'},'with_accounts'),{code:'password_minimum_8'});
});
