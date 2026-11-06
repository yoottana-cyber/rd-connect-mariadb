// Approved school score criteria editor. Loaded only in the MariaDB LAB UI.
export function createLabScorePolicy({api,mount,safeRun,toast,getTab}){
 let latest=null;
 const active=()=>getTab()==="scorePolicyLab";
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const valid=n=>Number.isSafeInteger(Number(n))&&Number(n)>0;
 function rows(items,kind){
  const writable=kind==="merit"?latest?.merit_write_enabled:latest?.adjustment_write_enabled;
  if(!items?.length)return "<p class='empty'>ยังไม่มีเกณฑ์ที่กำหนดไว้</p>";
  return "<div class='table-wrap'><table class='table'><thead><tr><th>รหัส</th><th>ชื่อเกณฑ์</th><th>คะแนน</th><th>สถานะ</th><th>ดำเนินการ</th></tr></thead><tbody>"+
   items.map(x=>"<tr><td>"+esc(x.code)+"</td><td>"+esc(x.title)+"</td><td>"+Number(x.points)+
   "</td><td>"+(Number(x.active)===1?"เปิดใช้งาน":"ระงับแล้ว")+"</td><td><button class='button ghost' type='button' data-policy-kind='"+kind+
   "' data-policy-id='"+Number(x.id)+"' data-policy-active='"+(Number(x.active)===1?"0":"1")+"'"+(writable?"":" disabled")+">"+
   (Number(x.active)===1?"ระงับเกณฑ์":"เปิดใช้งานอีกครั้ง")+"</button></td></tr>").join("")+"</tbody></table></div>";
 }
 function section(kind,title,available){
  const form="<form class='stack' data-policy-create='"+kind+"'>"+
   "<div class='field'><label>รหัสเกณฑ์</label><input name='code' type='text' required maxlength='40' placeholder='เช่น GOOD01'></div>"+
   "<div class='field'><label>ชื่อเกณฑ์ที่โรงเรียนอนุมัติ</label><input name='title' type='text' required maxlength='180'></div>"+
   "<div class='field'><label>คะแนนต่อครั้ง</label><input name='points' type='number' min='1' max='100000' step='1' required></div>"+
   "<button class='button' type='submit'>+ เพิ่มเกณฑ์"+title+"</button></form>";
  const writable=kind==="merit"?latest?.merit_write_enabled:latest?.adjustment_write_enabled;
  return "<section class='card stack'><h3>"+title+"</h3>"+
   (!available?"<p class='warn'>ยังไม่ติดตั้งตารางเสริม กรุณาสำรองข้อมูลแล้วติดตั้ง SQL ตามคู่มือ</p>":
    !writable?"<p class='warn'>ระบบอยู่ในโหมดอ่านอย่างเดียว กรุณาให้ผู้ดูแลเปิดสวิตช์การบันทึกใน LAB เมื่อพร้อมทดสอบ</p>":form)+
   rows(latest[kind],kind)+"</section>";
 }
 function render(){
  if(!latest||!active())return;
  const conduct=latest.conduct||[];
  const old=conduct.length?"<div class='table-wrap'><table class='table'><thead><tr><th>รหัส</th><th>เกณฑ์</th><th>ระดับ</th><th>หัก</th><th>เตือนฟรี</th></tr></thead><tbody>"+
   conduct.map(x=>"<tr><td>"+esc(x.code)+"</td><td>"+esc(x.title)+"</td><td>"+esc(x.category)+
   "</td><td>"+Number(x.points)+"</td><td>"+Number(x.warnings_free)+"</td></tr>").join("")+"</tbody></table></div>":
   "<p class='empty'>ยังไม่มีเกณฑ์คะแนนพฤติกรรม</p>";
  mount("<div class='stack score-policy-lab'><section class='card stack'>"+
   "<h2>⚙️ จัดการเกณฑ์คะแนน (MariaDB LAB)</h2>"+
   "<p class='muted'>เฉพาะผู้ดูแลระบบและฝ่ายกิจการ • ต้องใช้เกณฑ์ที่โรงเรียนอนุมัติแล้วเท่านั้น</p>"+
   "<p class='warn'>LAB ไม่ส่ง Push และไม่ลบ/แก้คะแนนย้อนหลังเมื่อระงับเกณฑ์</p>"+
   "<button type='button' class='button secondary' id='scorePolicyRefresh'>↻ อัปเดตเกณฑ์</button></section>"+
   section("merit","คะแนนความดี",latest.merit_available)+
   section("adjustment","ปรับพฤติกรรม",latest.adjustment_available)+
   "<section class='card stack'><h3>เกณฑ์คะแนนพฤติกรรม (อ่านอย่างเดียว)</h3>"+old+"</section></div>");
  document.querySelector("#scorePolicyRefresh")?.addEventListener("click",()=>safeRun(load));
  document.querySelectorAll("[data-policy-create]").forEach(form=>form.addEventListener("submit",event=>safeRun(async()=>{
   event.preventDefault();
   const kind=form.dataset.policyCreate,values=new FormData(form);
   const code=String(values.get("code")||"").trim(),title=String(values.get("title")||"").trim();
   const points=Number(values.get("points"));
   if(!code||!title||!valid(points)||points>100000){toast("กรุณาตรวจสอบข้อมูลเกณฑ์",true);return}
   if(!window.confirm("ยืนยันเพิ่มเกณฑ์ "+title+" ("+points+" คะแนน) ใน LAB?"))return;
   const button=form.querySelector("button[type=submit]");
   if(button)button.disabled=true;
   try{
    await api("/api/affairs/behavior/policy/"+kind,{method:"POST",body:{code,title,points}});
    toast("เพิ่มเกณฑ์สำเร็จ");if(active())await load();
   }finally{if(button?.isConnected)button.disabled=false}
  })));
  document.querySelectorAll("[data-policy-kind][data-policy-id]").forEach(button=>button.addEventListener("click",()=>safeRun(async()=>{
   const kind=button.dataset.policyKind,id=Number(button.dataset.policyId),enable=button.dataset.policyActive==="1";
   if(!valid(id))return;
   if(!window.confirm((enable?"เปิดใช้งาน":"ระงับ")+"เกณฑ์นี้ใน LAB หรือไม่?"))return;
   button.disabled=true;
   try{
    await api("/api/affairs/behavior/policy/"+kind+"/"+id+"/state",{method:"POST",body:{active:enable}});
    toast(enable?"เปิดใช้งานเกณฑ์แล้ว":"ระงับเกณฑ์แล้ว");if(active())await load();
   }finally{if(button.isConnected)button.disabled=false}
  })));
 }
 async function load(){
  const value=await api("/api/affairs/behavior/policy");
  if(!active())return;
  latest=value;render();
 }
 return {load};
}
