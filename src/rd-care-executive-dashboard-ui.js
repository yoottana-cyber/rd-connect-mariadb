'use strict';
// Live staff-only Executive Dashboard V1, no write controls on statistics.
// Server enforces every read; client menu visibility is informational only.
export function createExecutiveDashboard({api,mount,safeRun,getTab,getUser,dateToday}){
 let day=dateToday(),grade=0,seq=0;
 const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const count=value=>value==null?'—':Number(value).toLocaleString('th-TH');
 const percent=value=>value==null?'—':Number(value).toFixed(1)+'%';
 const today=()=>dateToday();
 const active=()=>getTab()==='executive';
 const metric=(label,value,icon,tone,description)=>
  '<article class="rd-exec-metric rd-exec-'+tone+'">'+
   '<span class="rd-exec-metric-icon" aria-hidden="true">'+icon+'</span>'+
   '<div><p>'+esc(label)+'</p><strong>'+count(value)+'</strong>'+
   '<small>'+esc(description)+'</small></div></article>';
 const gradeOptions=()=>['ทุกระดับชั้น',...Array.from({length:6},(_,i)=>'มัธยมศึกษาปีที่ '+(i+1))]
  .map((label,i)=>'<option value="'+i+'" '+(grade===i?'selected':'')+'>'+esc(label)+'</option>').join('');
 const filters=()=>'<div class="rd-exec-filters" aria-label="ตัวกรองรายงานผู้บริหาร">'+
  '<label>วันที่รายงาน<input id="rdExecDate" type="date" max="'+today()+'" value="'+esc(day)+'"></label>'+
  '<label>ระดับชั้น<select id="rdExecGrade">'+gradeOptions()+'</select></label>'+
  '<button id="rdExecRefresh" type="button" class="button secondary">รีเฟรชข้อมูล</button></div>';
 const intro=()=>'<header class="rd-exec-hero">'+
  '<div><span class="rd-exec-eyebrow">RD CARE · EXECUTIVE CENTER</span>'+
  '<h2>ศูนย์ข้อมูลผู้บริหาร</h2>'+
  '<p>ติดตามการมาเรียนและความครบถ้วนของการเช็กชื่อจากข้อมูลจริง</p></div>'+
  '<span class="rd-exec-hero-symbol" aria-hidden="true">▥</span></header>';
 const frame=body=>'<section class="rd-executive-dashboard">'+intro()+filters()+body+'</section>';
 const footnote='<p class="rd-exec-note">ข้อมูลใช้ประวัติห้องเรียน ณ วันที่เลือก · '+
  '“ยังไม่บันทึก” ไม่ใช่ “ขาดเรียน” · กราฟย้อนหลังแสดงเฉพาะรายการที่บันทึกแล้ว ไม่ใช่อัตราการมาเรียนทั้งหมด</p>';
 const bindFilters=()=>{
  document.querySelector('#rdExecDate')?.addEventListener('change',event=>{
   if(!/^\d{4}-\d{2}-\d{2}$/.test(event.target.value))return;
   day=event.target.value;safeRun(load);
  });
  document.querySelector('#rdExecGrade')?.addEventListener('change',event=>{
   grade=Number(event.target.value);safeRun(load);
  });
  document.querySelector('#rdExecRefresh')?.addEventListener('click',()=>safeRun(load));
 };
 const trend=data=>{
  const max=Math.max(1,...data.map(x=>Number(x.recorded)||0));
  const bars=data.map(x=>{
   const countAll=Number(x.recorded)||0;
   const height=Math.max(countAll?7:2,Math.round(countAll/max*100));
   return '<div class="rd-exec-bar-col" role="listitem" aria-label="'+
    esc(x.date+' บันทึกแล้ว '+countAll+' คน')+'">'+
    '<span class="rd-exec-bar-value">'+count(countAll)+'</span>'+
    '<div class="rd-exec-bar-track"><div class="rd-exec-bar" style="height:'+height+'%"></div></div>'+
    '<small>'+esc(x.date.slice(5))+'</small></div>';
  }).join('');
  return '<section class="rd-exec-panel"><div class="rd-exec-panel-head">'+
   '<h3>แนวโน้มการบันทึกเช็กชื่อ</h3><small>7 วันถึงวันที่เลือก · จำนวนรายการที่มีสถานะ</small></div>'+
   '<div class="rd-exec-bars" role="list">'+bars+'</div></section>';
 };
 const rooms=data=>{
  if(!data.incomplete_rooms?.length)return '<p class="rd-exec-empty">ไม่มีห้องที่เช็กชื่อค้างในตัวกรองนี้</p>';
  return '<div class="rd-exec-table-wrap"><table class="rd-exec-table"><thead><tr>'+
   '<th scope="col">ห้องเรียน</th><th scope="col">นักเรียน</th><th scope="col">บันทึกแล้ว</th>'+
   '<th scope="col">ยังไม่บันทึก</th><th scope="col">ความครบถ้วน</th></tr></thead><tbody>'+
   data.incomplete_rooms.map(r=>'<tr><th scope="row">'+esc(r.label)+'</th>'+
   '<td>'+count(r.enrolled)+'</td><td>'+count(r.checked)+'</td>'+
   '<td><strong class="rd-exec-pending">'+count(r.unchecked)+'</strong></td>'+
   '<td>'+percent(r.coverage_percent)+'</td></tr>').join('')+
   '</tbody></table></div>';
 };
 const grades=data=>{
  if(!data.grades?.length)return '<p class="rd-exec-empty">ไม่พบข้อมูลในระดับชั้นนี้</p>';
  return '<div class="rd-exec-grades">'+data.grades.map(r=>
   '<div class="rd-exec-grade"><span>ม.'+count(r.grade)+'</span>'+
   '<strong>'+percent(r.coverage_percent)+'</strong>'+
   '<div class="rd-exec-grade-track" aria-hidden="true"><i style="width:'+
    Math.max(0,Math.min(100,Number(r.coverage_percent)||0))+'%"></i></div>'+
   '<small>'+count(r.checked)+' / '+count(r.enrolled)+' คน</small></div>').join('')+'</div>';
 };
 const manage=async()=>{
  if(getUser()?.role!=='admin'||!active())return;
  const root=document.querySelector('#rdExecGrantPanel');
  if(!root)return;
  root.textContent='กำลังโหลดผู้ได้รับสิทธิ์...';
  try{
   const list=await api('/api/executive/viewers');
   if(!active()||!root.isConnected)return;
   const items=list.items||[];
   const candidates=items.filter(x=>x.suggested),others=items.filter(x=>!x.suggested);
   const opt=a=>'<option value="'+Number(a.id)+'" data-allowed="'+(a.allowed?'1':'0')+'">'+
    esc(a.display_name)+' · '+esc(a.position_label||
    (a.source_role==='5'?'ผู้บริหาร (ยังไม่กำหนดตำแหน่ง)':
    (a.role==='affairs'?'ฝ่ายกิจการนักเรียน':'ครู')))+(a.allowed?' · ได้รับสิทธิ์แล้ว':'')+
    '</option>';
   root.innerHTML='<label for="rdExecAccount">เลือกบัญชีผู้บริหารจากทะเบียนบุคลากร</label>'+
    '<div class="rd-exec-grant-row"><select id="rdExecAccount" aria-label="เลือกบัญชี">'+
    '<option value="">เลือกบัญชี</option>'+
    (candidates.length?'<optgroup label="ผอ. / รอง ผอ. / ผู้บริหารตามทะเบียน">'+
     candidates.map(opt).join('')+'</optgroup>':'')+
    (others.length?'<optgroup label="ครูและฝ่ายกิจการ (ให้สิทธิ์เพิ่มเติมได้)">'+
     others.map(opt).join('')+'</optgroup>':'')+
    '</select><button type="button" id="rdExecGrant" class="button" disabled>เปิดสิทธิ์ดูรายงาน</button></div>'+
    '<p class="rd-exec-note">พบผู้บริหารตามตำแหน่ง '+candidates.length+' บัญชี · '+
    'ได้รับสิทธิ์ดูสรุปแล้ว '+items.filter(x=>x.allowed).length+' บัญชี · '+
    'ตำแหน่ง/หน้าที่หลักจากทะเบียนบุคลากรใช้ช่วยค้นหาบัญชีเท่านั้น '+
    'ผู้ดูแลระบบต้องเปิดสิทธิ์ให้โดยชัดเจน เพราะเจ้าของบัญชีแก้ไขข้อมูลตำแหน่งของตนเองได้</p>';
   const select=root.querySelector('#rdExecAccount'),button=root.querySelector('#rdExecGrant');
   const update=()=>{
    const chosen=select.selectedOptions[0],granted=chosen?.dataset.allowed==='1';
    button.disabled=!select.value;
    button.textContent=granted?'ยกเลิกสิทธิ์':'เปิดสิทธิ์ดูรายงาน';
    button.dataset.enabled=granted?'0':'1';
   };
   select.addEventListener('change',update);
   button.addEventListener('click',()=>safeRun(async()=>{
    const id=Number(select.value),enabled=button.dataset.enabled==='1';
    if(!Number.isSafeInteger(id)||id<=0)return;
    button.disabled=true;
    try{
     await api('/api/executive/grant',{method:'POST',body:{account_id:id,enabled}});
     if(active())await manage();
    }catch(error){
     if(active())root.querySelector('.rd-exec-note').textContent=
      'บันทึกสิทธิ์ไม่สำเร็จ: '+String(error.message||error);
     button.disabled=false;
    }
   }));
  }catch(error){
   if(root.isConnected)root.textContent='โหลดสิทธิ์ไม่สำเร็จ: '+String(error.message||error);
  }
 };
 async function load(){
  if(!active())return;
  const request=++seq;
  mount(frame('<div class="rd-exec-loading" role="status">กำลังโหลดข้อมูลสรุปจากโรงเรียน...</div>'));
  bindFilters();
  try{
   const result=await api('/api/executive/overview?date='+encodeURIComponent(day)+
    '&grade='+encodeURIComponent(grade),{timeoutMs:18000});
   if(!active()||request!==seq)return;
   if(result.read_only!==true||!result.summary)throw Error('รายงานไม่ครบถ้วน');
   const s=result.summary;
   const metrics='<div class="rd-exec-metrics">'+
    metric('นักเรียนตามทะเบียน',s.enrolled,'🎓','green','สังกัด ณ วันที่เลือก')+
    metric('บันทึกเช็กชื่อแล้ว',s.checked,'📝','blue',percent(s.coverage_percent)+' ของทะเบียน')+
    metric('ยังไม่บันทึก',s.unchecked,'⏳','amber','ยังไม่นับเป็นขาดเรียน')+
    metric('มาสาย',s.late,'🕒','violet','เฉพาะรายชื่อที่บันทึกแล้ว')+
    metric('ขาดเรียน',s.absent,'📌','coral','สถานะขาดที่บันทึกจริง')+
    metric('ห้องที่บันทึกไม่ครบ',result.room_incomplete_total,'🏫','pink','ติดตามความครบถ้วน')+
    '</div>';
   const main='<div class="rd-exec-two-col">'+
    '<section class="rd-exec-panel"><div class="rd-exec-panel-head"><h3>ความครบถ้วนตามระดับชั้น</h3><small>นักเรียนที่บันทึกแล้ว / ตามทะเบียน</small></div>'+
     grades(result)+'</section>'+trend(result.trend||[])+'</div>'+
    '<section class="rd-exec-panel"><div class="rd-exec-panel-head"><h3>ห้องเรียนที่ต้องติดตาม</h3>'+
    '<small>แสดงสูงสุด 10 ห้อง เรียงตามรายการที่ยังไม่บันทึก</small></div>'+rooms(result)+'</section>'+
    (getUser()?.role==='admin'?'<section class="rd-exec-panel"><div class="rd-exec-panel-head"><h3>กำหนดสิทธิ์ดูรายงานผู้บริหาร</h3><small>สำหรับ Admin เท่านั้น</small></div>'+
     '<div id="rdExecGrantPanel" class="rd-exec-grants"></div></section>':'')+
    '<p class="rd-exec-updated">ข้อมูล ณ '+esc(result.school_date)+
    ' · สร้างรายงาน '+esc(String(result.generated_at||'').slice(0,19).replace('T',' '))+' UTC</p>'+
    footnote;
   mount(frame(metrics+main));
   bindFilters();
   if(getUser()?.role==='admin')void manage();
  }catch(error){
   if(!active()||request!==seq)return;
   mount(frame('<div class="rd-exec-error" role="alert"><strong>โหลดข้อมูลผู้บริหารไม่สำเร็จ</strong><p>'+
    esc(error?.message||String(error))+'</p><button id="rdExecRetry" type="button" class="button">ลองอีกครั้ง</button></div>'));
   bindFilters();
   document.querySelector('#rdExecRetry')?.addEventListener('click',()=>safeRun(load));
  }
 }
 return {load};
}
