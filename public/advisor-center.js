'use strict';
// Advisor period-absence review, read-only. No PII stored in browser persistence.
(() => {
 const data={date:null,room:'',page:1,pageSize:50};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
 const thaiDate=s=>{try{return new Date(s+'T00:00:00Z').toLocaleDateString('th-TH',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})}catch{return esc(s)}};
 async function render(ctx){
  if(!['admin','affairs','teacher'].includes(ctx.state.me?.role))throw Error('forbidden');
  if(!data.date)data.date=ctx.state.date;
  const rooms=ctx.state.me.role==='teacher'?(await ctx.API('/api/attendance/daily-rooms')).items:(ctx.state.rooms||[]);
   if(data.room&&!rooms.some(x=>String(x.id)===String(data.room)))data.room='';
   const params=new URLSearchParams({date:data.date,page:String(data.page),page_size:String(data.pageSize)});
  if(data.room)params.set('classroom_id',data.room);
  const result=await ctx.API('/api/advisor/period-cases?'+params.toString());
    const options='<option value="">'+(ctx.state.me.role==='teacher'?'ห้องที่ปรึกษาทั้งหมด':'ทุกห้องเรียน')+'</option>'+rooms.map(x=>`<option value="${esc(x.id)}" ${String(data.room)===String(x.id)?'selected':''}>${esc(x.label)}</option>`).join('');
  const body=result.items.length?result.items.map((x,i)=>`<tr><td>${(result.page-1)*result.page_size+i+1}</td><td>${esc(x.classroom_label)}</td><td>${esc(x.student_no)}</td><td>${esc(x.full_name)}</td><td>${esc(x.subject)}</td><td>${esc(x.period_start)}${Number(x.period_end)>Number(x.period_start)?'–'+esc(x.period_end):''}</td><td>${esc(x.subject_teacher)}</td><td>${x.daily_status==='present'?'มา':x.daily_status==='late'?'สาย':x.daily_status==='leave'?'ลา':'ยังไม่เช็ค'}</td></tr>`).join(''):'<tr><td colspan="8">ไม่พบรายการตามเงื่อนไข</td></tr>';
  const pages=Math.max(1,Math.ceil(result.total/result.page_size));
  const tools=`<form data-form="advisor:filter" class="toolbar"><label class="field">วันที่<input type="date" name="date" required value="${esc(data.date)}"></label><label class="field">ห้องเรียน<select name="classroom_id">${options}</select></label><button type="submit" class="btn">แสดงรายการ</button></form>`;
  const summary=`<div class="cards"><div class="metric"><span>รายคาบที่ต้องตรวจสอบ</span><strong>${Number(result.total)}</strong></div><div class="metric"><span>วันที่</span><strong>${thaiDate(result.day)}</strong></div></div>`;
  const table=`<div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>ห้อง</th><th>รหัสนักเรียน</th><th>ชื่อ–สกุล</th><th>วิชา</th><th>คาบ</th><th>ครูผู้สอน</th><th>เช็คชื่อรายวัน</th></tr></thead><tbody>${body}</tbody></table></div>`;
  const pager=`<div class="parity-toolbar"><button type="button" class="btn ghost" data-action="advisor:prev" ${data.page===1?'disabled':''}>ก่อนหน้า</button><span>หน้า ${result.page} / ${pages}</span><button type="button" class="btn ghost" data-action="advisor:next" ${data.page>=pages?'disabled':''}>ถัดไป</button></div>`;
  ctx.shell(`<section class="section"><h2>ศูนย์ตรวจสอบรายการไม่เข้าคาบ</h2><p class="hint">แสดงการเช็คชื่อรายคาบเป็น “ขาด” ซึ่งรายวันไม่ได้บันทึกว่า “ขาด” เพื่อให้ครูที่ปรึกษาตรวจข้อเท็จจริงก่อนดำเนินการต่อ ระบบยังไม่มีปุ่มรับทราบหรือการส่งแจ้งเตือนจากหน้านี้</p>${tools}${summary}${table}${pager}<p class="hint">${result.scope==='advisor_rooms'?'บัญชีครูเห็นเฉพาะห้องที่เป็นที่ปรึกษา':'ผู้ดูแล/ฝ่ายกิจการเห็นภาพรวมโรงเรียน'} • เป็นรายงานอ่านอย่างเดียว ไม่เปลี่ยนคะแนนและไม่ส่ง Push</p></section>`);
 }
 async function submit(ctx,form){const d=new FormData(form);data.date=String(d.get('date')||'');data.room=String(d.get('classroom_id')||'');data.page=1;return render(ctx)}
 async function action(ctx,a){if(a==='advisor:prev')data.page=Math.max(1,data.page-1);else if(a==='advisor:next')data.page++;else return;return render(ctx)}
 window.RDAdvisorCenter={render,submit,action};
})();
