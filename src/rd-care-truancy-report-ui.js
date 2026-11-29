'use strict';
// LIVE staff-only truancy reporting. The API determines every authorized room.
export function createTruancyReport({api,mount,safeRun,getTab,getUser,dateToday}){
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const count=n=>Number(n||0).toLocaleString('th-TH');
 const day=()=>dateToday();
 const minusDays=(date,n)=>{
  const d=new Date(Date.parse(date+'T00:00:00Z')-n*86400000);
  return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):date;
 };
 let from=minusDays(day(),29),to=day(),roomId='',page=1,last=null,serial=0,cachedOwner=null;
 const active=()=>getTab()==='truancyReport';
 const frame=body=>'<section class="rd-truancy-report" aria-label="รายงานนักเรียนหนีเรียน">'+
  '<header class="rd-truancy-report-head"><div>'+
  '<span class="rd-truancy-report-eyebrow">RD CARE · STUDENT CARE REPORT</span>'+
  '<h2>รายงานนักเรียนหนีเรียน</h2>'+
  '<p>เฉพาะเหตุการณ์ที่ครูบันทึกเป็นหนีเรียนและยังไม่ยกเลิก • รายงานอ่านอย่างเดียว</p></div>'+
  '<button type="button" class="button secondary" id="rdTruancyPrint" '+(!last?'disabled':'')+'>พิมพ์รายงาน</button>'+
  '</header>'+body+'</section>';
 const forms=rooms=>
  '<form class="rd-truancy-report-filters" id="rdTruancyFilters" aria-label="ค้นหารายงานหนีเรียน">'+
  '<label>ตั้งแต่วันที่<input type="date" name="from" max="'+esc(day())+'" value="'+esc(from)+'" required></label>'+
  '<label>ถึงวันที่<input type="date" name="to" max="'+esc(day())+'" value="'+esc(to)+'" required></label>'+
  '<label>ห้องเรียน<select name="classroom_id">'+
   '<option value="">'+(last?.scope==='school'?'ทุกห้อง':'ทุกห้องที่ได้รับมอบหมาย')+'</option>'+
   (rooms||[]).map(r=>'<option value="'+Number(r.id)+'" '+(String(r.id)===String(roomId)?'selected':'')+'>'+
    esc(r.label)+'</option>').join('')+'</select></label>'+
  '<button class="button" type="submit">แสดงรายงาน</button></form>';
 const summary=s=>
  '<section class="rd-truancy-report-summary" aria-label="สรุปข้อมูล">'+
  [['เหตุการณ์หนีเรียน',s.events,'📌'],['นักเรียนไม่ซ้ำ',s.students,'🎓'],
   ['ห้องที่มีเหตุการณ์',s.classrooms,'🏫']].map(([name,n,icon])=>
    '<div class="rd-truancy-report-metric"><span aria-hidden="true">'+icon+'</span>'+
    '<div><small>'+esc(name)+'</small><strong>'+count(n)+'</strong></div></div>').join('')+
  '</section>';
 const roomTable=data=>
  '<section class="rd-truancy-report-panel"><h3>สรุปแยกห้องเรียน</h3>'+
  '<div class="rd-truancy-report-scroll"><table><thead><tr>'+
  '<th scope="col">ห้องเรียน</th><th scope="col">เหตุการณ์</th><th scope="col">นักเรียนไม่ซ้ำ</th>'+
  '</tr></thead><tbody>'+
  (data.by_room?.length?data.by_room.map(r=>'<tr><th scope="row">'+esc(r.classroom_label)+
    '</th><td>'+count(r.events)+'</td><td>'+count(r.students)+'</td></tr>').join(''):
    '<tr><td colspan="3">ไม่มีเหตุการณ์ในช่วงวันที่เลือก</td></tr>')+
  '</tbody></table></div></section>';
 const details=data=>{
  const rows=(data.items||[]).map((r,i)=>'<tr><td>'+count((data.page-1)*data.page_size+i+1)+'</td>'+
   '<td>'+esc(r.school_date)+'</td><td>'+esc(r.classroom_label)+'</td>'+
   '<td>'+esc(r.student_no)+'</td><th scope="row">'+esc(r.full_name)+'</th>'+
   '<td>'+count(r.period)+'</td><td>'+esc(r.subject||r.subject_code||'—')+'</td>'+
   '<td>'+esc(r.teacher_name||'ไม่ระบุครูผู้สอน')+'</td></tr>').join('');
  const pages=Math.max(1,Number(data.pages)||1);
  return '<section class="rd-truancy-report-panel"><div class="rd-truancy-report-details-title">'+
   '<h3>รายละเอียดนักเรียนที่ถูกบันทึกว่าหนีเรียน</h3>'+
   '<small>หน้า '+count(data.page)+' / '+count(pages)+' • หน้าละ '+count(data.page_size)+' รายการ</small></div>'+
   '<div class="rd-truancy-report-scroll"><table class="rd-truancy-report-detail-table"><thead><tr>'+
   '<th scope="col">ลำดับ</th><th scope="col">วันที่</th><th scope="col">ห้อง</th>'+
   '<th scope="col">รหัสนักเรียน</th><th scope="col">ชื่อ–สกุล</th>'+
   '<th scope="col">คาบ</th><th scope="col">วิชา</th>'+
   '<th scope="col">ครูผู้สอน</th></tr></thead><tbody>'+
   (rows||'<tr><td colspan="8">ไม่มีรายการในช่วงวันที่เลือก</td></tr>')+
   '</tbody></table></div><div class="rd-truancy-report-pagination">'+
   '<button type="button" class="button secondary" id="rdTruancyPrev" '+(data.page<=1?'disabled':'')+'>ก่อนหน้า</button>'+
   '<span>หน้า '+count(data.page)+' จาก '+count(pages)+'</span>'+
   '<button type="button" class="button secondary" id="rdTruancyNext" '+(data.page>=pages?'disabled':'')+'>ถัดไป</button>'+
   '</div></section>';
 };
 const bind=()=>{
  document.querySelector('#rdTruancyFilters')?.addEventListener('submit',event=>{
   event.preventDefault();
   const form=event.currentTarget;
   const nextFrom=form.elements.namedItem('from')?.value;
   const nextTo=form.elements.namedItem('to')?.value;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(nextFrom)||!/^\d{4}-\d{2}-\d{2}$/.test(nextTo)||
    nextFrom>nextTo||nextTo>day()){
    const box=document.querySelector('#rdTruancyError');
    if(box)box.textContent='กรุณาเลือกช่วงวันที่ให้ถูกต้อง';return;
   }
   from=nextFrom;to=nextTo;roomId=form.elements.namedItem('classroom_id')?.value||'';
   page=1;safeRun(load);
  });
  document.querySelector('#rdTruancyPrev')?.addEventListener('click',()=>{
   if(page>1){page--;safeRun(load)}
  });
  document.querySelector('#rdTruancyNext')?.addEventListener('click',()=>{
   if(last&&page<last.pages){page++;safeRun(load)}
  });
  document.querySelector('#rdTruancyPrint')?.addEventListener('click',()=>window.print());
 };
 async function load(){
  if(!active())return;
  const owner=String(getUser()?.id||'');
  if(owner!==cachedOwner){cachedOwner=owner;last=null;roomId='';page=1;from=minusDays(day(),29);to=day()}
  const request=++serial;
  mount(frame(forms(last?.rooms||[])+
   '<p class="rd-truancy-report-loading" role="status">กำลังโหลดรายงานจากฐานข้อมูลโรงเรียน...</p>'));
  bind();
  try{
   const params=new URLSearchParams({from,to,page:String(page)});
   if(roomId)params.set('classroom_id',String(roomId));
   const data=await api('/api/truancy-report?'+params.toString(),{timeoutMs:18000});
   if(!active()||request!==serial||owner!==String(getUser()?.id||''))return;
   if(data.read_only!==true||!data.summary||!Array.isArray(data.items)||!Array.isArray(data.rooms))
    throw Error('รูปแบบรายงานไม่ถูกต้อง');
   last=data;
   const rangeNote='<p class="rd-truancy-report-note">'+
    'ช่วงวันที่ '+esc(data.from)+' ถึง '+esc(data.to)+' • '+
    (data.scope==='school'?'ทุกห้องตามสิทธิ์ผู้บริหาร/วิชาการ':'เฉพาะห้องที่ได้รับมอบหมาย')+
    ' • ตัวเลขนับจากเหตุการณ์หนีเรียนที่บันทึกจริง ไม่รวมการขาดเรียนทั่วไป</p>';
   mount(frame(forms(data.rooms)+summary(data.summary)+roomTable(data)+details(data)+rangeNote));
   bind();
  }catch(error){
   if(!active()||request!==serial||owner!==String(getUser()?.id||''))return;
   last=null;
   mount(frame(forms([])+'<div class="rd-truancy-report-error" role="alert" id="rdTruancyError">'+
    'ไม่สามารถโหลดรายงาน: '+esc(error?.message||String(error))+'</div>'+
    '<button type="button" class="button secondary" id="rdTruancyRetry">ลองอีกครั้ง</button>'));
   bind();
   document.querySelector('#rdTruancyRetry')?.addEventListener('click',()=>safeRun(load));
  }
 }
 return {load};
}
