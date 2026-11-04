'use strict';
// Presentation-only cleanup for the live RD CONNECT site. This never touches
// the original 108-file UI bundle on disk and never changes auth/SQL APIs.
// Preserve honest errors for unsupported actions and feature-specific rules.

function replaceAll(source,pairs){
 let output=source;
 for(const [before,after] of pairs)output=output.split(before).join(after);
 return output;
}
const apiMessages=[
 ["เมนูนี้อยู่ระหว่างเชื่อมต่อกับ MariaDB ในระบบทดสอบ จึงยังไม่สามารถบันทึกหรือโหลดข้อมูลส่วนนี้ได้",
  "เมนูนี้ยังไม่เปิดให้ใช้งาน กรุณาติดต่อผู้ดูแลระบบ"],
 ["ระบบทดสอบยังไม่รองรับทะเบียนนักเรียนย้อนหลัง กรุณาเลือกวันที่ปัจจุบัน",
  "ยังไม่รองรับทะเบียนนักเรียนย้อนหลัง กรุณาเลือกวันที่ปัจจุบัน"],
 ["ข้อมูลภาพรวมย้อนหลังยังไม่พร้อมในระบบทดสอบ","ยังไม่รองรับข้อมูลภาพรวมย้อนหลัง"],
 ["ระบบทดสอบยังไม่ได้เปิดการบันทึกเช็กชื่อรายวัน ให้ผู้ดูแลเปิด RD_LEGACY_DAILY_WRITE_LAB=1 ก่อน",
  "ยังไม่สามารถบันทึกเช็กชื่อรายวันได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยกเลิกการบันทึกเช็กชื่อในระบบทดสอบ","ยกเลิกการบันทึกเช็กชื่อ"],
 ["การบันทึกเช็กชื่อรายคาบใน LAB ยังปิดอยู่ กรุณาเปิด RD_LEGACY_PERIOD_WRITE_LAB=1 หลังสำรองข้อมูล",
  "ยังไม่สามารถบันทึกเช็กชื่อรายคาบได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยังไม่ได้ติดตั้งตารางบันทึกการสอนใน MariaDB กรุณาให้ผู้ดูแลสำรองข้อมูลและติดตั้ง db/002_period_teaching_notes_lab.sql ก่อน",
  "ยังไม่สามารถบันทึกรายละเอียดการสอนได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยกเลิกการบันทึกเช็กชื่อรายคาบใน LAB","ยกเลิกการบันทึกเช็กชื่อรายคาบ"],
 ["กรุณาเข้าสู่ระบบด้วยบัญชีครูใน LAB","กรุณาเข้าสู่ระบบด้วยบัญชีครู"],
 ["ยังไม่ได้เปิดให้เพิ่มตารางสอนใน LAB กรุณาตั้ง RD_LEGACY_TIMETABLE_WRITE_LAB=1 แล้ว Restart แอป LAB",
  "ยังไม่สามารถเพิ่มตารางสอนได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยังไม่ได้เปิดการแก้ไขข้อมูลผู้ดูแลระบบใน MariaDB กรุณาเปิด RD_LEGACY_ADMIN_WRITE_LAB=1 หลังสำรองข้อมูลแล้ว",
  "ยังไม่สามารถแก้ไขข้อมูลผู้ใช้งานได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["การบันทึกคะแนนพฤติกรรมและคะแนนความดีใน LAB ยังปิดอยู่ กรุณาเปิด RD_LEGACY_SCORE_WRITE_LAB=1 หลังสำรองข้อมูลแล้ว",
  "ยังไม่สามารถบันทึกคะแนนได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยังไม่ได้ติดตั้งตารางเสริมคะแนนใน MariaDB กรุณาสำรองฐานและติดตั้ง db/003_score_bulk_lab.sql ก่อน",
  "ยังไม่สามารถบันทึกคะแนนได้ เนื่องจากข้อมูลเกณฑ์หรือระบบคะแนนยังไม่พร้อม กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยกเลิกการบันทึกคะแนนใน LAB","ยกเลิกการบันทึกคะแนน"],
 ["ระบบปรับพฤติกรรมยังไม่ติดตั้งตาราง 004_adjustment_lab.sql ใน MariaDB LAB",
  "ยังไม่สามารถบันทึกการปรับพฤติกรรมได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยังไม่ได้เปิดการบันทึกปรับพฤติกรรมใน LAB กรุณาตั้ง RD_LEGACY_ADJUST_WRITE_LAB=1 หลังสำรองข้อมูล",
  "ยังไม่สามารถบันทึกการปรับพฤติกรรมได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["การจัดการเกณฑ์คะแนนส่วนนี้ยังปิดอยู่ กรุณาเปิดสวิตช์ LAB ที่เกี่ยวข้องหลังสำรองข้อมูล",
  "ยังไม่สามารถจัดการเกณฑ์คะแนนได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยกเลิกการบันทึกปรับพฤติกรรม LAB","ยกเลิกการบันทึกปรับพฤติกรรม"],
 ["LAB เท่านั้น: ",""],
 ["LAB: ยืนยันบันทึก","ยืนยันบันทึก"],
 ["ลงฐานข้อมูลทดสอบ MariaDB","ลงฐานข้อมูล MariaDB"],
 ["ระหว่างทดสอบจะยังไม่ส่ง Push","ขณะนี้ยังไม่ส่ง Push"],
 ["ไม่มีการส่ง Push ในระบบทดสอบ","ขณะนี้ยังไม่มีการส่ง Push"],
 ["ระบบทดสอบ","ระบบ"],
 ["ใน LAB?","หรือไม่?"],
 ["ใน LAB หรือไม่?","หรือไม่?"]
];
const policyMessages=[
 ["// Approved school score criteria editor. Loaded only in the MariaDB LAB UI.",
  "// Approved school score criteria editor for RD CONNECT."],
 ["จัดการเกณฑ์คะแนน (MariaDB LAB)","จัดการเกณฑ์คะแนน"],
 ["LAB ไม่ส่ง Push และไม่ลบ/แก้คะแนนย้อนหลังเมื่อระงับเกณฑ์",
  "การระงับเกณฑ์ไม่มีผลต่อประวัติคะแนนที่บันทึกไปแล้ว"],
 ["ยังไม่ติดตั้งตารางเสริม กรุณาสำรองข้อมูลแล้วติดตั้ง SQL ตามคู่มือ",
  "ยังไม่เปิดใช้งานเกณฑ์ส่วนนี้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ระบบอยู่ในโหมดอ่านอย่างเดียว กรุณาให้ผู้ดูแลเปิดสวิตช์การบันทึกใน LAB เมื่อพร้อมทดสอบ",
  "ยังไม่เปิดใช้งานการเพิ่มเกณฑ์ กรุณาติดต่อผู้ดูแลระบบ"],
 [" ใน LAB?","?"],
 ["ใน LAB หรือไม่?","หรือไม่?"]
];
function cleanLiveUi(name,source){
 let text=String(source);
 if(name==='compat-preview.js')return replaceAll(text,apiMessages);
 if(name==='score-policy-lab.js')return replaceAll(text,policyMessages);
 if(name==='app.js'){
  // Remove the 5-room pilot preflight panel; never fake an import action.
  // The live school's real all-room importer remains separately accessible.
  const scraps=[
   "import {createPilotImportPreflight} from './pilot-import-preflight.js';",
   "const pilotImportPreflight=createPilotImportPreflight({rooms:()=>state.rooms});",
   '<div id="pilotImportHolder"></div>',
   "pilotImportPreflight.render($('#pilotImportHolder'));"
  ];
  for(const item of scraps)text=text.replace(item,'');
  text=replaceAll(text,[
   ["API จัดการนักเรียนยังไม่พร้อมใน Worker ที่เผยแพร่อยู่ (ต้อง Deploy Worker เวอร์ชันใหม่ก่อน)",
    "ไม่สามารถโหลดข้อมูลนักเรียนได้ กรุณาลองใหม่หรือติดต่อผู้ดูแลระบบ"],
   ["ยังไม่สามารถเปิดเมนูปรับพฤติกรรม (LAB)","ยังไม่สามารถเปิดเมนูปรับพฤติกรรม"],
   ["ยังไม่สามารถเปิดจัดการเกณฑ์คะแนน (LAB)","ยังไม่สามารถเปิดเมนูจัดการเกณฑ์คะแนน"],
   ["โปรดตรวจสอบไฟล์ score-policy-lab.js แล้วลองอีกครั้ง","กรุณาลองอีกครั้งหรือติดต่อผู้ดูแลระบบ"],
   ["นักเรียนตัวอย่าง","ชื่อนักเรียน"],
   ['name="student_no" required maxlength="40" value="${esc(edit.student_no)}"',
    'name="student_no" readonly required maxlength="40" value="${esc(edit.student_no)}"'],
   ["บัญชีและสิทธิ์ผู้ปกครองจะถูกยกเลิก แต่โรงเรียนจะเก็บประวัติเช็กชื่อและคะแนนเดิมไว้",
    "นักเรียนจะถูกนำออกจากทะเบียนที่ใช้งาน แต่โรงเรียนจะเก็บประวัติเช็กชื่อและคะแนนเดิมไว้"],
   ['data-delete-student="${s.id}">ลบข้อมูล</button>',
    'data-delete-student="${s.id}">นำออกจากทะเบียน</button>'],
   ["feedback.textContent=response.items.length?'พบ ${response.items.length} รายการ (แสดงสูงสุด 20 รายการ)'",
    "feedback.textContent=response.items.length?`พบ ${response.items.length} รายการ (แสดงสูงสุด 20 รายการ)`"]
  ]);
  return text;
 }
 if(name==='student-affairs.js'){
  // The first live release enables real attendance monitoring and
  // advisor/grade-head maintenance. Do not pretend that Push/Cron/holidays
  // are active: remove their controls until that module has a real backend.
  text=replaceAll(text,[
   ["api('/api/affairs/closed-days'),","Promise.resolve({items:[]}),"],
   ["api('/api/affairs/reminder-status').catch(()=>null)","Promise.resolve(null)"],
   ["const settings=result.setting,days=String(settings.weekdays||'1,2,3,4,5').split(',').map(Number);",
    "const settings={auto_enabled:false,reminder_time:'08:00',weekdays:'1,2,3,4,5'},days=[1,2,3,4,5];"],
   ["แสดงห้องที่มีนักเรียน • การส่งแจ้งเตือนด้วยตนเองจำกัด 1 ครั้งต่อห้องต่อวัน",
    "แสดงสถานะจริงจากการเช็กชื่อรายวัน • ห้องที่ยังไม่ครบสามารถติดตามกับครูที่ปรึกษา"]
  ]);
  const start=text.indexOf('   <section class="card stack"><div><h3>ตั้งค่าเตือนอัตโนมัติ</h3>');
  const end=text.indexOf('   <section class="card stack"><div class="row between"><div><h3>ติดตามรายห้องเรียน</h3>',start);
  if(start<0||end<=start)throw Error('affairs_live_attendance_markup_changed');
  return replaceAll(text.slice(0,start)+text.slice(end),[["${criteria.markup(kind)}",""],["api('/api/affairs/behavior/rules'),","api('/api/affairs/behavior/conduct-policy'),"],["<form id=\"affairsRuleForm\" class=\"stack\">","<form id=\"affairsRuleForm\" class=\"stack\" ${isGood||isAdjustment?'hidden':''}>"],["<h3>${title}</h3>","<h3>${title}</h3>${isGood||isAdjustment?'<p class=\"muted\">จัดการเกณฑ์หมวดนี้ที่เมนูจัดการเกณฑ์คะแนน</p>':'<p class=\"muted\">กติกาการตักเตือน: เล็กน้อยเตือน 2 ครั้ง ปานกลางเตือน 1 ครั้ง ร้ายแรงและร้ายแรงมากหักตั้งแต่ครั้งแรก</p>'}"],["if(target)target.innerHTML=criteriaTableMarkup(items,{\n    mode:kind,query:state.ruleQuery,category:state.ruleCategory,\n    pageSize:state.rulePageSize,page:state.rulePage});","if(target){target.innerHTML=criteriaTableMarkup(items,{\n     mode:kind,query:state.ruleQuery,category:state.ruleCategory,\n     pageSize:state.rulePageSize,page:state.rulePage});\n     if(isGood||isAdjustment)target.querySelectorAll('[data-affairs-rule-edit],[data-affairs-rule-delete]').forEach(button=>button.remove());}"]]);
 }
 if(name==='affairs-attendance-table.js'){
  // Manual/automatic reminders are not wired in this release. Present
  // real attendance counts without any misleading clickable Push action.
  return replaceAll(text,[
   ['   <td class="rd-att-action-cell">${action}${pushStatus||\'\'}</td>',''],
   ['<th scope="col">การแจ้งเตือน</th>',''],
   ['<th scope="col">ทั้งหมด</th><th scope="col">เช็กแล้ว</th>',
    '<th scope="col">ทั้งหมด</th><th scope="col">เช็กแล้ว</th><th scope="col">สถานะรายวัน</th>'],
   ['   <td class="rd-att-num">${checked}</td>',
    '   <td class="rd-att-num">${checked}</td>\n   <td class="rd-att-status-counts">มา ${safeCount(row.present)} · ขาด ${safeCount(row.absent)} · ลา ${safeCount(row.leave)} · สาย ${safeCount(row.late)}</td>']
  ]);
 }
 if(name==='portal-ui.js'){
  return replaceAll(text,[
   ["เปิดใช้งานและส่ง Push ทดสอบได้ในแท็บบัญชี หากมีเหตุการณ์ ระบบจะแจ้งประเภทและเปิดรายละเอียดที่เกี่ยวข้องหลังเข้าสู่ระบบ",
    "การตั้งค่าการแจ้งเตือนสามารถจัดการได้ในแท็บบัญชี"],
   ["การทดสอบไม่สร้างประวัติการเข้าเรียน",""],
   ["Push ทดสอบไม่สร้างรายการนักเรียน",""]
  ]);
 }
 if(name==='unified-import.js'){
  // Keep the RAR source intact. Patch only the served live import interface:
  // student_no is the student identity; roll_no is not a uniqueness key.
  return replaceAll(text,[
   ["const labels=new Set(rooms.map(r=>r.label)),ids=new Set(),names=new Set(),rolls=new Set();",
    "const labels=new Set(rooms.map(r=>r.label)),ids=new Set(),names=new Set();"],
   ["   const rollkey=values.classroom+':'+values.roll_no;",""],
   ["else if(ids.has(key)||(!rosterOnly&&names.has(uname))||rolls.has(rollkey))message='ข้อมูลซ้ำในไฟล์ (รหัสนักเรียน / Username / เลขที่ในห้อง)';",
    "else if(ids.has(key)||(!rosterOnly&&names.has(uname)))message='ข้อมูลซ้ำในไฟล์ (เลขประจำตัวนักเรียน / Username)';"],
   ["if(!message){ids.add(key);if(uname&&!rosterOnly)names.add(uname);rolls.add(rollkey)}",
    "if(!message){ids.add(key);if(uname&&!rosterOnly)names.add(uname)}"],
   ["ตรวจสอบการเชื่อมต่อ Worker/D1","ตรวจสอบการเชื่อมต่อฐานข้อมูล"],
   ["Worker/D1 พร้อมนำเข้า • จำกัดการบันทึกทีละ 1 คน",
    "ฐานข้อมูลพร้อมนำเข้า"],
   ["เลือกไฟล์ได้ทั้งโรงเรียน (เช่น 1,750 คน) ระบบแบ่งตรวจครั้งละ 25 คน และบันทึกทีละคน เพื่อลดข้อผิดพลาด Cloudflare D1 โดยแยกธุรกรรม หากแถวใดผิดพลาดจะข้ามเฉพาะแถวนั้น ไม่ยกเลิกรายการอื่น และแสดงจำนวนเพิ่ม/อัปเดต/ข้าม",
    "เลือกไฟล์รายชื่อนักเรียนทั้งโรงเรียนได้ ระบบประมวลผลเป็นชุดและแสดงผลเพิ่ม อัปเดต และรายการที่ต้องตรวจสอบ"],
   ["มีการประมวลผลรหัสผ่านซึ่งอาจเกินข้อจำกัด CPU ของ MariaDB",
    "ระบบจะสร้างหรืออัปเดตบัญชีนักเรียนที่ระบุ"],
   ["ข้อมูลเดิมจาก Worker","ข้อมูลเดิมจากระบบ"],
   ["Worker","MariaDB"],
   ["D1","MariaDB"]
  ]);
 }
 if(name==='portal-roster-import.js'||name==='student-file-jobs.js'){
  // Keep existing 501/error behavior for endpoints not implemented in MariaDB.
  return replaceAll(text,[
   ["Cloudflare Pages","ระบบ"],
   ["Worker Logs","บันทึกข้อผิดพลาดของระบบ"],
   ["Worker","ระบบ"],
   ["D1","ฐานข้อมูล"]
  ]);
 }
 if(name==='guardian-push.js'){
  return replaceAll(text,[["Cloudflare Worker ยังตั้งค่ากุญแจ VAPID ไม่ครบ",
   "ระบบแจ้งเตือนยังไม่พร้อมใช้งาน"]]);
 }
 return text;
}
const liveCss=css=>css+"\n/* User-facing live UI: remove preflight and diagnostic-only controls. */\n"+
 "#pilotImportHolder,#unifiedCheckApi,#rdPushDiagnostics,#studentPushTest,#guardianPushTest,"+
 "#studentPushTestStatus,#guardianPushTestStatus{display:none!important}\n";
module.exports={cleanLiveUi,liveCss};
