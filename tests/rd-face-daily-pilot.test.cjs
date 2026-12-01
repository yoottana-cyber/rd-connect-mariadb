const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const app=fs.readFileSync(path.join(__dirname,'../legacy-original-web/app.js'),'utf8');
const patched=require('../src/rd-face-daily-patch.cjs')(app);
test('daily scan starts from existing attendance and preserves manual corrections',()=>{
 assert.notEqual(patched,app);
 const bind=patched.slice(patched.indexOf(' if(daily && state.students.length'),patched.indexOf(" $('#periodDay')?.",patched.indexOf(' if(daily && state.students.length')));
 const state={roomId:1,date:'today',tab:'attendance',students:[{id:1},{id:2},{id:3}],statuses:{1:'present',2:'late',3:'leave'},faceReviewed:new Set(['2','3'])};
 let scanner;
 vm.runInNewContext(bind,{daily:true,state,dateToday:()=>'today',document:{querySelector:()=>({})},window:{RDFaceDaily:{attach(options){scanner=options}}},updateAttendanceControls(){}});
 scanner.begin();
 assert.deepEqual(state.statuses,{1:null,2:'late',3:'leave'});
 assert.equal(scanner.confirmPresent('1'),true);
 assert.equal(scanner.confirmPresent('1'),false);
 assert.equal(scanner.confirmPresent('2'),false);
 assert.equal(scanner.active(),true);
 state.roomId=2;assert.equal(scanner.active(),false);
});
test('pending pupils block the ordinary whole-room save',async()=>{
 const body=patched.slice(patched.indexOf('async function saveAttendance(){'),patched.indexOf(' if(!state.students.length||state.attendanceSaving)return;',patched.indexOf('async function saveAttendance(){')));
 let warned=false,wrote=false;
 await vm.runInNewContext(body+'write()} saveAttendance()',{
  state:{kind:'daily',students:[{id:1}],statuses:{1:null}},toast(){warned=true},write(){wrote=true}});
 assert.equal(warned,true);assert.equal(wrote,false);
});
