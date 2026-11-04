'use strict';
// LAB-only, opt-in bridge. Original presentation assets remain unchanged on disk.
// The legacy "token" is a NON-SECRET UI marker; authorization always uses the
// MariaDB HttpOnly cookie, checked by the existing server on every request.
(()=>{
 const script=document.currentScript;
 if(!script)return;
 const originalFetch=window.fetch.bind(window);
 const prefix=new URL('.',script.src).pathname;
 if(!prefix.endsWith('/original-ui/'))return;
 const appPrefix=prefix.slice(0,-'original-ui/'.length);
 const oldApi=prefix+'api/';
 const newApi=appPrefix+'api/';
 const dummyToken='0'.repeat(64);
 let csrf=null,staffId=null;
 const todayBkk=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const make=(status,data)=>new Response(JSON.stringify(data),{
  status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}
 });
 const reasons={
  legacy_api_not_yet_mapped:'เมนูนี้อยู่ระหว่างเชื่อมต่อกับ MariaDB ในระบบทดสอบ จึงยังไม่สามารถบันทึกหรือโหลดข้อมูลส่วนนี้ได้',
  historical_roster_not_supported_in_lab:'ระบบทดสอบยังไม่รองรับทะเบียนนักเรียนย้อนหลัง กรุณาเลือกวันที่ปัจจุบัน',
  historical_dashboard_not_supported_in_lab:'ข้อมูลภาพรวมย้อนหลังยังไม่พร้อมในระบบทดสอบ',
  staff_role_required:'หน้านี้สำหรับครูและบุคลากรเท่านั้น'
 };
 const problem=(code,status=501)=>make(status,{ok:false,error:reasons[code]||code,error_code:code});
 const asStaff=(record)=>{
  const role=record?.role;
  if(!['admin','teacher','affairs'].includes(role))return null;
  return {id:record.id,username:record.username,display_name:record.display_name,
   role:role==='affairs'?'staff':role,student_affairs:role==='affairs'?1:0};
 };
 async function upstream(route,method='GET',init={}){
  const headers=new Headers(init.headers||{});
  headers.delete('Authorization'); // Never forward old site's bearer secrets.
  headers.delete('X-RD-CSRF');
  headers.set('Accept','application/json');
  if(method==='POST'&&csrf)headers.set('X-RD-CSRF',csrf);
  return originalFetch(newApi+route,{
   ...init,method,headers,credentials:'same-origin',cache:'no-store'
  });
 }
 const issue=async(route,method,init,url)=>{
  if(method==='POST'&&route==='auth/login'){
   // Only staff is supported in this LAB milestone; no portal impersonation.
   const r=await upstream('auth/login',method,init);
   if(!r.ok)return r;
   const v=await r.json();
   csrf=v.csrf||null;
   const user=asStaff(v.account);
   if(!user){
    if(csrf)await upstream('auth/logout','POST',{body:'{}',headers:{'Content-Type':'application/json'}}).catch(()=>{});
    csrf=null;
    return problem('staff_role_required',403);
   }
   staffId=user.id;
   // Marker cannot authenticate to any endpoint, and carries no real secret.
   const remember=(()=>{try{return JSON.parse(init.body||'{}').remember===true}catch{return false}})();
   return make(200,{user,token:dummyToken,expires_in:remember?2592000:28800});
  }
  if(method==='GET'&&route==='auth/me'){
   const r=await upstream('me');
   if(!r.ok)return r;
   const v=await r.json();
   const user=asStaff(v.account);
   if(!user)return problem('staff_role_required',403);
   csrf=v.csrf||null;staffId=user.id;
   return make(200,{user});
  }
  if(method==='POST'&&route==='auth/logout'){
   if(!csrf){
    const check=await upstream('me');
    if(!check.ok)return check;
    csrf=(await check.json()).csrf||null;
   }
   if(!csrf)return problem('csrf_required',403);
   const r=await upstream('auth/logout','POST',{body:'{}',headers:{'Content-Type':'application/json'}});
   if(r.ok){csrf=null;staffId=null}
   return r;
  }
  if(method==='GET'&&route==='classrooms'){
   const r=await upstream('classrooms');
   if(!r.ok||!staffId)return r;
   const d=await r.json();
   const advisors=await upstream('legacy-preview/advisor-rooms');
   if(!advisors.ok)return advisors;
   const rooms=new Set(((await advisors.json()).items||[]).map(x=>String(x.id)));
   return make(200,{...d,items:(d.items||[]).map(x=>({
    ...x,advisor_user_id:rooms.has(String(x.id))?staffId:null,advisor2_user_id:null
   }))});
  }
  if(method==='GET'&&route==='dashboard/advisor-rooms'){
   return upstream('legacy-preview/advisor-rooms'+url.search);
  }
  if(method==='GET'&&route==='students'){
   if(url.searchParams.has('date')&&url.searchParams.get('date')!==todayBkk())
    return problem('historical_roster_not_supported_in_lab',409);
   const classroomId=url.searchParams.get('classroom_id')||'';
   if(!/^[1-9]\\d{0,9}$/.test(classroomId))return problem('invalid_classroom_id',400);
   const r=await upstream('students?classroom_id='+encodeURIComponent(classroomId));
   if(!r.ok)return r;
   const d=await r.json();
   return make(200,{items:d.items||[]});
  }
  if(method==='GET'&&route==='attendance'){
   if(url.searchParams.get('kind')!=='daily')return problem('period_attendance_not_yet_mapped');
   const date=url.searchParams.get('date')||'';
   if(date!==todayBkk())return problem('historical_roster_not_supported_in_lab',409);
   const classroomId=url.searchParams.get('classroom_id')||'';
   if(!/^[1-9]\\d{0,9}$/.test(classroomId))return problem('invalid_classroom_id',400);
   const r=await upstream('attendance/daily?classroom_id='+encodeURIComponent(classroomId)+'&date='+encodeURIComponent(date));
   if(!r.ok)return r;
   const d=await r.json();
   const statuses=new Set(['present','absent','leave','late']);
   return make(200,{items:(d.items||[]).filter(x=>statuses.has(x.status)).map(x=>({
    student_id:x.student_id,status:x.status
   }))});
  }
  if(method==='GET'&&route==='dashboard'){
   // Never claim a historical dashboard is "today". Only the supported date is allowed.
   const r=await upstream('dashboard');
   if(!r.ok)return r;
   const d=await r.json();
   if(url.searchParams.has('date')&&url.searchParams.get('date')!==d.day)
    return problem('historical_dashboard_not_supported_in_lab',409);
   const rr=await upstream('classrooms');
   if(!rr.ok)return rr;
   const rooms=(await rr.json()).items||[];
   const tally=Object.values(d.attendance||{}).reduce((a,b)=>a+Number(b||0),0);
   // Unsupported metrics are never treated as real data. Avoid data writes.
   return make(200,{rooms:rooms.length,students:Number(d.students||0),daily:tally,
    period:0,absent_period:0,alerts:0,late:0,daily_statuses:d.attendance||{},
    graph_unavailable:true,lab_partial_metrics:true,
    unsupported_metrics:['period','absent_period','alerts','late','daily_trend']});
  }
  // Hard deny all other routes, especially any write/action. No DB mutation.
  return problem('legacy_api_not_yet_mapped');
 };
 window.fetch=function(input,init={}){
  const target=typeof input==='string'||input instanceof URL?input:input?.url;
  if(!target)return originalFetch(input,init);
  const url=new URL(target,location.href);
  if(url.origin!==location.origin||!url.pathname.startsWith(oldApi))
   return originalFetch(input,init);
  const route=url.pathname.slice(oldApi.length);
  const method=String(init.method||(input?.method)||'GET').toUpperCase();
  return issue(route,method,init,url);
 };
})();
