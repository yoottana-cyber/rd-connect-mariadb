'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const {config}=require('../src/server.cjs');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function servedImport(){
 const answer={};
 preview({method:'GET'},{writeHead(status){answer.status=status},end(bytes){answer.js=String(bytes)}},
  {pathname:'/original-ui/unified-import.js'},
  config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
    RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_DB_NAME:'ratsadaa_rebuild_lab',
    RD_APP_SECRET:'x'.repeat(64),RD_LEGACY_UI_PREVIEW:'1',
    RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'}),
  ()=>({'Content-Security-Policy':"script-src 'self'"}),
  ()=>{throw Error('unexpected static response')});
 assert.equal(answer.status,200);
 return answer.js;
}
function livePrepare(js){
 const a=js.indexOf('export function prepareRows(');
 const b=js.indexOf('const chunks=',a);
 assert.ok(a>=0&&b>a);
 return new Function('const HEADER="classroom,roll_no,student_no,full_name,username,password";\n'+
  js.slice(a,b).replace('export function prepareRows','function prepareRows')+
  '\nreturn prepareRows;')();
}
const headers=['classroom','roll_no','student_no','full_name','username','password'];
test('only student_no must be unique, and room/roll uniqueness index is removed by dedicated migration',()=>{
 const base=read('db/001_schema.sql');
 assert.match(base,/student_no VARCHAR\(32\) NOT NULL UNIQUE/);
 const migration=read('db/005_student_no_unique_only.sql');
 assert.match(migration,/USE `ratsadaa_rebuild_lab`/);
 assert.match(migration,/DROP INDEX IF EXISTS uq_student_live_room_roll/);
 assert.doesNotMatch(migration,/DROP\s+TABLE|TRUNCATE|DELETE\s+FROM|UPDATE\s+students/i);
 assert.doesNotMatch(migration,/DROP INDEX.*student_no/);
 // 001 must not be changed: its SHA-256 is the expected installed checksum.
 assert.match(base,/UNIQUE KEY uq_student_live_room_roll/);
});
test('live file accepts duplicate roll numbers but rejects duplicate student numbers',()=>{
 const js=servedImport(),rooms=[{label:'ม.3/8'}];
 assert.doesNotMatch(js,/rolls\.has\(rollkey\)|rolls\.add\(rollkey\)/);
 const prepare=livePrepare(js);
 const two=prepare([headers,
  ['ม.3/8','1','19460','ตัวอย่าง ก','',''],
  ['ม.3/8','1','19461','ตัวอย่าง ข','','']],rooms,{rosterOnly:true});
 assert.deepEqual(two.map(x=>x.status),['ready','ready']);
 const repeated=prepare([headers,
  ['ม.3/8','1','19460','ตัวอย่าง ก','',''],
  ['ม.3/8','2','19460','ตัวอย่าง ข','','']],rooms,{rosterOnly:true});
 assert.deepEqual(repeated.map(x=>x.status),['ready','error']);
 assert.match(repeated[1].message,/เลขประจำตัวนักเรียน/);
 const username=prepare([headers,
  ['ม.3/8','1','19460','ตัวอย่าง ก','student_1',''],
  ['ม.3/8','2','19461','ตัวอย่าง ข','student_1','']],rooms,{rosterOnly:false});
 assert.equal(username[1].status,'error','authentication usernames remain unique');
});
test('the exact original UI source stays untouched for checksum/reference',()=>{
 const original=read('legacy-original-web/unified-import.js');
 assert.match(original,/rolls\.has\(rollkey\)/);
 assert.match(servedImport(),/ROSTER_COMMIT_CHUNK=20/);
});
