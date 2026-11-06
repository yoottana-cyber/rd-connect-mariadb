'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
function served(name){
 const result={};
 preview({method:'GET'},{
  writeHead(status,headers){result.status=status;result.headers=headers},
  end(buffer){result.body=String(buffer)}
 },{pathname:'/original-ui/'+name},{
  mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'}
 },()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),
 ()=>{throw Error('unexpected static response')});
 assert.equal(result.status,200,name);
 return result.body;
}
test('original school score module remains immutable; served staff adapter permits student affairs serious rules',()=>{
 const old=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/score-recording.js'),'utf8');
 assert.match(old,/getUser\(\)\?\.role==='teacher'&&Number\(getUser\(\)\?\.student_affairs\)===1/);
 const js=served('score-recording.js');
 assert.match(js,/\['teacher','staff'\]\.includes\(getUser\(\)\?\.role\)/);
 assert.doesNotMatch(js,/getUser\(\)\?\.role==='teacher'&&Number\(getUser\(\)\?\.student_affairs\)===1/);
 assert.equal(fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/score-recording.js'),'utf8'),old);
});
test('school score history displays zero-point warnings, but does not mislabel later deductions as warnings',()=>{
 const old=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/score-history.js'),'utf8');
 assert.match(old,/Number\(row.warning_no\)>0/);
 const js=served('score-history.js');
 assert.match(js,/Number\(row.warning_no\)>0&&Number\(row.points\)===0/);
 assert.doesNotMatch(js,/\$\{esc\(scoreDate\(row.created_at\)\)\}/);
 assert.match(js,/row.record_date\?scoreSchoolDate\(row.record_date\):scoreDate\(row.created_at\)/);
 assert.match(js,/timeZone:'UTC'/);
 assert.equal(fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/score-history.js'),'utf8'),old);
});
