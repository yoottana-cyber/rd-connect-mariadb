'use strict';
// Faithful original RD CONNECT weekly period calendar built on authorized MariaDB views.
(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const datePlus=(day,n)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 const thai=day=>new Date(day+'T00:00:00Z').toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 const btn=(label,action,cls='ghost')=>'<button class="button '+cls+'" type="button" data-action="'+action+'">'+label+'</button>';
 function render(ctx,lessons,week){
  const {state,shell}=ctx,start=week.start;
  const valid=lessons.filter(x=>state.me.role==='admin'||String(x.teacher_id)===String(state.me.id));
  const count=week.items.filter(x=>Number(x.recorded)>0).length;
  const statuses=new Map(week.items.map(x=>[String(x.timetable_id)+'|'+x.school_date,x]));
  const stats=(label,value,icon)=>'<div class="period-stat"><span>'+icon+'</span><div><strong>'+value+'</strong><small>'+label+'</small></div></div>';
  const rows=['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'].map((label,i)=>{
   const date=datePlus(start,i);let cells='';
   for(let n=1;n<=10;){
    const t=valid.find(x=>Number(x.day_of_week)===i+1&&Number(x.period_start)===n);
    if(!t){cells+='<td class="period-empty"><span>–</span></td>';n++;continue}
    const end=Number(t.period_end)||n,span=Math.max(1,Math.min(11-n,end-n+1));
    const saved=statuses.get(String(t.id)+'|'+date);
    const kind=Number(saved?.absent)>0?'absent':Number(saved?.recorded)>0?'done':'pending';
    const delta=Math.round((Date.parse((state.todayForPeriod||state.date)+'T00:00:00Z')-Date.parse(date+'T00:00:00Z'))/86400000);
    const allowed=delta>=0&&delta<=14;
    cells+='<td colspan="'+span+'" class="period-occupied">'+
     '<button type="button" class="period-slot '+kind+'" data-period-slot="'+esc(t.id)+':'+date+'" '+
     (!allowed?'disabled title="เปิดเช็คชื่อได้เฉพาะวันนี้และย้อนหลังไม่เกิน 14 วัน"':'')+'>'+
     '<strong>'+esc(t.classroom_label)+'</strong><span>'+esc(t.subject)+'</span>'+
     '<small class="period-slot-meta">'+esc(t.subject_code||'ไม่ระบุรหัส')+' · คาบ '+esc(t.period_start)+
      (span>1?'–'+esc(t.period_end):'')+'</small>'+
     '<em>'+(kind==='absent'?'มีรายการไม่เข้าคาบ':kind==='done'?'เช็กแล้ว':'ยังไม่เช็ก')+'</em></button></td>';
    n+=span;
   }
   return '<tr><th scope="row" class="period-day period-day-'+(i+1)+'">'+label+'<small>'+thai(date)+'</small></th>'+cells+'</tr>';
  });
  shell('<section class="period-center stack rd-original-menu-page">'+
   '<div><h2>✅ เช็กชื่อรายคาบ</h2><p class="muted">คลิกวิชาจากตารางสอนรายสัปดาห์ของครูผู้สอนเพื่อเช็กชื่อนักเรียน</p></div>'+
   '<div class="period-stats">'+stats('วิชาที่ลงตาราง',valid.length,'📘')+
   stats('ห้องเรียนที่สอน',new Set(valid.map(x=>x.classroom_id)).size,'🏫')+
   stats('รายการที่บันทึกในสัปดาห์',count,'✅')+'</div>'+
   '<section class="card stack period-week-panel"><div class="period-panel-title"><div>'+
   '<h3>ตารางสอนรายสัปดาห์</h3><p class="muted">เลือกคาบที่ต้องการ • คาบคู่จะครอบคลุมหลายช่อง</p></div>'+
   '<div class="period-week-controls">'+btn('‹ สัปดาห์ก่อน','period-week-prev')+
   '<strong>'+thai(start)+' – '+thai(week.end)+'</strong>'+
   btn('สัปดาห์ถัดไป ›','period-week-next')+btn('สัปดาห์นี้','period-week-current','secondary')+
   '<label class="period-jump-label">เลือกวันที่ <input data-period-week-jump type="date" value="'+start+'"></label></div></div>'+
   '<div class="period-legend"><span><i class="period-dot done"></i> เช็กแล้ว</span>'+
   '<span><i class="period-dot pending"></i> ยังไม่เช็ก</span>'+
   '<span><i class="period-dot absent"></i> มีรายการไม่เข้าคาบ</span></div>'+
   '<div class="period-grid-scroll" role="region" tabindex="0" aria-label="ตารางสอนรายสัปดาห์">'+
   '<table class="period-week-grid"><thead><tr><th scope="col">วัน / วันที่</th>'+
   Array.from({length:10},(_,i)=>'<th scope="col" class="period-column-head"><span class="period-column-number">คาบที่ '+(i+1)+'</span></th>').join('')+
   '</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'+
   (valid.length?'':'<div class="period-empty-state">ยังไม่มีตารางสอน '+btn('+ เพิ่มตารางสอน','nav-timetable','secondary')+'</div>')+
   '<p class="muted period-hint">เปิดเช็กชื่อได้เฉพาะวันนี้และย้อนหลัง 14 วันตามนโยบายระบบ • สถานะที่แสดงมาจาก MariaDB จริง</p>'+
   '</section></section>');
 }
 window.RDOriginalWeek={render};
})();
