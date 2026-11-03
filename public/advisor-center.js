'use strict';
// Advisor period-absence review, read-only. No PII stored in browser persistence.
(() => {
 const data={date:null,room:'',page:1,pageSize:50};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
 const thaiDate=s=>{try{return new Date(s+'T00:00:00Z').toLocaleDateString('th-TH',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})}catch{return esc(s)}};
 async function render(ctx){
  if(!['admin','affairs','teacher'].includes(ctx.state.me?.role))throw Error('forbidden');
  if(!data.date)data.date=ctx.state.date;
  const params=new URLSearchParams({date:data.date,page:String(data.page),page_size:String(data.pageSize)});
  if(data.room)params.set('classroom_id',data.room);
  const result=await ctx.API('/api/advisor/period-cases?'+params.toString());
  const rooms=ctx.state.rooms||[];
  const options='<option value="">'+(ctx.state.me.role==='teacher'?'ห้องที่ปรึกษาทั้งหมด':'ทุกห้องเรียน')+'</option>'+rooms.map(x=>`<option value="${esc(x.id)}" ${String(data.room)===String(x.id)?'selected':''}>${esc(x.label)}</option>`).join('');
  const body=result.items.length?result.items.map((x,i)=>`<tr><td>${(result.page-1)*result.page_size+i+1}</td><td>${esc(x.classroom_label)}</td><td>${esc(x.student_no)}</td><td>${esc(x.full_name)}</td><td>${esc(x.subject)}</td><td>${esc(x.period_start)}${Number(x.period_end)>Number(x.period_start)?'–'+esc(x.period_end):''}</td><td>${esc(x.subject_teacher)}</td><td>${x.daily_status==='present'?'มา':x.daily_status==='late'?'สาย':x.daily_status==='leave'?'ลา':'ยังไม่เช็ค'}</td></tr>`).join(''):'<tr><td colspan="8">ไม่พบรายการตามเงื่อนไข</td></tr>';
  const pages=Math.max(1,Math.ceil(result.total/result.page_size));
  const tools=`<form data-form="advisor:filter" class="toolbar"><label class="field">วันที่<input type="date" name="date" required value="${esc(data.date)}"></label><label class="field">ห้องเรียน<select name="classroom_id">${options}</select></label><button type="submit" class="btn">แสดงรายการ</button></form>`;
  const summary=`<div class="cards"><div class="metric"><span>รายคาบที่ต้องตรวจสอบ</span><strong>${Number(result.total)}</strong></div><div class="metric"><span>วันที่</span><strong>${thaiDate(result.day)}</strong></div></div>`;
  const table=`<div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>ห้อง</th><th>รหัสนักเรียน</th><th>ชื่อ–สกุล</th><th>วิชา</th><th>คาบ</th><th>ครูผู้สอน</th><th>เช็คชื่อรายวัน</th></tr></thead><tbody>${body}</tbody></table></div>`;
  const pager=`<div class="parity-toolbar"><button type="button" class="btn ghost" data-action="advisor:prev" ${data.page===1?'disabled':''}>ก่อนหน้า</button><span>หน้า ${result.page} / ${pages}</span><button type="button" class="btn ghost" data-action="advisor:next" ${data.page>=pages?'disabled':''}>ถัดไป</button></div>`;
  const isAlerts=ctx.state.page==='alerts';
  if(isAlerts){
   const alerts=result.items.map(x=>'<article class="alert-item"><div class="row between">'+
    '<div><strong>'+esc(x.full_name)+'</strong><p class="muted">'+esc(x.classroom_label)+
     ' • '+thaiDate(result.day)+' • คาบ '+esc(x.period_start)+(Number(x.period_end)>Number(x.period_start)?'–'+esc(x.period_end):'')+
     ' • '+esc(x.subject)+'</p></div><span class="tag">ควรตรวจสอบ</span></div>'+
    '<div class="row"><span class="muted">สถานะรายวัน: '+(x.daily_status==='present'?'มา':x.daily_status==='late'?'สาย':
     x.daily_status==='leave'?'ลา':'ยังไม่บันทึก')+' • ผู้สอน: '+esc(x.subject_teacher)+'</span></div></article>').join('');
   ctx.shell('<div class="stack rd-original-alerts"><div><h2>🔎 ศูนย์ตรวจสอบการขาดเรียน</h2>'+
    '<p class="muted">ครูที่ปรึกษาต้องตรวจสอบข้อเท็จจริงก่อนสรุปว่านักเรียนหนีเรียน</p></div>'+
    '<div class="card stack">'+tools+
     '<p class="warn">รายการขาดรายคาบที่รายวันไม่ได้บันทึกว่าขาด เป็นสัญญาณให้ติดตาม ไม่ใช่ข้อสรุปความผิดของนักเรียน</p>'+
     (alerts||'<div class="empty">ไม่มีรายการไม่เข้าคาบที่ต้องติดตามตามวันที่เลือก</div>')+
     pager+'<p class="muted">รายงานนี้แสดงตามสิทธิ์ครูที่ปรึกษาหรือผู้ดูแล ไม่มีการเปลี่ยนคะแนนหรือส่ง Push</p></div></div>');
   return;
  }
  ctx.shell('<section class="stack rd-original-advisor-center">'+
   '<div><h2>🧑‍🏫 ศูนย์ครูที่ปรึกษา</h2>'+
   '<p class="muted">ติดตามการมาเรียนรายคาบและตรวจสอบรายการไม่เข้าคาบของนักเรียนในความดูแล</p></div>'+
   '<div class="card stack">'+tools+summary+table+pager+
   '<p class="muted">'+(result.scope==='advisor_rooms'?'แสดงเฉพาะห้องที่ครูเป็นที่ปรึกษา':'แสดงภาพรวมตามสิทธิ์ที่ได้รับ')+
   ' • เป็นรายงานอ่านอย่างเดียว ไม่เปลี่ยนคะแนนและไม่ส่ง Push</p></div></section>');
 }
 async function submit(ctx,form){const d=new FormData(form);data.date=String(d.get('date')||'');data.room=String(d.get('classroom_id')||'');data.page=1;return render(ctx)}
 async function action(ctx,a){if(a==='advisor:prev')data.page=Math.max(1,data.page-1);else if(a==='advisor:next')data.page++;else return;return render(ctx)}
 window.RDAdvisorCenter={render,submit,action};
})();
