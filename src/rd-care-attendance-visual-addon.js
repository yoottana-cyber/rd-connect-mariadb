/* RD Care visual attendance reports: staff read-only, no save operations. */
(function(){
 'use strict';
 const root=new URL('./',document.currentScript.src).href;
 const $=(sel,host=document)=>host.querySelector(sel);
 const n=(tag,cls,text)=>{
  const item=document.createElement(tag);
  if(cls)item.className=cls;
  if(text!==undefined)item.textContent=String(text);
  return item;
 };
 const fmt=v=>Number(v||0).toLocaleString('th-TH');
 const isoToday=()=>{
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{
   timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(new Date()).map(x=>[x.type,x.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
 };
 const dateLong=d=>new Intl.DateTimeFormat('th-TH',{timeZone:'UTC',
  year:'numeric',month:'long',day:'numeric',weekday:'long'}).format(new Date(d+'T00:00:00Z'));
 const statusMeta=[
  ['present','มาเรียน','ม','#20a596'],['leave','ลา','ล','#ffd040'],
  ['late','มาสาย','ส','#148bd2'],['absent','ขาดเรียน','ข','#e74d59']
 ];
 const reportState={mode:'daily',daily:null,monthly:null,rooms:[],token:0,host:null,busy:false};
 async function get(name,params={}){
  const url=new URL('api/attendance-report/'+name,root);
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
  const response=await fetch(url.href,{credentials:'same-origin',cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||'ไม่สามารถโหลดรายงานได้ ('+response.status+')');
  return data;
 }
 const add=(parent,...items)=>{parent.append(...items);return parent};
 const text=(tag,value,cls)=>n(tag,cls,value);
 function td(row,value,cls='',tag='td'){
  const cell=text(tag,value,cls);
  row.append(cell);
  return cell;
 }
 function label(textValue,element){
  const wrap=n('label','rd-ar-field');wrap.append(text('span',textValue),element);return wrap;
 }
 const select=()=>n('select','rd-ar-select');
 const option=(value,label)=>{
  const out=n('option','',label);out.value=String(value);return out;
 };
 const button=(name,onclick,cls='')=>{
  const b=n('button','rd-ar-btn '+cls,name);b.type='button';b.addEventListener('click',onclick);return b;
 };
 function summaryCards(cards){
  const grid=n('div','rd-ar-summary');
  for(const {title,value,color,subtitle} of cards){
   const box=n('div','rd-ar-kpi '+color);
   box.append(text('span',title,'rd-ar-kpi-title'),text('strong',fmt(value)));
   if(subtitle)box.append(text('small',subtitle));
   grid.append(box);
  }
  return grid;
 }
 function statusBar(entry){
  const bar=n('div','rd-ar-statusbar');
  for(const [code,label,,color] of statusMeta){
   const value=Number(entry[code]||0);
   if(!value)continue;
   const part=n('span','rd-ar-part');part.style.flexGrow=value;
   part.style.backgroundColor=color;
   part.title=label+' '+fmt(value);
   bar.append(part);
  }
  if(!bar.children.length)bar.append(n('span','rd-ar-bar-empty'));
  return bar;
 }
 const dailyHeaders=['ระดับชั้น','ห้อง','ทั้งหมด','เช็กแล้ว','มาเรียน','ลา','มาสาย','ขาด','ยังไม่บันทึก','มาเรียน %','เช็กแล้ว %','ห้องบันทึกครบ'];
 function cellsForGrade(row,label){
  return [label,row.classroom_count,fmt(row.enrolled),fmt(row.checked),
   fmt(row.present),fmt(row.leave),fmt(row.late),fmt(row.absent),
   fmt(row.unchecked),row.present_percent+'%',row.coverage_percent+'%',(row.completed_rooms||0)+'/'+(row.classroom_count||0)];
 }
 function table(headings,className){
  const wrap=n('div','rd-ar-scroll');
  const tbl=n('table','rd-ar-table '+className);
  const thead=n('thead'),tr=n('tr');
  for(const h of headings)td(tr,h,'','th');
  thead.append(tr);tbl.append(thead,n('tbody'),n('tfoot'));
  wrap.append(tbl);return {wrap,tbl,tbody:$('tbody',tbl),tfoot:$('tfoot',tbl)};
 }
 function renderDaily(data,host){
  host.replaceChildren();
  const d=data.total||{};
  host.append(summaryCards([
   {title:'นักเรียนทั้งหมด',value:d.enrolled,color:'violet',subtitle:'ตามทะเบียนในวันที่เลือก'},
   {title:'มาเรียน',value:d.present,color:'teal',subtitle:d.present_percent+'% ของนักเรียน'},
   {title:'ลาป่วย / ลากิจ',value:d.leave,color:'yellow',subtitle:'รวมการลาทุกประเภท'},
   {title:'มาสาย',value:d.late,color:'blue'},
   {title:'ขาดเรียน',value:d.absent,color:'red'},
   {title:'ยังไม่เช็กชื่อ',value:d.unchecked,color:'slate',subtitle:'ไม่นับเป็นขาด'}
  ]));
  const heading=add(n('div','rd-ar-report-heading'),
   text('h3','รายงานสรุปการมาเรียน • '+dateLong(data.school_date)),
   text('p','โรงเรียนรัษฎา • ห้องที่บันทึกครบ '+(d.completed_rooms||0)+'/'+(d.classroom_count||0)+' ห้อง (เฉพาะห้องที่มีนักเรียนในวันที่เลือก)','rd-ar-sub'));
  host.append(heading);
  const t=table(dailyHeaders,'rd-ar-grade-table');
  const groups=data.grades||[];
  for(const g of groups){
   const r=n('tr');
   for(const val of cellsForGrade(g,gradeLabel(g.grade,reportState.rooms)))td(r,val);
   t.tbody.append(r);
  }
  if(!groups.length){const r=n('tr');const c=td(r,'ไม่พบข้อมูลทะเบียนสำหรับวันที่เลือก');c.colSpan=dailyHeaders.length;t.tbody.append(r)}
  const foot=n('tr','rd-ar-total');
  const totals=[ 'รวม', '—',fmt(d.enrolled),fmt(d.checked),fmt(d.present),
   fmt(d.leave),fmt(d.late),fmt(d.absent),fmt(d.unchecked),
   (d.present_percent||0)+'%',(d.coverage_percent||0)+'%',(d.completed_rooms||0)+'/'+(d.classroom_count||0)];
  for(const v of totals)td(foot,v);
  t.tfoot.append(foot);host.append(t.wrap);
  const legend=n('div','rd-ar-legend');
  for(const [code,label,,color] of statusMeta){
   const dot=n('i','');dot.style.backgroundColor=color;
   legend.append(add(n('span'),dot,text('small',label)));
  }
  host.append(legend,text('p','หมายเหตุ: สถานะลาเป็นยอดรวม ยังไม่แยกลาป่วย/ลากิจ • ยังไม่เช็กชื่อ ≠ ขาดเรียน • อัตรามาเรียนและอัตราเช็กแล้วคิดจากนักเรียนทั้งหมด • ห้องบันทึกครบ = บันทึกครบทุกคนในทะเบียนวันที่เลือก','rd-ar-note'));
  if(groups.length){
   host.append(text('h4','ภาพรวมสถานะการมาเรียนแต่ละระดับชั้น','rd-ar-chart-title'));
   const chart=n('div','rd-ar-grade-bars');
   for(const g of groups){
    const row=n('div','rd-ar-grade-row');
    row.append(text('span',gradeLabel(g.grade,reportState.rooms)));
    row.append(statusBar(g),text('strong',g.present_percent+'%'));
    chart.append(row);
   }
   host.append(chart);
  }
 }
 function gradeLabel(grade,rooms){
  const sample=rooms.find(x=>Number(x.grade)===Number(grade));
  const label=sample?.label||'';
  return label.includes('/')?label.slice(0,label.lastIndexOf('/')):'ระดับชั้น '+grade;
 }
 function renderMonthly(data,host){
  host.replaceChildren();
  const tm=data.totals||{};
  host.append(summaryCards([
   {title:'นักเรียนในรายงาน',value:data.items?.length||0,color:'violet',subtitle:'รวมผู้เคยอยู่ในห้องระหว่างเดือน'},
   {title:'ครั้งที่มาเรียน',value:tm.present,color:'teal'},
   {title:'ครั้งที่ลา',value:tm.leave,color:'yellow'},
   {title:'ครั้งที่มาสาย',value:tm.late,color:'blue'},
   {title:'ครั้งที่ขาด',value:tm.absent,color:'red'},
   {title:'ยังไม่บันทึก',value:tm.unchecked,color:'slate',subtitle:'ไม่นับเป็นขาด'}
  ]));
  const {period,classroom}=data;
  const title=new Intl.DateTimeFormat('th-TH',{timeZone:'UTC',year:'numeric',month:'long'})
   .format(new Date(period.from+'T00:00:00Z'));
  host.append(add(n('div','rd-ar-report-heading'),
   text('h3','แบบบันทึกการมาเรียน เดือน'+title),
   text('p',classroom.label+' • โรงเรียนรัษฎา','rd-ar-sub')));
  const headings=['เลขที่','ชื่อ–นามสกุล'];
  const dateList=[];
  for(let day=1;day<=period.days;day++){
   const dt=period.from.slice(0,8)+String(day).padStart(2,'0');
   const dow=new Date(dt+'T00:00:00Z').getUTCDay();
   const small=add(n('span','rd-ar-dayhead'),text('b',String(day)),
    text('small',['อา','จ','อ','พ','พฤ','ศ','ส'][dow]));
   dateList.push(small);
  }
  const t=table(headings,'rd-ar-month-table');
  const header=$('thead tr',t.tbl);
  for(const small of dateList){
   const c=n('th','rd-ar-daycol');
   c.append(small);header.append(c);
  }
  for(const h of ['มา','ลา','สาย','ขาด','มา %'])td(header,h,'rd-ar-total-head','th');
  for(const person of data.items||[]){
   const row=n('tr');
   td(row,person.roll_no,'rd-ar-roll');
   td(row,person.full_name,'rd-ar-student-name');
   for(const status of person.days){
    const entry={present:'ม',leave:'ล',late:'ส',absent:'ข',
     unchecked:'·',future:'',not_enrolled:'—'};
    td(row,entry[status]??'','rd-ar-cell status-'+status);
   }
   for(const code of ['present','leave','late','absent'])td(row,fmt(person.counts?.[code]||0),'rd-ar-result');
   td(row,person.present_percent===null?'—':person.present_percent+'%','rd-ar-result');
   t.tbody.append(row);
  }
  if(!data.items?.length){
   const r=n('tr');const c=td(r,'ไม่มีนักเรียนในทะเบียนของห้องนี้ในเดือนที่เลือก');
   c.colSpan=period.days+7;t.tbody.append(r);
  }
  host.append(t.wrap);
  const legend=n('div','rd-ar-legend');
  for(const [status,label,short,color] of statusMeta){
   const dot=n('i');dot.style.backgroundColor=color;
   legend.append(add(n('span'),dot,text('small',short+' = '+label)));
  }
  legend.append(text('small','· = ยังไม่เช็กชื่อ  |  — = ไม่อยู่ในห้อง  |  ว่าง = วันในอนาคต'));
  host.append(legend,text('p','อัตรา “มา %” รายคนคิดจากจำนวนครั้งที่บันทึกสถานะแล้วเท่านั้น ไม่รวมวันยังไม่บันทึก','rd-ar-note'));
 }
 function printReport(report){
  // Compose a dedicated paper layout from the last confirmed API snapshot,
  // not from the viewport (where charts and scrollable tables are sized for
  // screens). The print feature must never modify school or attendance data.
  const mode=reportState.mode;
  const data=reportState[mode];
  if(!report?.children.length||!data||data.ok!==true||data.read_only!==true)return;
  const win=window.open('','_blank','width=1160,height=900');
  if(!win){alert('กรุณาอนุญาตหน้าต่างป๊อปอัป เพื่อพิมพ์หรือบันทึก PDF');return}
  const escapeHTML=v=>String(v==null?'':v).replace(/[&<>"']/g,ch=>({
   '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[ch]));
  const number=v=>fmt(Number.isFinite(Number(v))?Number(v):0);
  const percent=v=>Number.isFinite(Number(v))?Number(v).toLocaleString('th-TH',{maximumFractionDigits:2})+'%':'—';
  const printedAt=new Intl.DateTimeFormat('th-TH',{
   timeZone:'Asia/Bangkok',day:'numeric',month:'long',year:'numeric',
   hour:'2-digit',minute:'2-digit'
  }).format(new Date());
  const crest=document.querySelector('.rd-school-crest')?.getAttribute('src')||'';
  let crestURL='';
  try{
   const url=new URL(crest,document.baseURI);
   if(crest&&(url.protocol==='https:'||url.origin===document.location.origin))
    crestURL=url.href;
  }catch{}
  const crestHTML=crestURL?'<img class="school-crest" alt="ตราโรงเรียนรัษฎา" src="'+escapeHTML(crestURL)+'">':'';
  const monthly=mode==='monthly',reportTitle=monthly?
   'แบบบันทึกการมาเรียนรายเดือน':'รายงานสถิติการมาเรียนรายวัน';
  const periodLabel=monthly?
   new Intl.DateTimeFormat('th-TH',{timeZone:'UTC',month:'long',year:'numeric'}).
    format(new Date(data.period.from+'T00:00:00Z')):dateLong(data.school_date);
  const schoolHeader='<header class="school-header">'+
   '<div class="school-brand">'+crestHTML+'<div class="school-brand-copy">'+
   '<strong>โรงเรียนรัษฎา</strong><span>RD Care · ระบบดูแลและช่วยเหลือนักเรียน</span>'+
   '</div></div><span class="report-edition">รายงานจากระบบ RD Care</span></header>';
  const mainHeading='<div class="report-title-block">'+
   '<span class="report-overline">ATTENDANCE REPORT · '+(monthly?'MONTHLY':'DAILY')+'</span>'+
   '<h1>'+reportTitle+'</h1>'+
   '<p>'+escapeHTML(periodLabel)+
   (monthly?' · '+escapeHTML(data.classroom.label):' · รวมทุกระดับชั้น')+'</p></div>';
  function metric(title,value,tone,detail){
   return '<div class="metric '+tone+'"><span class="metric-label">'+escapeHTML(title)+
    '</span><strong>'+escapeHTML(number(value))+'</strong><small>'+escapeHTML(detail||'')+
    '</small></div>';
  }
  const legend='<div class="print-legend">'+
   '<span><i class="key present"></i>มาเรียน</span>'+
   '<span><i class="key leave"></i>ลา (รวมทุกประเภท)</span>'+
   '<span><i class="key late"></i>มาสาย</span>'+
   '<span><i class="key absent"></i>ขาดเรียน</span>'+
   '<span><i class="key unchecked"></i>ยังไม่บันทึก</span></div>';
  function cell(value,cls='',tag='td'){
   return '<'+tag+(cls?' class="'+cls+'"':'')+'>'+escapeHTML(value)+'</'+tag+'>';
  }
  function dailyBody(){
   const d=data.total||{},groups=data.grades||[];
   const pills='<div class="meta-row">'+
    '<span class="meta-chip">วันที่รายงาน: '+escapeHTML(periodLabel)+'</span>'+
    '<span class="meta-chip">บันทึกแล้ว '+escapeHTML(number(d.checked))+
     '/'+escapeHTML(number(d.enrolled))+' คน</span>'+
    '<span class="meta-chip">ห้องบันทึกครบ '+escapeHTML(number(d.completed_rooms))+
     '/'+escapeHTML(number(d.classroom_count))+' ห้อง</span></div>';
   const metrics='<div class="metrics">'+[
    metric('นักเรียนในทะเบียน',d.enrolled,'forest','คน'),
    metric('มาเรียน',d.present,'mint','คน'),
    metric('ลา',d.leave,'amber','คน'),
    metric('มาสาย',d.late,'blue','คน'),
    metric('ขาดเรียน',d.absent,'rose','คน'),
    metric('ยังไม่เช็กชื่อ',d.unchecked,'slate','ไม่ใช่ขาดเรียน')
   ].join('')+'</div>';
   const headings=['ระดับชั้น','ทั้งหมด','มาเรียน','ลา','มาสาย','ขาด','ยังไม่บันทึก','มาเรียน %','ห้องครบ'];
   let rows=groups.map(g=>{
    const values=[gradeLabel(g.grade,reportState.rooms),number(g.enrolled),
     number(g.present),number(g.leave),number(g.late),number(g.absent),
     number(g.unchecked),percent(g.present_percent),
     number(g.completed_rooms)+'/'+number(g.classroom_count)];
    return '<tr>'+values.map((v,i)=>cell(v,i===0?'left':'')).join('')+'</tr>';
   }).join('');
   if(!rows)rows='<tr><td colspan="9" class="empty">ไม่มีข้อมูลทะเบียนในวันที่เลือก</td></tr>';
   const total=['รวมทุกระดับชั้น',number(d.enrolled),number(d.present),
    number(d.leave),number(d.late),number(d.absent),number(d.unchecked),
    percent(d.present_percent),number(d.completed_rooms)+'/'+number(d.classroom_count)];
   const tbl='<div class="section-title"><h2>สรุปแยกตามระดับชั้น</h2>'+
    '<span>อัตรามาเรียนคิดจากนักเรียนในทะเบียนทั้งหมด</span></div>'+
    '<table class="report-table grade-table"><thead><tr>'+
    headings.map(t=>cell(t,'','th')).join('')+'</tr></thead><tbody>'+rows+
    '</tbody><tfoot><tr>'+total.map((v,i)=>cell(v,i===0?'left':'')).join('')+
    '</tr></tfoot></table>';
   const bar=(g)=>{
    const denominator=Number(g.enrolled)||0;
    if(!denominator)return '<div class="bar-track"><span class="bar-seg unchecked" style="width:100%"></span></div>';
    return '<div class="bar-track">'+['present','leave','late','absent','unchecked'].
     map(key=>{
      const val=Math.max(0,Number(g[key])||0);
      const width=Math.max(0,Math.min(100,val/denominator*100));
      return width?'<span class="bar-seg '+key+'" style="width:'+width.toFixed(4)+'%"></span>':'';
     }).join('')+'</div>';
   };
   const graphic=groups.length?'<section class="chart-section">'+
    '<div class="section-title"><h2>สัดส่วนสถานะการมาเรียน</h2>'+
    '<span>เปรียบเทียบตามระดับชั้น</span></div>'+
    groups.map(g=>'<div class="chart-row"><span>'+
     escapeHTML(gradeLabel(g.grade,reportState.rooms))+'</span>'+bar(g)+
     '<strong>'+escapeHTML(percent(g.present_percent))+'</strong></div>').join('')+
    legend+'</section>':'';
   return pills+metrics+tbl+graphic+
    '<div class="report-note"><strong>หมายเหตุการอ่านรายงาน</strong>'+
    '<p>“ยังไม่เช็กชื่อ” หมายถึงยังไม่มีรายการบันทึก ไม่ถือว่าเป็นการขาดเรียน '+
    'สถานะ “ลา” เป็นยอดรวมทุกประเภท ไม่ได้แยกลาป่วยและลากิจ '+
    'ห้องบันทึกครบหมายถึงมีสถานะครบทุกคนที่อยู่ในทะเบียนของห้อง ณ วันที่เลือก</p></div>';
  }
  function monthlyBody(){
   const d=data.totals||{},items=data.items||[];
   const chips='<div class="meta-row">'+
    '<span class="meta-chip">เดือน: '+escapeHTML(periodLabel)+'</span>'+
    '<span class="meta-chip">ห้อง: '+escapeHTML(data.classroom.label)+'</span>'+
    '<span class="meta-chip">นักเรียนที่อยู่ในห้องระหว่างเดือน '+number(items.length)+' คน</span></div>';
   const metrics='<div class="metrics">'+[
    metric('นักเรียนในรายงาน',items.length,'forest','คน'),
    metric('มาเรียน',d.present,'mint','ครั้งที่บันทึก'),
    metric('ลา',d.leave,'amber','ครั้งที่บันทึก'),
    metric('มาสาย',d.late,'blue','ครั้งที่บันทึก'),
    metric('ขาดเรียน',d.absent,'rose','ครั้งที่บันทึก'),
    metric('ยังไม่บันทึก',d.unchecked,'slate','ไม่นับเป็นขาด')
   ].join('')+'</div>';
   const head=['เลขที่','ชื่อ–นามสกุล'];
   const h='<thead><tr>'+head.map(v=>cell(v,'','th')).join('')+
    Array.from({length:data.period.days},(_,i)=>{
     const dt=data.period.from.slice(0,8)+String(i+1).padStart(2,'0');
     const dow=['อา','จ','อ','พ','พฤ','ศ','ส'][new Date(dt+'T00:00:00Z').getUTCDay()];
     return '<th class="day"><b>'+escapeHTML(i+1)+'</b><small>'+dow+'</small></th>';
    }).join('')+
    ['มา','ลา','สาย','ขาด','มา %'].map(v=>cell(v,'','th')).join('')+'</tr></thead>';
   const labels={present:'ม',leave:'ล',late:'ส',absent:'ข',
    unchecked:'·',not_enrolled:'—',future:''};
   const rows=items.map(person=>{
    const base='<tr>'+cell(person.roll_no||'—','roll')+
     cell(person.full_name,'student');
    const statuses=(person.days||[]).slice(0,data.period.days).
     map(status=>{
      const key=Object.prototype.hasOwnProperty.call(labels,status)?status:'unchecked';
      return cell(labels[key],'day-status s-'+key);
     }).join('');
    const foot=['present','leave','late','absent'].map(k=>cell(number(person.counts?.[k]))).join('')+
     cell(person.present_percent===null?'—':percent(person.present_percent),'rate');
    return base+statuses+foot+'</tr>';
   }).join('')||'<tr><td class="empty" colspan="'+(data.period.days+7)+'">ไม่มีนักเรียนในทะเบียนของห้องนี้ในเดือนที่เลือก</td></tr>';
   const tbl='<div class="section-title"><h2>ตารางบันทึกการมาเรียนประจำเดือน</h2>'+
    '<span>แสดงตามข้อมูลที่บันทึกจริง · เลื่อนดูได้ในหน้าเว็บ / พิมพ์แนวนอน</span></div>'+
    '<table class="report-table month-table">'+h+'<tbody>'+rows+'</tbody></table>';
   return chips+metrics+tbl+legend+
    '<div class="report-note"><strong>สัญลักษณ์เพิ่มเติม</strong>'+
    '<p>· = ยังไม่ได้บันทึก, — = ยังไม่อยู่ในห้อง, ช่องว่าง = วันในอนาคต '+
    'จำนวน “มา %” คิดจากวันที่มีการบันทึกแล้วเท่านั้น ไม่รวมวันที่ยังไม่บันทึก '+
    'ตัวเลขในกล่องสรุปรายเดือนเป็นจำนวนครั้งที่บันทึก ไม่ใช่จำนวนนักเรียนที่ไม่ซ้ำกัน</p></div>';
  }
  const content=monthly?monthlyBody():dailyBody();
  const styles=[
   '@page{size:'+ (monthly?'A3 landscape':'A4 portrait') +';margin:11mm 12mm 14mm}',
   '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
   'html,body{margin:0;padding:0;background:#fff;color:#183b31}',
   'body{font-family:"TH Sarabun PSK","Sarabun","Noto Sans Thai",Tahoma,sans-serif;',
   'font-size:12pt;line-height:1.5}',
   '.print-toolbar{display:none}.report-sheet{width:100%;margin:0 auto}',
   '.school-header{display:flex;align-items:center;justify-content:space-between;',
   'gap:14px;border-bottom:2.5px solid #0c815f;padding:0 0 9px;margin-bottom:12px}',
   '.school-brand{display:flex;align-items:center;gap:12px;min-width:0}',
   '.school-crest{width:53px;height:58px;object-fit:contain;flex:none}',
   '.school-brand-copy{display:flex;flex-direction:column;line-height:1.3}',
   '.school-brand-copy strong{font-size:19pt;font-weight:800;color:#07543d}',
   '.school-brand-copy span{font-size:10pt;color:#527267}',
   '.report-edition{font-size:9.5pt;color:#0c7453;background:#e9f7ef;',
   'border:1px solid #b9e2c9;border-radius:999px;padding:5px 11px;white-space:nowrap}',
   '.report-title-block{border-radius:13px;background:linear-gradient(110deg,#064e3b,#0c8563);',
   'color:#fff;padding:15px 19px;margin-bottom:12px}',
   '.report-title-block *{color:#fff!important}',
   '.report-overline{font-size:9pt;letter-spacing:.08em;font-weight:800}',
   '.report-title-block h1{font-size:23pt;line-height:1.2;margin:4px 0;font-weight:800}',
   '.report-title-block p{font-size:11.5pt;margin:0;opacity:.96}',
   '.meta-row{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0 13px}',
   '.meta-chip{border:1px solid #d3e8dc;border-radius:6px;background:#f4fbf7;',
   'padding:5px 9px;font-size:10pt;color:#245444}',
   '.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));',
   'gap:8px;margin:0 0 15px}',
   '.metric{padding:9px 12px;border-radius:10px;border:1px solid #d1e5d8;',
   'background:#f6fbf8;display:flex;flex-direction:column;gap:1px;min-width:0;',
   'break-inside:avoid}',
   '.metric-label{font-size:10.5pt;color:#345d4a;font-weight:700}',
   '.metric strong{font-size:24pt;line-height:1.12;font-weight:850}',
   '.metric small{font-size:9pt;color:#4e6b5e;min-height:13px}',
   '.metric.forest{background:#e6f2eb;color:#07533b}',
   '.metric.mint{background:#e3f7ec;color:#09744e}',
   '.metric.amber{background:#fff3cd;border-color:#eedfa8;color:#815700}',
   '.metric.blue{background:#e4f2fb;border-color:#cce5f8;color:#12628a}',
   '.metric.rose{background:#fbe9ec;border-color:#f2d4da;color:#9b3449}',
   '.metric.slate{background:#edf2f0;border-color:#dae5df;color:#385a50}',
   '.section-title{display:flex;justify-content:space-between;align-items:end;',
   'flex-wrap:wrap;gap:7px;margin:14px 0 7px}',
   '.section-title h2{font-size:15pt;color:#07563f;margin:0;line-height:1.35}',
   '.section-title span{font-size:9.5pt;color:#527467}',
   '.report-table{border-collapse:collapse;table-layout:fixed;width:100%;font-size:10.5pt}',
   '.report-table th,.report-table td{padding:7px 5px;border:1px solid #d7e6dd;',
   'text-align:center;line-height:1.35;overflow-wrap:anywhere}',
   '.report-table thead th{background:#0a674f;color:#fff;font-size:10pt;font-weight:760}',
   '.report-table tbody tr:nth-child(even){background:#f5faf7}',
   '.report-table tfoot td{background:#e0f2e7;color:#07543b;font-weight:800}',
   '.report-table .left{text-align:left;font-weight:650}',
   '.report-table .empty{padding:16px;color:#5c7568}',
   'thead{display:table-header-group}tfoot{display:table-footer-group}',
   'tr,.metric,.report-note{break-inside:avoid;page-break-inside:avoid}',
   '.chart-section{margin-top:14px;break-before:auto}',
   '.chart-row{display:grid;grid-template-columns:105px 1fr 58px;gap:10px;',
   'align-items:center;margin:7px 0;break-inside:avoid}',
   '.chart-row>span{font-size:10.5pt;color:#36584a}',
   '.chart-row>strong{font-size:10pt;text-align:right;color:#155740}',
   '.bar-track{height:15px;border-radius:5px;background:#dce8e0;',
   'display:flex;overflow:hidden}',
   '.bar-seg{height:100%;display:block}',
   '.bar-seg.present,.key.present{background:#159d7d}',
   '.bar-seg.leave,.key.leave{background:#eab637}',
   '.bar-seg.late,.key.late{background:#298ab7}',
   '.bar-seg.absent,.key.absent{background:#d45a68}',
   '.bar-seg.unchecked,.key.unchecked{background:#a7bbb2}',
   '.print-legend{display:flex;flex-wrap:wrap;gap:8px 15px;margin:12px 0 7px;',
   'font-size:9.5pt;color:#456457}',
   '.print-legend span{display:inline-flex;gap:5px;align-items:center}',
   '.key{display:inline-block;width:10px;height:10px;border-radius:3px}',
   '.report-note{background:#f4faf6;border-left:3px solid #0b8d68;',
   'padding:10px 13px;margin:13px 0 12px;font-size:9.5pt;color:#315749}',
   '.report-note strong{display:block;color:#0a5e46;font-size:10pt;margin-bottom:3px}',
   '.report-note p{margin:0;line-height:1.6}',
   '.report-signatures{display:grid;grid-template-columns:1fr 1fr;gap:22px;',
   'margin:22px 0 6px;break-inside:avoid}',
   '.report-signatures div{text-align:center;font-size:10pt;color:#4c695c}',
   '.report-signatures i{display:block;border-bottom:1px solid #a7bfb1;',
   'height:23px;width:70%;margin:0 auto 5px}',
   '.report-footer{border-top:1px solid #d8e8df;padding-top:7px;',
   'display:flex;justify-content:space-between;gap:10px;',
   'font-size:9pt;color:#5d786c;margin-top:12px}',
   '.month-table{table-layout:fixed;font-size:8.8pt}',
   '.month-table th,.month-table td{padding:3px 2px;font-size:8.6pt;',
   'border-color:#cfded5;line-height:1.35}',
   '.month-table th:first-child,.month-table td.roll{width:22px}',
   '.month-table th:nth-child(2),.month-table td.student{width:130px;text-align:left;',
   'font-weight:650;white-space:normal}',
   '.month-table th.day{font-size:7.6pt;min-width:0}',
   '.month-table th.day b,.month-table th.day small{display:block;font-weight:700}',
   '.month-table th.day small{font-size:6.8pt;opacity:.91}',
   '.month-table td.day-status{font-size:8.8pt;font-weight:750}',
   '.month-table .s-present{background:#e1f4ea;color:#117753}',
   '.month-table .s-leave{background:#fff2cc;color:#795700}',
   '.month-table .s-late{background:#e2f0f9;color:#12628b}',
   '.month-table .s-absent{background:#fce7e8;color:#a13144}',
   '.month-table .s-unchecked{color:#768c80}',
   '.month-table .s-not_enrolled,.month-table .s-future{color:#81938a}',
   '.month-table td.rate{color:#087354;font-weight:800}',
   'body.monthly .school-header{margin-bottom:7px;padding-bottom:6px}',
   'body.monthly .school-crest{width:42px;height:45px}',
   'body.monthly .school-brand-copy strong{font-size:16pt}',
   'body.monthly .report-title-block{padding:10px 14px;margin-bottom:8px}',
   'body.monthly .report-title-block h1{font-size:19pt}',
   'body.monthly .meta-row{margin:6px 0 9px}',
   'body.monthly .metrics{grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;margin-bottom:11px}',
   'body.monthly .metric{padding:6px 8px;gap:0}',
   'body.monthly .metric strong{font-size:17pt}',
   'body.monthly .metric-label{font-size:9pt}',
   'body.monthly .metric small{font-size:7.7pt}',
   'body.monthly .section-title{margin:8px 0 5px}',
   'body.monthly .section-title h2{font-size:12.5pt}',
   'body.monthly .report-note{margin:10px 0;font-size:9pt}',
   'body.monthly .report-signatures{margin-top:12px}',
   '@media screen{body{background:#eaf1ed;padding:18px}',
   '.report-sheet{background:#fff;max-width:'+(monthly?'1500px':'820px')+';',
   'padding:30px;margin:auto;box-shadow:0 10px 35px rgba(8,58,43,.13)}',
   '.print-toolbar{display:flex;justify-content:flex-end;gap:10px;',
   'max-width:'+(monthly?'1500px':'820px')+';margin:0 auto 10px}',
   '.print-toolbar button{padding:10px 16px;border-radius:9px;',
   'border:1px solid #0b7459;background:#0b7459;color:#fff;font-weight:700;',
   'font:inherit;cursor:pointer}',
   '.print-toolbar .secondary{background:#fff;color:#0b7459}',
   '}',
   '@media print{.print-toolbar{display:none!important}',
   'body{background:#fff!important}.report-sheet{padding:0!important;box-shadow:none!important}',
   'a{color:inherit;text-decoration:none}}'
  ].join('');
  const signatures='<div class="report-signatures">'+
   '<div><i></i>ผู้จัดทำรายงาน</div><div><i></i>ผู้ตรวจสอบรายงาน</div></div>';
  const footer='<footer class="report-footer"><span>RD Care · โรงเรียนรัษฎา · ข้อมูลจากระบบเช็กชื่อจริง</span>'+
   '<span>จัดทำเมื่อ '+escapeHTML(printedAt)+'</span></footer>';
  const paperTitle=reportTitle+' · โรงเรียนรัษฎา';
  const fontCSS=new URL('rd-care-thsarabun.css',root).href;
  const html='<!doctype html><html lang="th"><head><meta charset="utf-8">'+
   '<meta name="viewport" content="width=device-width,initial-scale=1">'+
   '<title>'+escapeHTML(paperTitle)+'</title>'+
   '<link rel="stylesheet" href="'+escapeHTML(fontCSS)+'">'+
   '<style>'+styles+'</style></head><body class="'+(monthly?'monthly':'daily')+'">'+
   '<div class="print-toolbar">'+
   '<button id="rdPrintNow" type="button">🖨 พิมพ์ / บันทึก PDF</button>'+
   '<button id="rdPrintClose" class="secondary" type="button">ปิดหน้าต่าง</button></div>'+
   '<main class="report-sheet">'+schoolHeader+mainHeading+content+
   signatures+footer+'</main></body></html>';
  let printStarted=false;
  const startPrint=()=>{
   if(printStarted||win.closed)return;
   printStarted=true;
   Promise.resolve(win.document.fonts?.ready).catch(()=>{}).then(()=>{
    if(!win.closed)win.print();
   });
  };
  win.addEventListener('load',startPrint,{once:true});
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.document.getElementById('rdPrintNow')?.addEventListener('click',()=>{
   if(!win.closed)win.print();
  });
  win.document.getElementById('rdPrintClose')?.addEventListener('click',()=>win.close());
  if(win.document.readyState==='complete')startPrint();
 }
 function open(){
  const host=$('#rdAddonPage[data-addon="reports"]');
  if(!host)return;
  if(reportState.host===host&&host.querySelector('.rd-ar-page'))return;
  reportState.host=host;reportState.token++;
  const page=n('section','rd-ar-page');
  const banner=n('header','rd-ar-hero');
  banner.append(text('span','📊 RD Care • Attendance Insights','rd-ar-kicker'),
   text('h2','สถิติและรายงานการมาเรียน'),
   text('p','รายงานสีสันแบบอ่านง่าย ใช้ทะเบียนนักเรียนตามวันที่จริง • พิมพ์หรือบันทึก PDF ได้'));
  const tabBar=n('div','rd-ar-tabs');
  const dailyTab=button('ภาพรวมรายวัน',()=>switchMode('daily'),'active');
  const monthTab=button('แบบบันทึกรายเดือน',()=>switchMode('monthly'));
  tabBar.append(dailyTab,monthTab);
  const filters=n('div','rd-ar-filters');
  const dateField=n('input','rd-ar-date');dateField.type='date';dateField.value=isoToday();
  dateField.max=dateField.value;
  const roomGrade=select(),roomField=select(),yearField=select(),monthField=select();
  const now=isoToday(),thisYear=Number(now.slice(0,4));
  for(let y=thisYear;y>=thisYear-4;y--)yearField.append(option(y,String(y+543)));
  for(let m=1;m<=12;m++)monthField.append(option(m,new Intl.DateTimeFormat('th-TH',{
   month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,m-1,1)))));
  monthField.value=String(Number(now.slice(5,7)));
  roomGrade.append(option('','ทุกระดับชั้น'));roomField.append(option('','เลือกห้องเรียน'));
  const dateWrap=label('วันที่รายงาน',dateField),gradeWrap=label('ระดับชั้น',roomGrade);
  const roomWrap=label('ห้องเรียน',roomField),yearWrap=label('ปี พ.ศ.',yearField);
  const monthWrap=label('เดือน',monthField);
  filters.append(dateWrap,gradeWrap,roomWrap,yearWrap,monthWrap);
  const toolbar=n('div','rd-ar-actions');
  const refresh=button('↻ โหลดข้อมูลล่าสุด',()=>void load(),'rd-ar-reload');
  const printer=button('🖨 พิมพ์ / บันทึก PDF',()=>printReport(dataHost),'rd-ar-print');
  printer.disabled=true;
  toolbar.append(refresh,printer);
  const msg=n('p','rd-ar-feedback','กำลังเตรียมรายงาน...');
  msg.setAttribute('role','status');
  const dataHost=n('div','rd-ar-report-data');
  page.append(banner,tabBar,filters,toolbar,msg,dataHost);
  host.replaceChildren(page);
  const gradeNames=new Map();
  function populateRooms(){
   const wanted=roomGrade.value;
   const previous=roomField.value;
   roomField.replaceChildren(option('','เลือกห้องเรียน'));
   for(const room of reportState.rooms.filter(r=>!wanted||String(r.grade)===wanted))
    roomField.append(option(room.id,room.label));
   if([...roomField.options].some(o=>o.value===previous))roomField.value=previous;
   else roomField.value=roomField.options[1]?.value||'';
  }
  function switchMode(mode){
   reportState.mode=mode;
   dailyTab.classList.toggle('active',mode==='daily');
   monthTab.classList.toggle('active',mode==='monthly');
   dateWrap.hidden=mode!=='daily';
   for(const field of [gradeWrap,roomWrap,yearWrap,monthWrap])field.hidden=mode!=='monthly';
   void load();
  }
  async function load(){
   const token=++reportState.token,mode=reportState.mode;
   msg.textContent='กำลังโหลดข้อมูลรายงาน...';dataHost.replaceChildren();
   printer.disabled=true;refresh.disabled=true;
   try{
    if(!reportState.rooms.length){
     const fetched=await get('classrooms');
     if(token!==reportState.token||!host.isConnected)return;
     reportState.rooms=fetched.items||[];
     for(const room of reportState.rooms){
      if(!gradeNames.has(String(room.grade))){
       gradeNames.set(String(room.grade),gradeLabel(room.grade,reportState.rooms));
       roomGrade.append(option(room.grade,gradeNames.get(String(room.grade))));
      }
     }
     if(!roomGrade.value&&gradeNames.size)roomGrade.value=[...gradeNames.keys()][0];
     populateRooms();
    }
    if(mode==='monthly'&&!roomField.value)throw Error('กรุณาเลือกห้องเรียน');
    const data=mode==='daily'?
     await get('daily',{date:dateField.value}):
     await get('monthly',{classroom_id:roomField.value,year:yearField.value,month:monthField.value});
    if(token!==reportState.token||!host.isConnected)return;
    reportState[mode]=data;
    if(mode==='daily')renderDaily(data,dataHost);
    else renderMonthly(data,dataHost);
    msg.textContent='รายงานจากข้อมูลจริง • อ่านอย่างเดียว • วันที่จัดทำ '+dateLong(isoToday());
    printer.disabled=false;
   }catch(e){
    if(token!==reportState.token||!host.isConnected)return;
    msg.textContent='ไม่สามารถโหลดรายงาน: '+e.message;
   }finally{
    if(token===reportState.token)refresh.disabled=false;
   }
  }
  roomGrade.addEventListener('change',()=>{populateRooms();void load()});
  roomField.addEventListener('change',()=>void load());
  yearField.addEventListener('change',()=>void load());
  monthField.addEventListener('change',()=>void load());
  dateField.addEventListener('change',()=>void load());
  switchMode('daily');
 }
 window.RDAttendanceReports=Object.freeze({open});
})();
