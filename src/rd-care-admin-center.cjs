'use strict';

// Presentation-only enhancement to the existing LIVE settings console.
const MARK = '/* RD_CARE_ADMIN_CENTER_V1 */';
const CSS_MARK = '/* RD_CARE_ADMIN_CENTER_CSS_V1 */';

const HELPERS = `
 const adminCenterGroups = [
  {id:'peopleGroup', label:'บริหารบุคลากรและสิทธิ์', icon:'👥', actions:[
   ['people','tab','บัญชีครูและบุคลากร','แก้ไขบัญชี ระดับงาน ตำแหน่งและหน้าที่'],
   ['teaching','tab','ครูที่ปรึกษาและตารางสอน','ครูประจำห้อง รายวิชา และการจัดสอน']
  ]},
  {id:'schoolGroup', label:'โครงสร้างและข้อมูลโรงเรียน', icon:'🏫', actions:[
   ['schoolSettings','route','ข้อมูลและตั้งค่าโรงเรียน','กำหนดข้อมูลพื้นฐานของโรงเรียน'],
   ['termSnapshots','route','ทะเบียนรายภาคเรียน','จัดการข้อมูลปีการศึกษาและภาคเรียน'],
   ['timetableAudit','route','ตรวจสอบตารางสอน','ดูตารางสอนแยกตามครูและห้องเรียน']
  ]},
  {id:'dataGroup', label:'ศูนย์จัดการข้อมูล', icon:'📋', actions:[
   ['import','tab','ศูนย์นำเข้าข้อมูล','นำเข้าบุคลากรและครูที่ปรึกษา'],
   ['adminStudents','route','ทะเบียนนักเรียน','ค้นหาและจัดการข้อมูลนักเรียน']
  ]},
  {id:'systemGroup', label:'ระบบและความปลอดภัย', icon:'🛡️', actions:[
   ['notifications','tab','ตั้งค่าการแจ้งเตือน','จัดการการแจ้งเตือน Push ตามเหตุการณ์'],
   ['rdThemeAdminPanel','focus','ธีมสีของระบบ','เลือกสีที่ใช้บนเว็บไซต์โรงเรียน']
  ]}
 ];
 let adminCenterQuery = '';

 function centerAction(item) {
  const [id, kind, label, description] = item;
  const attribute = kind === 'tab' ? 'data-settings-go' :
   kind === 'route' ? 'data-admin-center-route' : 'data-admin-center-focus';
  const active = kind === 'tab' && tab === id;
  return '<button type="button" class="rd-admin-center-action'+(active ? ' active' : '')+'" '+attribute+'="'+id+'"'+
   (active ? ' aria-current="page"' : '')+' data-center-search="'+safe(label+' '+description)+'">'+
   '<strong>'+safe(label)+'</strong><small>'+safe(description)+'</small>'+
   '<span class="rd-admin-center-chevron" aria-hidden="true"></span></button>';
 }

 function centerSummary() {
  const m = adminMetrics(users(),rooms());
  const metrics = [
   ['บัญชีทั้งหมด',m.users],
   ['ครูที่ใช้งาน',m.teachers],
   ['ห้องเรียน',m.rooms],
   ['ห้องที่มีครูที่ปรึกษา',m.advisors]
  ];
  return '<section class="rd-admin-center-summary" aria-labelledby="rdAdminCenterSummary">'+
   '<h3 id="rdAdminCenterSummary">ภาพรวมระบบ</h3><dl class="rd-admin-center-metrics">'+
   metrics.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+value.toLocaleString('th-TH')+'</dd></div>').join('')+
   '</dl></section>';
 }

 function centerNav() {
  if(tab === 'overview') {
   return '<div class="rd-admin-center-search"><label for="rdAdminCenterSearch">ค้นหาเมนูบริหารระบบ</label>'+
    '<div class="rd-admin-center-search-field"><span aria-hidden="true">⌕</span>'+
    '<input type="search" id="rdAdminCenterSearch" aria-controls="rdAdminCenterGroups" autocomplete="off" '+
    'placeholder="เช่น บุคลากร ภาคเรียน หรือการแจ้งเตือน" value="'+safe(adminCenterQuery)+'"></div>'+
    '<span id="rdAdminCenterResult" role="status" aria-live="polite"></span></div>'+
    '<div class="rd-admin-center-grid" id="rdAdminCenterGroups">'+adminCenterGroups.map(group=>
    '<section data-admin-center-group="'+group.id+'" class="rd-admin-center-group" aria-labelledby="rdAdminCenter-'+group.id+'">'+
    '<header class="rd-admin-center-group-head"><span class="rd-admin-center-symbol" aria-hidden="true">'+group.icon+'</span>'+
    '<h3 id="rdAdminCenter-'+group.id+'">'+safe(group.label)+'</h3></header>'+
    '<div class="rd-admin-center-actions">'+group.actions.map(centerAction).join('')+'</div></section>'
    ).join('')+'</div>';
  }
  const activeGroup = adminCenterGroups.find(group=>group.actions.some(item=>item[1] === 'tab' && item[0] === tab));
  return '<div class="rd-admin-center-subnav">'+
   '<button type="button" data-settings-go="overview" class="rd-admin-center-back"><span aria-hidden="true">←</span> กลับศูนย์บริหารระบบ</button>'+
   (activeGroup ? '<div class="rd-admin-center-current"><span class="rd-admin-center-symbol" aria-hidden="true">'+
    activeGroup.icon+'</span><strong>'+safe(activeGroup.label)+'</strong></div>'+
    '<div class="rd-admin-center-subactions">'+activeGroup.actions.filter(item=>item[1] === 'tab').map(centerAction).join('')+'</div>' : '')+
   '</div>';
 }

 function centerOverview() {
  const m = adminMetrics(users(),rooms());
  return '<section class="rd-admin-center-review" aria-labelledby="rdAdminCenterReview">'+
   '<h3 id="rdAdminCenterReview">รายการควรตรวจสอบ</h3><dl>'+
   '<div><dt>ห้องที่ยังไม่มีครูที่ปรึกษา</dt><dd>'+Math.max(0,m.rooms-m.advisors).toLocaleString('th-TH')+' ห้อง</dd></div>'+
   '<div><dt>บัญชีบุคลากรที่พักใช้งาน</dt><dd>'+m.inactive.toLocaleString('th-TH')+' บัญชี</dd></div>'+
   '</dl></section>';
 }

 function centerBind() {
  const searchInput = document.getElementById('rdAdminCenterSearch');
  const search = () => {
   if(!searchInput)return;
   adminCenterQuery = searchInput.value;
   const q = adminCenterQuery.trim().toLocaleLowerCase();
   let found = 0;
   document.querySelectorAll('[data-admin-center-group]').forEach(group=>{
    let count = 0;
    const heading = group.querySelector('h3')?.textContent?.toLocaleLowerCase() || '';
    group.querySelectorAll('[data-center-search]').forEach(button=>{
     const visible = !q || heading.includes(q) || button.dataset.centerSearch.toLocaleLowerCase().includes(q);
     button.hidden = !visible;
     if(visible){count++;found++}
    });
    group.hidden = count === 0;
   });
   const status = document.getElementById('rdAdminCenterResult');
   if(status)status.textContent = q ? (found ? 'พบ '+found+' รายการ' : 'ไม่พบเมนูที่ค้นหา') : '';
  };
  if(searchInput){searchInput.addEventListener('input',search);search()}
  const routes=new Set(['schoolSettings','termSnapshots','timetableAudit','adminStudents']);
  document.querySelectorAll('[data-admin-center-route]').forEach(button=>button.addEventListener('click',()=>{
   const target = button.dataset.adminCenterRoute;
   if(routes.has(target)&&typeof navigate==='function')navigate(target);
  }));
  document.querySelectorAll('[data-admin-center-focus]').forEach(button=>button.addEventListener('click',()=>{
   if(button.dataset.adminCenterFocus !== 'rdThemeAdminPanel')return;
   const panel = document.getElementById('rdThemeAdminPanel');
   if(panel)panel.scrollIntoView({behavior:'smooth',block:'center'});
   else toast('ยังโหลดส่วนตั้งค่าธีมไม่เสร็จ กรุณาลองอีกครั้ง');
  }));
 }
`;

const CSS = `
.rd-admin-center-page {
 --rd-center-panel: var(--rdr-panel, var(--st-surface, #fff));
 --rd-center-soft: var(--rdr-soft, var(--st-soft, #f4faf7));
 --rd-center-ink: var(--rdr-ink, var(--st-ink, #17332c));
 --rd-center-muted: var(--rdr-muted, #4b665e);
 --rd-center-line: var(--rdr-line, var(--st-line, #dbe9e3));
 --rd-center-accent: var(--rdr-green-ink, #07583f);
 --rd-center-focus: var(--rdr-focus, #875807);
 --rd-center-summary-bg: var(--rdr-hero, linear-gradient(112deg, #064b39, #087854));
 --rd-center-summary-ink: #fff;
 --rd-center-summary-tile: rgb(255 255 255 / .1);
 --rd-center-summary-line: rgb(255 255 255 / .24);
 font-family: var(--rdr-font, Sarabun, Tahoma, sans-serif);
 gap: 16px;
}
:root[data-theme="dark"] .rd-admin-center-page,
:root[data-rd-school-theme="white"] .rd-admin-center-page {
 --rd-center-summary-bg: var(--rd-center-panel);
 --rd-center-summary-ink: var(--rd-center-ink);
 --rd-center-summary-tile: var(--rd-center-soft);
 --rd-center-summary-line: var(--rd-center-line);
}
.rd-admin-center-summary {
 display: grid;
 grid-template-columns: minmax(0, .8fr) minmax(0, 2.2fr);
 align-items: center;
 gap: 16px;
 padding: clamp(16px, 2.2vw, 28px);
 border: 1px solid var(--rd-center-summary-line);
 border-radius: 18px;
 background: var(--rd-center-summary-bg);
 color: var(--rd-center-summary-ink);
 box-shadow: var(--rdr-panel-shadow, 0 8px 24px rgb(9 60 44 / .08));
}
.rd-admin-center-page .rd-admin-center-summary h3 {
 margin: 0;
 color: var(--rd-center-summary-ink) !important;
 font-size: clamp(21px, 2.35vw, 30px);
 font-weight: 800;
 line-height: 1.3;
}
.rd-admin-center-metrics,
.rd-admin-center-review dl {
 display: grid;
 grid-template-columns: repeat(4, minmax(0, 1fr));
 gap: 8px;
 margin: 0;
}
.rd-admin-center-metrics > div {
 display: flex;
 flex-direction: column-reverse;
 justify-content: flex-end;
 gap: 5px;
 min-width: 0;
 padding: 10px 12px;
 border: 1px solid var(--rd-center-summary-line);
 border-radius: 12px;
 background: var(--rd-center-summary-tile);
}
.rd-admin-center-metrics dt {
 font-size: 13px;
 line-height: 1.4;
 overflow-wrap: anywhere;
}
.rd-admin-center-metrics dd {
 margin: 0;
 font-size: clamp(22px, 2.7vw, 34px);
 font-weight: 800;
 line-height: 1.05;
 font-variant-numeric: tabular-nums;
}
.rd-settings.rd-admin-center-page .rd-admin-center-nav {
 display: block !important;
 position: static !important;
 min-width: 0;
 padding: 0 !important;
 overflow: visible !important;
 border: 0 !important;
 background: transparent !important;
 box-shadow: none !important;
}
.rd-admin-center-nav:not(.rd-admin-center-nav--subpage) {container-type: inline-size}
.rd-settings.rd-admin-center-page .rd-admin-center-nav.rd-admin-center-nav--subpage {
 padding: 12px !important;
 border: 1px solid var(--rd-center-line) !important;
 border-radius: 16px;
 background: var(--rd-center-panel) !important;
}
.rd-admin-center-nav--subpage + #rdThemeAdminPanel {display: none}
.rd-admin-center-page #rdThemeAdminPanel {margin: 0}
.rd-admin-center-search {
 display: grid;
 grid-template-columns: max-content minmax(0, 1fr);
 align-items: center;
 gap: 8px 16px;
 margin-bottom: 14px;
 padding: 12px 16px;
 border: 1px solid var(--rd-center-line);
 border-radius: 16px;
 background: var(--rd-center-panel);
}
.rd-admin-center-search label {
 color: var(--rd-center-ink);
 font-size: 15px;
 font-weight: 800;
}
.rd-admin-center-search-field {
 position: relative;
 min-width: 0;
}
.rd-admin-center-search-field > span {
 position: absolute;
 top: 50%;
 left: 14px;
 transform: translateY(-50%);
 color: var(--rd-center-accent);
 font-size: 20px;
 line-height: 1;
 pointer-events: none;
}
.rd-admin-center-search-field .rd-svg-icon-box {
 vertical-align: top;
}
.rd-settings .rd-admin-center-search-field input[type="search"] {
 display: block;
 width: 100%;
 min-height: 46px;
 padding-inline-start: 43px !important;
 border: 1px solid var(--rd-center-muted) !important;
 border-radius: 11px;
 background: var(--rdr-input-bg, var(--rd-center-panel)) !important;
 color: var(--rd-center-ink) !important;
 font: inherit;
 font-size: 16px;
}
.rd-admin-center-search-field input::placeholder {
 color: var(--rd-center-muted) !important;
 opacity: 1;
}
.rd-admin-center-search [role="status"] {
 grid-column: 1 / -1;
 color: var(--rd-center-muted);
 font-size: 14px;
}
.rd-admin-center-search [role="status"]:empty {position: absolute}
.rd-admin-center-grid {
 display: grid;
 grid-template-columns: repeat(2, minmax(0, 1fr));
 gap: 14px;
}
@container (min-width: 1100px) {
 .rd-admin-center-grid {grid-template-columns: repeat(4, minmax(0, 1fr))}
}
.rd-admin-center-group {
 min-width: 0;
 padding: 16px;
 border: 1px solid var(--rd-center-line);
 border-radius: 17px;
 background: var(--rd-center-panel);
 box-shadow: var(--rdr-panel-shadow, 0 4px 18px rgb(9 60 44 / .06));
}
.rd-admin-center-group-head {
 display: flex;
 align-items: center;
 gap: 12px;
 min-width: 0;
 padding: 0 1px 12px;
}
.rd-admin-center-symbol {
 display: grid;
 place-items: center;
 flex: 0 0 42px;
 width: 42px;
 height: 42px;
 border-radius: 12px;
 background: var(--rdr-head, var(--rd-center-soft));
 color: var(--rd-center-accent);
 font-size: 20px;
}
.rd-admin-center-page :is(.rd-admin-center-group h3, .rd-admin-center-review h3) {
 margin: 0;
 color: var(--rd-center-ink) !important;
 font-size: clamp(16px, 1.55vw, 19px);
 font-weight: 800;
 line-height: 1.45;
}
.rd-admin-center-actions {
 display: grid;
 gap: 5px;
}
.rd-settings .rd-admin-center-nav button.rd-admin-center-action {
 display: grid;
 grid-template-columns: minmax(0, 1fr) 14px;
 justify-items: start;
 align-items: center;
 gap: 2px 12px;
 width: 100%;
 min-width: 0;
 min-height: 56px;
 padding: 9px 11px;
 border: 1px solid transparent !important;
 border-top-color: var(--rd-center-line) !important;
 border-radius: 9px;
 background: var(--rd-center-panel) !important;
 color: var(--rd-center-ink) !important;
 white-space: normal;
 text-align: left;
 transition: background .16s ease, border-color .16s ease;
}
.rd-admin-center-action strong {
 grid-column: 1;
 color: var(--rd-center-ink) !important;
 font-size: 15px;
 line-height: 1.45;
 font-weight: 750;
}
.rd-admin-center-action small {
 grid-column: 1;
 color: var(--rd-center-muted) !important;
 font-size: 13px;
 line-height: 1.5;
 font-weight: 500;
}
.rd-admin-center-chevron {
 grid-column: 2;
 grid-row: 1 / 3;
 justify-self: center;
 width: 7px;
 height: 7px;
 border-block-start: 2px solid currentColor;
 border-inline-end: 2px solid currentColor;
 color: var(--rd-center-accent);
 rotate: 45deg;
}
.rd-settings .rd-admin-center-nav button.rd-admin-center-action:is(:hover, .active) {
 border-color: var(--rd-center-line) !important;
 background: var(--rd-center-soft) !important;
}
.rd-settings .rd-admin-center-nav button.rd-admin-center-action.active {
 border-inline-start: 3px solid var(--rd-center-accent) !important;
}
.rd-admin-center-group[hidden],
.rd-admin-center-action[hidden] {display: none !important}
.rd-admin-center-subnav {
 display: flex;
 flex-wrap: wrap;
 align-items: center;
 gap: 10px 14px;
}
.rd-settings .rd-admin-center-nav .rd-admin-center-back {
 justify-content: flex-start;
 min-width: 0;
 min-height: 44px;
 padding: 8px 12px;
 border: 1px solid var(--rd-center-line) !important;
 border-radius: 10px;
 background: var(--rd-center-soft) !important;
 color: var(--rd-center-accent) !important;
 font-size: 14px;
 font-weight: 750;
}
.rd-admin-center-current {
 display: flex;
 align-items: center;
 gap: 8px;
 color: var(--rd-center-ink);
 font-size: 15px;
}
.rd-admin-center-current .rd-admin-center-symbol {
 flex-basis: 36px;
 width: 36px;
 height: 36px;
 font-size: 17px;
}
.rd-admin-center-subactions {
 display: flex;
 flex: 1 1 auto;
 flex-wrap: wrap;
 justify-content: flex-end;
 gap: 7px;
}
.rd-settings .rd-admin-center-subactions button.rd-admin-center-action {
 width: auto;
 min-height: 44px;
 border-color: var(--rd-center-line) !important;
}
.rd-admin-center-subactions .rd-admin-center-action small {display: none}
.rd-admin-center-subactions .rd-admin-center-chevron {grid-row: 1}
.rd-admin-center-review {
 display: grid;
 grid-template-columns: auto minmax(0, 1fr);
 align-items: center;
 gap: 12px 20px;
 padding: 14px 16px;
 border: 1px solid var(--rd-center-line);
 border-radius: 15px;
 background: var(--rd-center-soft);
}
.rd-admin-center-review dl {grid-template-columns: repeat(2, minmax(0, 1fr))}
.rd-admin-center-review dl > div {min-width: 0}
.rd-admin-center-review dt {
 color: var(--rd-center-muted);
 font-size: 13px;
 line-height: 1.5;
}
.rd-admin-center-review dd {
 margin: 2px 0 0;
 color: var(--rd-center-ink);
 font-size: 16px;
 font-weight: 800;
 font-variant-numeric: tabular-nums;
}
.rd-settings .rd-admin-center-nav :is(button, input):focus-visible {
 outline: 3px solid var(--rd-center-focus) !important;
 outline-offset: 2px !important;
}
@media (max-width: 1000px) {
 .rd-admin-center-summary {grid-template-columns: 1fr}
 .rd-admin-center-subactions {justify-content: flex-start}
}
@media (max-width: 700px) {
 .rd-admin-center-grid,
 .rd-admin-center-search,
 .rd-admin-center-review {grid-template-columns: 1fr}
 .rd-admin-center-search {gap: 7px}
 .rd-admin-center-summary {gap: 12px}
 .rd-admin-center-metrics {grid-template-columns: repeat(2, minmax(0, 1fr))}
 .rd-admin-center-metrics > div {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
 }
 .rd-admin-center-metrics dd {font-size: 21px}
}
@media(max-width:480px) {
 .rd-admin-center-page {gap: 12px}
 .rd-admin-center-group {padding: 12px}
 .rd-admin-center-group-head {gap: 9px}
 .rd-admin-center-search {padding: 11px 12px}
 .rd-admin-center-subactions {
  display: grid;
  flex-basis: 100%;
  grid-template-columns: 1fr;
 }
 .rd-settings .rd-admin-center-subactions button.rd-admin-center-action {width: 100%}
}
@media (prefers-reduced-motion: reduce) {
 .rd-settings .rd-admin-center-nav button.rd-admin-center-action {transition: none}
}
`;

function patchJs(input) {
 const source = String(input);
 if (source.includes(MARK)) return source;
 const overviewStart = source.indexOf(' function overview(){');
 const peopleStart = source.indexOf(' function people(){', overviewStart);
 const layoutStart = source.indexOf(' const layout=()=>{const m=adminMetrics(users(),rooms());', peopleStart);
 const navStart = source.indexOf('   <nav class="rd-settings-tabs" aria-label="หมวดตั้งค่าระบบ">', layoutStart);
 const navEnd = source.indexOf('</nav>', navStart);
 const mount = '  mount(layout());';
 if (overviewStart < 0 || peopleStart <= overviewStart || layoutStart <= peopleStart ||
     navStart <= layoutStart || navEnd <= navStart || source.split(mount).length !== 2) {
  console.warn('RD_CARE_ADMIN_CENTER_ANCHOR_CHANGED');
  return source;
 }

 const layout = [
  ' const layout=()=>{',
  '  return `<section class="rd-settings rd-admin-center-page">',
  '   ${tab===\'overview\'?centerSummary():\'\'}',
  '   <nav class="rd-settings-tabs rd-admin-center-nav${tab===\'overview\'?\'\':\' rd-admin-center-nav--subpage\'}" aria-label="ศูนย์บริหารระบบ 4 หมวด">',
  '    ${centerNav()}',
  '   </nav>'
 ].join('\n');
 const patched = source.slice(0, overviewStart) + HELPERS + ' function overview(){return centerOverview();}\n' +
  source.slice(peopleStart, layoutStart) + layout + source.slice(navEnd + '</nav>'.length);
 return patched.replace(mount, mount + '\n  centerBind();') + '\n' + MARK + '\n';
}

function patchCss(input) {
 const source = String(input);
 return source.includes(CSS_MARK) ? source : source + '\n' + CSS_MARK + '\n' + CSS;
}

function patch(name, source) {
 if (name === 'admin-settings.js') return patchJs(source);
 if (name === 'admin-settings.css') return patchCss(source);
 return String(source);
}

module.exports = {MARK, CSS_MARK, patch, patchJs, patchCss};
