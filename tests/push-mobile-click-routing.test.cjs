'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const worker=fs.readFileSync(path.resolve(__dirname,'../public/sw.js'),'utf8');
const scope='https://ratsada.ac.th/web/rd-connect-rebuild-lab/';
function harness(existing=[]){
 const handlers={},notifications=[],opened=[],called=[];
 const self={
  registration:{scope,showNotification:async(title,options)=>notifications.push({title,options})},
  clients:{
   matchAll:async options=>{called.push({kind:'match',options});return existing},
   openWindow:async url=>{opened.push(url);return {url}}
  },
  addEventListener:(name,fn)=>{handlers[name]=fn},
  skipWaiting:async()=>{},claim:async()=>{}
 };
 vm.runInNewContext(worker,{self,URL,Date,Object,console});
 async function receive(data){
  let pending=Promise.resolve();
  handlers.push({data:{json(){return data}},waitUntil(p){pending=Promise.resolve(p)}});
  await pending;
  return notifications.at(-1);
 }
 async function click(url){
  let pending=Promise.resolve();
  handlers.notificationclick({
   notification:{data:{url},close(){called.push({kind:'close'})}},
   waitUntil(p){pending=Promise.resolve(p)}
  });
  await pending;
  return opened.at(-1)||null;
 }
 return {handlers,notifications,opened,called,receive,click};
}
test('private school Push categories open authenticated event lists, not student IDs',async()=>{
 const scenarios=[
  [{kind:'school_notice',audience:'teacher',event_key:'truancy'},'?tab=advisorCenter'],
  [{kind:'school_notice',audience:'affairs',event_key:'late'},'?tab=lateGate'],
  [{kind:'school_notice',audience:'teacher',event_key:'attendance_reminder'},'?tab=attendance'],
  [{kind:'school_notice',audience:'admin',event_key:'attendance_daily'},'?tab=attendance'],
  [{kind:'school_notice',audience:'teacher',event_key:'behavior'},'?tab=notifications'],
  [{kind:'school_notice',audience:'teacher',event_key:'message'},'?tab=notifications'],
  [{kind:'school_notice',audience:'student',event_key:'late'},'?login=student'],
  [{kind:'school_notice',audience:'guardian',event_key:'truancy'},'?login=guardian'],
  [{kind:'push_test',audience:'teacher'},'?tab=notifications']
 ];
 for(const [payload,query] of scenarios){
  const h=harness();
  const n=await h.receive(payload);
  assert.equal(n.options.data.url,scope+query);
  assert.equal(n.options.data.url.includes('student_id'),false);
  assert.equal(n.options.data.url.includes('notice_id'),false);
  assert.ok(!n.options.body.includes('เลขประจำตัว'));
  assert.equal(await h.click(n.options.data.url),scope+query);
 }
});
test('untrusted Push text and deep links cannot reveal a student or escape app scope',async()=>{
 const h=harness();
 const msg=await h.receive({kind:'unknown',title:'ชื่อเด็ก 123',body:'ข้อมูลลับ 456',audience:'teacher',
  event_key:'fake',url:'https://bad.example/steal?id=12'});
 assert.doesNotMatch(msg.title,/123|เด็ก/);
 assert.doesNotMatch(msg.options.body,/456|ลับ/);
 assert.equal(msg.options.data.url,scope+'?tab=notifications');
 assert.equal(await h.click('https://bad.example/steal'),scope);
 assert.equal(await h.click(scope+'?tab=lateGate&notice_id=23'),scope);
 assert.equal(await h.click(scope+'?tab=advisorCenter'),scope+'?tab=advisorCenter');
});
test('Push click focuses an existing matching PWA window instead of duplicating it',async()=>{
 const actions=[];
 const existing=[{
  url:scope+'?tab=attendance',
  async navigate(url){actions.push({kind:'navigate',url});return {async focus(){actions.push({kind:'focus'})}}}
 }];
 const h=harness(existing);
 const event=await h.receive({kind:'school_notice',event_key:'truancy',audience:'teacher'});
 await h.click(event.options.data.url);
 assert.deepEqual(actions,[{kind:'navigate',url:scope+'?tab=advisorCenter'},{kind:'focus'}]);
 assert.deepEqual(h.opened,[]);
 assert.ok(h.called.some(x=>x.kind==='close'));
});
test('Push clicks never navigate a different app on the same domain',async()=>{
 const actions=[],different={url:'https://ratsada.ac.th/other-app/',
  async navigate(url){actions.push(url)}};
 const h=harness([different]);
 const n=await h.receive({kind:'school_notice',event_key:'late',audience:'affairs'});
 assert.equal(await h.click(n.options.data.url),scope+'?tab=lateGate');
 assert.deepEqual(actions,[]);
});
test('the original legacy service-worker file remains unchanged by this safe routing',()=>{
 const old=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/sw.js'),'utf8');
 assert.match(old,/notificationclick/);
 assert.match(worker,/RD_CONNECT_WEB_RELEASE_NOTIFY_20261109_CATEGORY_ROUTE/);
 assert.match(worker,/self\.clients\.matchAll/);
 assert.doesNotMatch(worker,/caches\.open|\.addAll\(/);
});
