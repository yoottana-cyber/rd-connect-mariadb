'use strict';
// In-memory adapter, original portal archive remains byte-for-byte unchanged.
const MARK='RD_CARE_PORTAL_PUSH_HISTORY_V1',tick=String.fromCharCode(96);
const HELPERS="\n const eventLabels={attendance_daily:'เช็กชื่อรายวัน',attendance_reminder:'เตือนเช็กชื่อ',truancy:'หนีเรียน',late:'มาสาย',behavior:'พฤติกรรม',score:'คะแนน',message:'ข้อความโรงเรียน'};\n const deliveryLabels={queued:'รอส่ง',processing:'กำลังส่ง',sent:'ผู้ให้บริการตอบรับคำขอ',failed:'ไม่สำเร็จ'};\n function notificationHistoryMarkup(){\n  if(!state.notificationHistoryAvailable)return '<section class=\"rd-portal-card\" role=\"status\"><h2>ประวัติแจ้งเตือน</h2>ยังไม่สามารถโหลดข้อมูลได้</section>';\n  const items=state.notifications||[];\n  return '<section class=\"rd-portal-card\"><h2>ประวัติข้อความแจ้งเตือนในบัญชีนี้</h2><p class=\"rd-portal-help\">แสดง 50 รายการล่าสุดของบัญชี ไม่ได้กรองตามนักเรียนที่เลือก ผู้ให้บริการตอบรับไม่ได้แปลว่าโทรศัพท์แสดงแจ้งเตือน</p>'+\n   (items.length?items.map(x=>'<article class=\"rd-portal-notice\"><strong>'+esc(eventLabels[x.event_key]||'แจ้งเตือน')+'</strong> • '+esc(String(x.created_at||'').slice(0,19).replace('T',' '))+\n   '<p>'+esc(x.title||'')+'</p><p>'+esc(x.body||'')+'</p><small>'+esc(deliveryLabels[x.state]||'รอตรวจสอบ')+'</small></article>').join(''):'<p>ยังไม่มีข้อความแจ้งเตือน</p>')+'</section>';\n }\n function notificationSettingsMarkup(){\n  const saved=new Map((state.notificationPreferences||[]).map(x=>[x.event_key,Number(x.enabled)!==0]));\n  return '<section class=\"rd-portal-card\"><h2>🔔 เปิด–ปิด Push รายประเภท</h2><p class=\"rd-portal-help\">สวิตช์นี้ควบคุมการรับของบัญชีนี้ ไม่ได้ขออนุญาตจากอุปกรณ์ ต้องกดเปิดรับ Push แยกต่างหาก</p>'+\n   (state.notificationPreferencesAvailable?Object.entries(eventLabels).map(([key,label])=>\n    '<label class=\"rd-portal-record-field\"><input type=\"checkbox\" data-portal-notice-pref=\"'+esc(key)+'\" '+(saved.get(key)!==false?'checked':'')+'> '+esc(label)+'</label>').join(''):\n    '<p role=\"status\">ยังโหลดตัวเลือกไม่ได้ กรุณาเชื่อมต่อใหม่</p>')+'</section>';\n }\n";
const BINDING="  bindDateFilters();\n  root.querySelectorAll('[data-portal-notice-pref]').forEach(input=>input.addEventListener('change',async()=>{\n   const enabled=input.checked,key=input.dataset.portalNoticePref;\n   input.disabled=true;\n   try{\n    await call('/api/notification-preferences',{method:'POST',body:{event_key:key,enabled}});\n    const p=(state.notificationPreferences||[]).find(x=>x.event_key===key);\n    if(p)p.enabled=enabled?1:0;else state.notificationPreferences.push({event_key:key,enabled:enabled?1:0});\n    message((enabled?'เปิด':'ปิด')+' Push '+eventLabels[key]+' ของบัญชีนี้แล้ว');\n   }catch(error){input.checked=!enabled;message(error.message,true)}\n   finally{if(input.isConnected)input.disabled=false}\n  }));\n  root.querySelectorAll";
function patch(source){
 const original=String(source);if(original.includes(MARK))return original;
 let s=original;
 function one(a,b){if(s.split(a).length!==2)throw Error('layout variant: '+a.slice(0,65));s=s.replace(a,b)}
 try{
  one('records:null,truancy:[],from:', 'records:null,truancy:[],notifications:[],notificationHistoryAvailable:false,notificationPreferences:[],notificationPreferencesAvailable:false,from:');
  one("'behaviorHistory','late','messages','account'];","'behaviorHistory','alerts','late','messages','account'];");
  one("['behaviorHistory','⭐','คะแนน'],['late','◷','มาสาย'],['messages','✉','ข้อความ'],['account','☷','บัญชี']","['behaviorHistory','⭐','คะแนน'],['alerts','🔔','แจ้งเตือน'],['late','◷','มาสาย'],['messages','✉','ข้อความ'],['account','☷','บัญชี']");
  one('state.account=null;state.children=[];state.records=null;', 'state.account=null;state.children=[];state.records=null;state.notifications=[];state.notificationPreferences=[];state.notificationHistoryAvailable=false;state.notificationPreferencesAvailable=false;');
  one("state.token='';state.account=null;state.records=null;state.children=[];", "state.token='';state.account=null;state.records=null;state.notifications=[];state.notificationPreferences=[];state.notificationHistoryAvailable=false;state.notificationPreferencesAvailable=false;state.children=[];");
  one('const [records,notices,inbox]=await Promise.all([','const [records,notices,inbox,accountNotices,accountPrefs]=await Promise.all([');
  // LIVE compatibility already turns inbox failures into an explicit
  // load_error. Preserve that behavior while attaching account notifications.
  const inboxPlain="state.account?.role==='student'?call('/api/portal/messages'):Promise.resolve({items:[],unread:0})";
  const inboxGraceful="state.account?.role==='student'?call('/api/portal/messages').catch(error=>({items:[],unread:0,load_error:String(error?.message||'ไม่สามารถโหลดกล่องข้อความได้')})):Promise.resolve({items:[],unread:0})";
  const inboxAnchor=s.includes(inboxGraceful)?inboxGraceful:inboxPlain;
  one(inboxAnchor,inboxAnchor+",\n    call('/api/notifications').catch(()=>({items:[],unavailable:true})),\n    call('/api/notification-preferences').catch(()=>({items:[],unavailable:true}))");
  one('state.messages=inbox.items||[];state.messageUnread=Number(inbox.unread)||0;','state.messages=inbox.items||[];state.messageUnread=Number(inbox.unread)||0;\n   state.notifications=accountNotices.items||[];state.notificationHistoryAvailable=!accountNotices.unavailable;\n   state.notificationPreferences=accountPrefs.items||[];state.notificationPreferencesAvailable=!accountPrefs.unavailable;');
  one(' function renderDashboard(){',HELPERS+' function renderDashboard(){');
  one('    <section class="rd-portal-card rd-portal-notice-guide"><h2>การแจ้งเตือน Push</h2>','    ${notificationHistoryMarkup()}\n    <section class="rd-portal-card rd-portal-notice-guide"><h2>การแจ้งเตือน Push</h2>');
  one("['status','สถานะ']],x=>statusLabel(x.status))}\n      <p class=\"rd-portal-help\">ข้อมูลจากการบันทึกของโรงเรียน", "['warning_number','เตือนครั้งที่'],['points_applied','คะแนนที่หัก'],['status','สถานะ']],x=>statusLabel(x.status))}\n      <p class=\"rd-portal-help\">ข้อมูลจากการบันทึกของโรงเรียน");
  const old="   ${!guardian?studentMessagePanel({items:state.messages,unread:state.messageUnread,focusId:state.messageFocusId}):''}";
  const newPanel="   ${!guardian?"+tick+"<section class='rd-portal-panel' data-portal-panel='alerts'><div class='rd-portal-page-title'><h1>หนีเรียนและการแจ้งเตือน</h1></div><section class='rd-portal-card'><h2>คำเตือนและการหักคะแนนหนีเรียน</h2>${table(r?.truancy,[['school_date','วันที่'],['period','คาบ'],['subject','วิชา'],['warning_number','ครั้งที่'],['points_applied','คะแนนที่หัก']])}</section>${notificationHistoryMarkup()}</section>"+tick+":''}\n"+old;
  one(old,newPanel);
  const before='    ${r?'+tick+'<section class="rd-portal-card"><div class="rd-portal-section-heading"><div>';
  one(before,'    ${notificationSettingsMarkup()}\n'+before);
  // A warning does not have a score entry: show 0, not a negative amount.
  // A charged incident is a deduction even when its warning_number is 3+.
  one("score_label:e.score_type==='adjustment'?'ปรับพฤติกรรม':Number(e.warning_no)>0?'ตักเตือนครั้งที่ '+e.warning_no:'ความผิด'})),",
   "score_label:e.score_type==='adjustment'?'ปรับพฤติกรรม':(e.source==='truancy'?'หนีเรียน • ':'')+(e.is_warning?('เตือนครั้งที่ '+Number(e.warning_no)+' / '+Number(e.warning_limit||2)):('หักคะแนน (ครั้งที่ '+(Number(e.warning_no)||'ไม่ระบุ')+')')),"+
   "score_view:e.score_type==='adjustment'?('+'+Number(e.points)):Number(e.points)>0?('-'+Number(e.points)):'0'})),");
  one("['record_date','วันที่'],['score_label','ประเภท'],['points','คะแนน'],['reason','รายละเอียด']",
   "['record_date','วันที่'],['score_label','ประเภท'],['score_view','คะแนน'],['reason','รายละเอียด']");
  one('  bindDateFilters();\n  root.querySelectorAll',BINDING);
  return s+'\n/* '+MARK+' */';
 }catch(error){console.warn('RD_CARE_PORTAL_PUSH_LAYOUT_VARIANT',error.message);return original}
}
module.exports={patch,MARK};
