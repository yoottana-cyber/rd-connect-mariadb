'use strict';
// Offline UI parity checks against original RD CONNECT presentation without reading school databases.
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const html=read('public/index.html'),js=read('public/app.js'),server=read('src/server.cjs');
const names=['app.css','thai-date-picker.css','theme.css','reference-ui.css','charts.css','login.css','smart-school-ui.css','period-center.css','mobile-app.css','teacher-daily-work.css','late-gate.css','admin-settings.css','student-statistics.css','portal-mobile.css','student-affairs.css','score-recording.css','teacher-score-monitor.css','school-settings.css','rd-design-system.css'];
t('restores all five authentic original RD CONNECT presentation styles in correct load order',()=>{
 const positions=names.map(x=>{
  const expected='./rd-original-'+x;
  a.match(html,new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  const style=read('public/rd-original-'+x);
  a.ok(style.length>100,expected+' unexpectedly empty');
  return html.indexOf(expected);
 });
 a.ok(positions.every((x,i)=>i===0||x>positions[i-1]));
 a.ok(html.indexOf('./rd-original-adapter.css')>positions.at(-1));
 a.ok(html.indexOf('./font.css')<positions[0]);
});
t('copies legacy school visual patterns, not a generic replacement template',()=>{
 const login=read('public/rd-original-login.css');
 const smart=read('public/rd-original-smart-school-ui.css');
 const mobile=read('public/rd-original-mobile-app.css');
 for(const q of ['.login-choice-layout','.login-choice-card','.login-crest','.login-brand'])a.ok(login.includes(q));
 for(const q of ['.rd-sidebar','.dashboard-hero','.smart-apps-card','.quick-action','.stats'])a.ok(smart.includes(q));
 for(const q of ['.rd-mobile-bar','.rd-mobile-sheet','.rd-mobile-primary'])a.ok(mobile.includes(q));
 const portal=read('public/rd-original-portal-mobile.css');
 for(const q of ['.rd-portal-mobile','.rd-portal-hero','.rd-portal-bottom','.rd-portal-quick'])a.ok(portal.includes(q));
});
t('staff attendance uses original Student cards and colored status pill actions',()=>{
 for(const q of ['attendance-list','student-name','student-sub','daily-student-badge','data-student-row','aria-pressed','data-status','all-present'])a.ok(js.includes(q),q);
 a.match(js,/querySelectorAll\('\[data-student-row\]'\)/);
 a.match(js,/dataset\.selected/);
 a.match(js,/\/api\/attendance\/daily/);
 a.match(js,/\/api\/attendance\/period/);
});
t('auth screen uses original role-selection and crest with no fake school image',()=>{
 for(const x of ['login-choice-layout','login-choice-grid','login-choice-card',"['staff'","['student'",
  "['guardian'",'login-role:choose','login-crest rd-school-crest','พัฒนาโดย ครูยุทธนา บุญจันทร์'])
  a.ok(js.includes(x),'Missing '+x);
 a.ok(js.includes('https://www.ratsada.ac.th/images/symbol.png'));
 a.ok(js.includes('function portalShell(body)'));
 for(const q of ['rd-portal-mobile','rd-portal-bar','rd-portal-bottom','rd-portal-hero','rd-portal-quick-grid'])a.ok(js.includes(q));
 a.ok(js.includes("loginRole:'choose'"));
 a.ok(js.includes('data-form="login"'));
 a.ok(js.includes("'/api/auth/login'"));
});
t('dashboard uses original Smart Apps structure and data-backed status cards',()=>{
 for(const x of ['dashboard-hero','rd-hero-greeting','smart-apps-card','quick-action','stat-cyan','stat-rose','stat-amber',
  'rd-attendance-chart','/api/dashboard',"'nav-'+x[0]",'reload-dashboard'])
  a.ok(js.includes(x),'Missing '+x);
 a.ok(!js.includes('window.RDOldWorker'));
});
t('desktop and mobile navigation preserve authorization-bound destinations',()=>{
 for(const x of ['rd-shell shell','rd-layout','rd-sidebar','rd-workspace','rd-sidebar-link','rd-sidebar-group',
  'rd-mobile-bar','rd-mobile-sheet','rd-mobile-shade','data-nav-search','data-page','aria-modal="true"'])
  a.ok(js.includes(x),'Missing '+x);
 a.ok(js.includes('const u=state.me,nav=navItems()'));
 a.ok(js.includes("app.querySelector('.rd-layout')"));
 a.ok(js.includes("moreActive?'active'"));
});
t('static route allowlist includes authentic CSS, SVG and CSP for original school crest only',()=>{
 for(const x of names)a.ok(server.includes("'/rd-original-"+x+"':'rd-original-"+x+"'"));
 a.match(server,/'\/rd-original-adapter\.css':'rd-original-adapter\.css'/);
 a.match(server,/'\/rd-connect\.svg':'rd-connect\.svg'/);
 a.match(server,/img-src 'self' data: https:\/\/www\.ratsada\.ac\.th/);
 a.match(server,/connect-src 'self'/);
 a.match(server,/frame-ancestors 'none'/);
});
t('server returns original CSS/SVG without any DB connection',async()=>{
 const Module=require('node:module'),orig=Module._load;
 try{
  Module._load=function(name,parent,main){if(name==='mysql2/promise')return {createPool(){throw Error('no_database_connection')}};return orig.apply(this,arguments)};
  const {handle,config}=require('../src/server.cjs');
  const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_SECRET:'x'.repeat(64)};
  for(const [resource,pattern,mime] of [['rd-original-login.css',/login-choice-layout/,'text/css'],
    ['rd-original-smart-school-ui.css',/dashboard-hero/,'text/css'],
    ['rd-original-adapter.css',/rd-attendance-track/,'text/css'],['rd-connect.svg',/viewBox="0 0 512 512"/,'image/svg+xml']]){
   const response=await new Promise((resolve,reject)=>{
    const res={writeHead(code,head){this.code=code;this.head=head},end(body){resolve({code:this.code,head:this.head,body:String(body)})}};
    const req={method:'GET',url:'/web/rd-connect-rebuild-lab/'+resource,headers:{}};
    handle(req,res,{p:{getConnection(){throw Error('unexpected_db_query')}},cfg:config(env)}).catch(reject);
   });
   a.equal(response.code,200,resource);a.match(response.head['Content-Type'],new RegExp(mime.replace(/[+]/g,'\\+')));
   a.match(response.body,pattern);
  }
 }finally{Module._load=orig}
});
