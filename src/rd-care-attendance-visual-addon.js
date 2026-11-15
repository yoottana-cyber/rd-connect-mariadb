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
  if(!report?.children.length)return;
  const windowPrint=window.open('','_blank','width=1100,height=840');
  if(!windowPrint){alert('กรุณาอนุญาตให้เปิดหน้าต่างพิมพ์ในเบราว์เซอร์');return}
  const styles='@page{size:'+((reportState.mode==='monthly')?'A3 landscape':'A4 portrait')+
   ';margin:11mm}body{font:13px "TH Sarabun PSK",Tahoma,sans-serif;color:#172b37;margin:0}'+
   'header{text-align:center;margin-bottom:16px}header img{height:58px;object-fit:contain}'+
   'header h1{font-size:21px;margin:4px 0}header p{font-size:13px;margin:2px}'+
   '.rd-ar-summary{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 14px}.rd-ar-kpi{padding:5px 9px;'+
   'border:1px solid #ddd;min-width:95px}.rd-ar-kpi strong{font-size:17px;display:block}'+
   '.rd-ar-kpi-title,.rd-ar-kpi small{font-size:10px}.rd-ar-report-heading{text-align:center}'+
   '.rd-ar-report-heading h3{font-size:17px}.rd-ar-sub,.rd-ar-note{font-size:11px}'+
   '.rd-ar-scroll{width:100%;overflow:visible}.rd-ar-table{border-collapse:collapse;width:100%;table-layout:auto}'+
   '.rd-ar-table th,.rd-ar-table td{border:1px solid #9aa3ab;padding:4px;text-align:center;font-size:11px}'+
   '.rd-ar-table th{background:#eee!important;font-weight:bold}.rd-ar-total td{font-weight:bold;background:#eee!important}'+
   '.rd-ar-month-table th,.rd-ar-month-table td{font-size:8px;padding:2px 1px}'+
   '.rd-ar-student-name{text-align:left!important;min-width:94px}.rd-ar-dayhead{display:block}'+
   '.rd-ar-dayhead small{display:block;font-size:7px}.rd-ar-cell{min-width:12px}'+
   '.status-present{background:#d5f4e8!important}.status-leave{background:#fff0a6!important}'+
   '.status-late{background:#d9ebfa!important}.status-absent{background:#ffdbdb!important}'+
   '.rd-ar-legend{display:flex;gap:15px;margin:12px 0}.rd-ar-legend i{display:inline-block;'+
   'width:9px;height:9px;margin-right:5px}.rd-ar-chart-title,.rd-ar-grade-bars{display:none}';
  const body=report.cloneNode(true);
  const title=document.createElement('div');
  title.append(body);
  const src=document.querySelector('.rd-school-crest')?.getAttribute('src')||'';
  const safeSrc=/^https:\/\//.test(src)?src:'';
  const escapeAttr=v=>String(v).replace(/[&"<>]/g,c=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[c]));
  const html='<!doctype html><html lang="th"><head><meta charset="utf-8"><title>รายงานการมาเรียน RD Care</title>'+
   '<style>'+styles+'</style></head><body><header>'+
   (safeSrc?'<img alt="ตราโรงเรียน" src="'+escapeAttr(safeSrc)+'">':'')+
   '<h1>โรงเรียนรัษฎา</h1><p>RD Care • ระบบดูแลและช่วยเหลือนักเรียน</p></header>'+
   title.innerHTML+'<script>window.addEventListener("load",function(){window.print()});<\/script></body></html>';
  windowPrint.document.open();windowPrint.document.write(html);windowPrint.document.close();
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
