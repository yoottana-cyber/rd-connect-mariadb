'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const LiveUI=require('../src/legacy-live-ui.cjs');
const Patch=require('../src/rd-care-message-retry-ui.cjs');
const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/student-affairs.js'),'utf8');
const served=LiveUI.cleanLiveUi('student-affairs.js',original);
function harness(api){
 const begin=served.indexOf("  bind('#affairsMessageCompose','submit',async(e,el)=>{");
 const end=served.indexOf('\n  });',begin);
 assert.ok(begin>0&&end>begin);
 const snippet=served.slice(begin,end+6);
 const state={messageStudent:{id:42,full_name:'นักเรียนทดสอบ'},
  messageRequestFingerprint:'',messageRequestId:null,messageInFlight:false,
  messageMatches:[],messageSearch:'sample'};
 const button={isConnected:true,disabled:false};
 const form={fields:{subject:' เชิญเข้าพบฝ่ายกิจการ ',body:' กรุณาพบครูช่วงพักกลางวัน '},
  querySelector(selector){assert.equal(selector,'button[type="submit"]');return button}};
 const toast=[],requests=[];let serial=0,refresh=0,handler;
 const uuid={randomUUID(){serial++;return '00000000-0000-4000-8000-'+String(serial).padStart(12,'0')}};
 const bind=(selector,event,fn)=>{assert.equal(selector,'#affairsMessageCompose');assert.equal(event,'submit');handler=fn};
 const fn=new Function('bind','state','api','toast','messages','confirm','FormData','crypto',snippet);
 class FormDataMock{constructor(el){this.fields=el.fields}get(key){return this.fields[key]}}
 fn(bind,state,async(url,options)=>{
  requests.push({url,body:options.body});
  return api(url,options);
 },message=>toast.push(message),async()=>{refresh++},()=>true,FormDataMock,uuid);
 return {state,requests,toast,form,button,submit:()=>handler({preventDefault(){}},form),
  serial:()=>serial,refresh:()=>refresh};
}
test('live Student Affairs UI patches sender UUID atomically and leaves RAR source immutable',()=>{
 assert.match(original,/student_id:student\.id,subject:String/);
 assert.match(served,/RD_CARE_AFFAIRS_MESSAGE_STABLE_RETRY_V1/);
 assert.match(served,/request_id:state\.messageRequestId/);
 assert.match(served,/state\.messageRequestId=crypto\.randomUUID\(\)/);
 assert.doesNotMatch(served,/request_id:crypto\.randomUUID\(\)/);
 assert.match(served,/already_sent\?'ข้อความนี้บันทึกไว้แล้ว ไม่ได้ส่งซ้ำ'/);
 assert.match(served,/ยังไม่ยืนยันว่ามือถือได้รับ/);
 assert.equal(LiveUI.cleanLiveUi('student-affairs.js',served),served);
 assert.equal(Patch.patch(served),served);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
});
test('response lost after server commit does not create a duplicate student inbox message on retry',async()=>{
 const stored=new Map();let attempts=0;
 const ui=harness(async(_url,{body})=>{
  attempts++;
  const key=body.request_id;
  if(!stored.has(key))stored.set(key,{student_id:body.student_id,subject:body.subject,body:body.body});
  if(attempts===1)throw Error('HTTP_RESPONSE_LOST_AFTER_COMMIT');
  return {ok:true,already_sent:true,push_devices:0};
 });
 await assert.rejects(ui.submit(),/HTTP_RESPONSE_LOST_AFTER_COMMIT/);
 assert.equal(ui.state.messageInFlight,false);
 assert.equal(ui.button.disabled,false);
 assert.equal(ui.state.messageRequestId,ui.requests[0].body.request_id);
 await ui.submit();
 assert.equal(ui.requests[1].body.request_id,ui.requests[0].body.request_id);
 assert.equal(stored.size,1,'the server idempotency key must be reused for the committed message');
 assert.equal(ui.serial(),1);
 assert.equal(ui.state.messageRequestId,null);
 assert.equal(ui.state.messageRequestFingerprint,'');
 assert.equal(ui.refresh(),1);
 assert.ok(ui.toast.some(x=>x.includes('ไม่ได้ส่งซ้ำ')));
});
test('edited recipient text starts a new request ID while an uncertain send retains its key',async()=>{
 const calls=[];
 const ui=harness(async(_url,{body})=>{calls.push(body);throw Error('TIMEOUT')});
 await assert.rejects(ui.submit(),/TIMEOUT/);
 const old=ui.state.messageRequestId;
 ui.form.fields.body='ขอพบนักเรียนหลังเลิกเรียน';
 await assert.rejects(ui.submit(),/TIMEOUT/);
 assert.equal(calls.length,2);
 assert.notEqual(calls[1].request_id,old);
 assert.equal(ui.state.messageRequestId,calls[1].request_id);
 assert.equal(ui.serial(),2);
 assert.equal(ui.button.disabled,false);
});
test('double submit while a request is in flight never starts a second POST',async()=>{
 let complete,posted=0;
 const ui=harness(async()=>{
  posted++;
  await new Promise(resolve=>{complete=resolve});
  return {ok:true,already_sent:false,push_devices:0};
 });
 const first=ui.submit();
 await Promise.resolve();
 assert.equal(ui.state.messageInFlight,true);
 const second=ui.submit();
 await second;
 assert.equal(posted,1);
 assert.equal(ui.serial(),1);
 complete();
 await first;
 assert.equal(ui.state.messageInFlight,false);
 assert.equal(ui.button.disabled,false);
});
test('a different served asset cannot receive a half-installed retry patch',()=>{
 const variant=served.replace('RD_CARE_AFFAIRS_MESSAGE_STABLE_RETRY_V1','DIFFERENT_MARKER')
  .replace('state.messageInFlight=true;','state.messageInFlight2=true;');
 assert.equal(Patch.patch(variant),variant);
});
