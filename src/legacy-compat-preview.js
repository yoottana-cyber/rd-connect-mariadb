'use strict';
// LAB-only, opt-in bridge. Original presentation assets remain unchanged on disk.
// The legacy "token" is a NON-SECRET UI marker; authorization always uses the
// MariaDB HttpOnly cookie, checked by the existing server on every request.
(()=>{
 const script=document.currentScript;
 if(!script)return;
 const originalFetch=window.fetch.bind(window);
 const prefix=new URL('.',script.src).pathname;
 // Supports both the former /original-ui/ reference and the new main LAB URL.
 // The main app's legacy /api path equals the MariaDB API path; upstream uses
 // the captured native fetch, avoiding re-interception or recursion.
 if(!prefix.endsWith('/'))return;
 const appPrefix=prefix.endsWith('/original-ui/')
  ?prefix.slice(0,-'original-ui/'.length):prefix;
 const oldApi=prefix+'api/';
 const newApi=appPrefix+'api/';
 const dummyToken='0'.repeat(64);
 const asPortal=v=>['student','guardian'].includes(v?.role)?{id:v.id,username:v.username,display_name:v.display_name,role:v.role,must_change_password:false}:null;
 let csrf=null,staffId=null,staffRole=null;
 const todayBkk=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const writableDate=day=>{
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
  const stamp=Date.parse(day+'T00:00:00Z'),today=Date.parse(todayBkk()+'T00:00:00Z');
  return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===day&&
   today>=stamp&&(today-stamp)/86400000<=14;
 };
 const make=(status,data)=>new Response(JSON.stringify(data),{
  status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}
 });
 const reasons={
  invalid_adjustment_rule_form:'ข้อมูลเกณฑ์ปรับพฤติกรรมไม่ถูกต้อง กรุณาตรวจชื่อ คะแนน และสถานะเปิดใช้งาน',
  adjustment_rule_has_history:'เกณฑ์นี้มีประวัติการปรับคะแนนแล้ว จึงแก้ชื่อหรือคะแนนเดิมไม่ได้ ให้ปิดเกณฑ์เดิมและสร้างเกณฑ์ใหม่',
  legacy_api_not_yet_mapped:'เมนูนี้อยู่ระหว่างเชื่อมต่อกับ MariaDB ในระบบทดสอบ จึงยังไม่สามารถบันทึกหรือโหลดข้อมูลส่วนนี้ได้',
  historical_roster_not_supported_in_lab:'ระบบทดสอบยังไม่รองรับทะเบียนนักเรียนย้อนหลัง กรุณาเลือกวันที่ปัจจุบัน',
  historical_dashboard_not_supported_in_lab:'ข้อมูลภาพรวมย้อนหลังยังไม่พร้อมในระบบทดสอบ',
  staff_role_required:'หน้านี้สำหรับครูและบุคลากรเท่านั้น',
  lab_daily_write_disabled:'ระบบทดสอบยังไม่ได้เปิดการบันทึกเช็กชื่อรายวัน ให้ผู้ดูแลเปิด RD_LEGACY_DAILY_WRITE_LAB=1 ก่อน',
  invalid_lab_daily_attendance:'ข้อมูลเช็กชื่อไม่ถูกต้อง กรุณาโหลดรายชื่อใหม่ก่อนบันทึก',
  date_out_of_write_window:'แก้ไขเช็กชื่อย้อนหลังได้ไม่เกิน 14 วัน และไม่สามารถเลือกวันในอนาคตได้',
  stale_lab_daily_roster:'รายชื่อนักเรียนมีการเปลี่ยนแปลง กรุณาโหลดหน้าเช็กชื่อใหม่แล้วบันทึกอีกครั้ง',
  attendance_changed_reload:'ข้อมูลเช็กชื่อถูกแก้ไขจากบัญชีอื่นแล้ว ระบบไม่เขียนทับ กรุณาโหลดข้อมูลล่าสุดและตรวจสถานะใหม่ก่อนบันทึก',
  invalid_expected_attendance_status:'สถานะเดิมสำหรับตรวจสอบข้อมูลเช็กชื่อไม่ถูกต้อง กรุณาโหลดหน้านี้ใหม่',
  lab_daily_save_cancelled:'ยกเลิกการบันทึกเช็กชื่อในระบบทดสอบ',
  lab_period_write_disabled:'การบันทึกเช็กชื่อรายคาบใน LAB ยังปิดอยู่ กรุณาเปิด RD_LEGACY_PERIOD_WRITE_LAB=1 หลังสำรองข้อมูล',
  invalid_lab_period_attendance:'ข้อมูลเช็กชื่อรายคาบไม่ถูกต้อง กรุณาโหลดรายชื่อใหม่',
  invalid_lab_period_status:'สถานะรายคาบไม่ถูกต้อง',
  stale_lab_period_roster:'รายชื่อนักเรียนเปลี่ยนแล้ว กรุณาโหลดรายชื่อใหม่ก่อนบันทึกอีกครั้ง',
  daily_absent_truancy_conflict:'นักเรียนรายนี้บันทึกขาดเรียนรายวันแล้ว จึงไม่สามารถหักคะแนนหนีเรียนซ้ำในวันเดียวกัน',
  teaching_note_schema_not_installed:'ยังไม่ได้ติดตั้งตารางบันทึกการสอนใน MariaDB กรุณาให้ผู้ดูแลสำรองข้อมูลและติดตั้ง db/002_period_teaching_notes_lab.sql ก่อน',
  invalid_teaching_note:'บันทึกการสอนต้องเป็นข้อความไม่เกิน 2,000 ตัวอักษร',
  period_room_mismatch:'ห้องที่เลือกไม่ตรงกับห้องของวิชาในตารางสอน',
  lab_period_save_cancelled:'ยกเลิกการบันทึกเช็กชื่อรายคาบใน LAB',
  teacher_account_required:'เมนูจัดการตารางสอนสำหรับบัญชีครูผู้สอนหรือครูฝ่ายกิจการเท่านั้น กรุณาเข้าสู่ระบบด้วยบัญชีครูใน LAB',
  lab_timetable_write_disabled:'ยังไม่ได้เปิดให้เพิ่มตารางสอนใน LAB กรุณาตั้ง RD_LEGACY_TIMETABLE_WRITE_LAB=1 แล้ว Restart แอป LAB',
  timetable_conflict:'ตารางสอนซ้ำกับคาบที่มีอยู่แล้ว กรุณาเปลี่ยนวัน คาบ หรือห้องเรียน',
  timetable_changed_reload:'ตารางสอนนี้ถูกแก้ไขจากอีกหน้าจอแล้ว ไม่ได้เขียนทับ กรุณาโหลดรายการล่าสุดก่อนแก้ไขหรือลบ',
  invalid_expected_timetable:'ข้อมูลตารางสอนเดิมไม่ครบ กรุณาโหลดหน้าตารางสอนใหม่',
  grade_head_changed_reload:'หัวหน้าระดับถูกแก้ไขจากบัญชีอื่นแล้ว ระบบไม่เขียนทับ กรุณาโหลดรายชื่อใหม่ก่อนบันทึก',
  timetable_has_attendance_history:'ไม่สามารถแก้ไขหรือลบตารางสอนที่เคยมีประวัติเช็กชื่อแล้วได้',
  not_owner:'แก้ไขและลบได้เฉพาะตารางสอนที่ครูสร้างเป็นเจ้าของเท่านั้น',
  invalid_lab_timetable_input:'ข้อมูลตารางสอนไม่ถูกต้อง กรุณาตรวจสอบห้อง วัน คาบ และชื่อวิชา',
  lab_admin_write_disabled:'ยังไม่ได้เปิดการแก้ไขข้อมูลผู้ดูแลระบบใน MariaDB กรุณาเปิด RD_LEGACY_ADMIN_WRITE_LAB=1 หลังสำรองข้อมูลแล้ว',
  lab_score_write_disabled:'การบันทึกคะแนนพฤติกรรมและคะแนนความดีใน LAB ยังปิดอยู่ กรุณาเปิด RD_LEGACY_SCORE_WRITE_LAB=1 หลังสำรองข้อมูลแล้ว',
  score_schema_not_installed:'ยังไม่ได้ติดตั้งตารางเสริมคะแนนใน MariaDB กรุณาสำรองฐานและติดตั้ง db/003_score_bulk_lab.sql ก่อน',
  score_request_id_conflict:'รหัสคำขอเคยถูกใช้บันทึกข้อมูลที่ต่างกันแล้ว กรุณาโหลดหน้าใหม่ก่อนส่งรายการ',
  score_rule_not_found:'ไม่พบเกณฑ์คะแนนที่เปิดใช้งาน กรุณาให้ฝ่ายกิจการตรวจสอบเกณฑ์',
  student_not_authorized:'ไม่สามารถบันทึกคะแนนให้นักเรียนที่อยู่นอกห้องที่ได้รับสิทธิ์',
  invalid_score_bulk:'ข้อมูลบันทึกคะแนนไม่ครบ กรุณาตรวจสอบรายชื่อและเกณฑ์',
  invalid_score_bulk_students:'เลือกนักเรียนสำหรับบันทึกได้สูงสุด 200 คนต่อครั้ง',
  duplicate_score_student:'มีรายชื่อนักเรียนซ้ำ กรุณาเลือกใหม่',
  invalid_score_request_id:'รหัสคำขอไม่ถูกต้อง กรุณาโหลดหน้าใหม่',
  invalid_score_rule:'รหัสเกณฑ์คะแนนไม่ถูกต้อง',
  invalid_score_reason:'รายละเอียดคะแนนต้องไม่เกิน 255 ตัวอักษร และต้องไม่มีเครื่องหมายพิเศษหรือขึ้นบรรทัดใหม่',
  affairs_only:'ความผิดร้ายแรง/ร้ายแรงมากสามารถบันทึกได้เฉพาะฝ่ายกิจการหรือผู้ดูแลระบบ',
  affairs_case_schema_not_installed:'ยังไม่ได้ติดตั้งตารางภาคทัณฑ์/ทัณฑ์บนใน MariaDB ให้ผู้ดูแลติดตั้ง db/006_affairs_cases_live.sql ก่อน',
  invalid_affairs_case:'ข้อมูลมาตรการไม่ถูกต้อง กรุณาตรวจสอบฟอร์ม',
  invalid_case_measure:'กรุณาเลือกภาคทัณฑ์หรือทัณฑ์บน',
  invalid_case_date:'วันที่ไม่ถูกต้อง',
  future_case_date:'วันที่บันทึกต้องไม่เป็นวันในอนาคต',
  invalid_case_text:'รายละเอียดหรือหมายเหตุยาวเกินกำหนดหรือมีอักขระไม่รองรับ',
  invalid_guardian_ack_date:'วันรับทราบของผู้ปกครองต้องไม่ก่อนวันแจ้งผู้ปกครอง',
  invalid_case_request_id:'รหัสคำขอบันทึกมาตรการไม่ถูกต้อง',
  case_request_id_conflict:'คำขอนี้เคยบันทึกมาตรการที่มีข้อมูลต่างกันแล้ว กรุณาเปิดหน้าใหม่',
  invalid_case_review:'ข้อมูลการติดตามไม่ถูกต้อง',
  invalid_case_state:'สถานะมาตรการไม่ถูกต้อง',
  cancelled_case_closed:'มาตรการที่ยกเลิกแล้วไม่สามารถเปิดใช้งานซ้ำได้',
  case_cancellation_reason_required:'กรุณาระบุเหตุผลก่อนยกเลิกมาตรการ',
  affairs_case_not_found:'ไม่พบรายการมาตรการ กรุณาโหลดข้อมูลใหม่',
  invalid_report_period:'ช่วงวันที่รายงานไม่ถูกต้องหรือยาวเกิน 366 วัน',
  invalid_report_grade:'ระดับชั้นที่เลือกรายงานไม่ถูกต้อง',
  report_classroom_not_found:'ไม่พบห้องเรียนที่ใช้งานอยู่',
  report_classroom_grade_mismatch:'ระดับชั้นและห้องเรียนไม่ตรงกัน',
  affairs_report_too_large:'รายงานมีข้อมูลมากเกินกำหนด กรุณากรองระดับชั้นหรือห้องเรียน',
  report_trends_too_large:'ข้อมูลสถิติมีรายละเอียดมากเกินกำหนด กรุณาลดช่วงวันที่หรือกรองห้องเรียน',
  case_not_notifiable:'รายการนี้ถูกยกเลิกหรือนักเรียนไม่ได้อยู่ในทะเบียนที่ใช้งาน',
  invalid_case_notice_request:'รูปแบบการแจ้งครูที่ปรึกษาไม่ถูกต้อง',
  invalid_rule_or_warning_policy:'เกณฑ์เตือนไม่ตรงกับนโยบายโรงเรียน กรุณาให้ฝ่ายกิจการตรวจสอบ',
  invalid_conduct_rule:'กรุณาตรวจสอบข้อมูลเกณฑ์คะแนนพฤติกรรมให้ครบถ้วน',
  invalid_rule_category:'กรุณาเลือกระดับความผิดหนึ่งในสี่ระดับ',
  invalid_conduct_points:'คะแนนความผิดต้องเป็นจำนวนเต็มติดลบ',
  invalid_rule_active:'กรุณากำหนดสถานะเปิดใช้งานให้ถูกต้อง',
  conduct_rule_not_found:'ไม่พบเกณฑ์ความผิดที่เลือก กรุณาโหลดรายการใหม่',
  conduct_rule_in_use:'เกณฑ์นี้มีประวัติการบันทึกแล้ว หากต้องการเปลี่ยนระดับหรือคะแนน ให้พักเกณฑ์เดิมแล้วสร้างเกณฑ์ใหม่',
  automatic_rule_locked:'เกณฑ์นี้จัดการโดยระบบ ไม่สามารถแก้ไขหรือลบได้',
  conduct_policy_write_disabled:'ระบบยังไม่เปิดให้บันทึกเกณฑ์ความผิด กรุณาติดต่อผู้ดูแลระบบ',
  score_bulk_cancelled:'ยกเลิกการบันทึกคะแนนใน LAB',
  invalid_score_cancel_request:'คำขอยกเลิกคะแนนไม่ถูกต้อง',
  score_record_not_found:'ไม่พบรายการคะแนนที่ยังใช้งาน กรุณาโหลดประวัติใหม่',
  invalid_push_review:'กรุณาเลือกเหตุผลการตรวจสอบ Push ให้ถูกต้อง',
  push_job_no_longer_processing:'สถานะรายการ Push เปลี่ยนแล้ว กรุณาโหลดข้อมูลอีกครั้ง',
  push_receipt_schema_unavailable:'โครงสร้างตารางผลการส่ง Push ยังไม่พร้อม',
  push_review_receipt_schema_unavailable:'ตารางหลักฐานการส่ง Push ไม่พร้อม',
  push_review_review_age_unverified:'ยังไม่มีหลักฐานว่ารายการค้างเกิน 15 นาที กรุณารับเรื่องตรวจสอบก่อน',
  push_review_no_delivery_receipts:'ยังไม่มีหลักฐานการตอบรับจากผู้ให้บริการ ไม่สามารถยืนยันผลส่ง',
  push_review_provider_outcome_uncertain:'ยังมีการส่งที่ผลไม่แน่นอน ห้ามปิดหรือส่งซ้ำโดยอัตโนมัติ',
  push_review_receipt_recently_changed:'ผลการส่งเพิ่งเปลี่ยนแปลง กรุณาตรวจสอบอีกครั้งหลังข้อมูลนิ่ง',
  invalid_late_correction:'กรุณาเลือกสถานะการเข้าเรียนที่ถูกต้องและเหตุผลก่อนแก้ไข',
  late_record_not_found:'ไม่พบรายการมาสายที่ยังใช้งาน กรุณาโหลดรายการใหม่',
  late_attendance_already_changed:'ครูได้แก้สถานะเช็กชื่อรายวันนี้แล้ว กรุณาตรวจรายการเช็กชื่อโดยตรง ห้ามคืนค่าอัตโนมัติ',
  late_correction_score_conflict:'ไม่สามารถเปลี่ยนเป็นขาดเรียนได้ เนื่องจากการหักคะแนนหนีเรียนและการปรับพฤติกรรมไม่สอดคล้องกัน กรุณาตรวจคะแนนก่อน',
  invalid_late_statistics_range:'เลือกช่วงวันที่ย้อนหลังได้ไม่เกิน 367 วัน และต้องไม่เป็นวันที่ในอนาคต',
  invalid_late_statistics_query:'คำค้นหาสถิติการมาสายไม่ถูกต้อง',
  invalid_late_statistics_term:'ไม่พบภาคเรียนที่เลือก หรือภาคเรียนนี้ยังไม่เริ่ม กรุณาเลือกภาคเรียนใหม่',
  late_followup_schema_missing:'ยังไม่ได้เปิดใช้ทะเบียนติดตามนักเรียนมาสาย ให้แอดมินกดเปิดใช้งานก่อน',
  late_followup_schema_partial:'ตารางติดตามมาสายมีไม่ครบ กรุณาให้ผู้ดูแลตรวจโครงสร้างฐานข้อมูล',
  late_followup_schema_mismatch:'โครงสร้างทะเบียนติดตามไม่ตรงรุ่น ไม่อนุญาตให้เขียนทับ',
  late_followup_schema_incomplete:'ไม่สามารถสร้างตารางได้ เพราะพบตารางที่ติดตั้งไว้บางส่วน',
  late_followup_setup_incomplete:'ติดตั้งตารางติดตามไม่สำเร็จครบทั้งสองตาราง กรุณาให้แอดมินตรวจสอบก่อนทำต่อ',
  late_followup_setup_privilege_required:'บัญชี MariaDB ไม่มีสิทธิ์สร้างตาราง ให้แอดมินฐานข้อมูลติดตั้งไฟล์ db/008_late_followups_live.sql หลังสำรองข้อมูล',
  invalid_late_followup_request:'ข้อมูลติดตามมาสายไม่ถูกต้อง กรุณาตรวจสอบแบบฟอร์ม',
  invalid_late_followup_term:'ไม่พบภาคเรียนที่เลือก หรือยังไม่เริ่มภาคเรียน',
  invalid_late_followup_page:'หน้ารายการที่เลือกไม่ถูกต้อง',
  invalid_late_followup_date:'วันนัดหมายติดตามต้องไม่เกินหนึ่งปีจากวันนี้',
  invalid_late_followup_text:'ข้อความต้องไม่ว่างและยาวไม่เกินที่กำหนด',
  invalid_late_followup_category:'สาเหตุการมาสายไม่ถูกต้อง',
  invalid_late_followup_state:'สถานะติดตามไม่ถูกต้อง',
  invalid_late_followup_event_type:'ประเภทบันทึกติดตามไม่ถูกต้อง',
  late_followup_not_found:'ไม่พบบันทึกติดตามที่เลือก',
  late_followup_invalid_assignee:'ผู้รับผิดชอบต้องเป็นครูที่ปรึกษาปัจจุบันของนักเรียน',
  late_followup_already_exists:'นักเรียนคนนี้มีรายการติดตามในภาคเรียนนี้แล้ว กรุณาเปิดรายการเดิม',
  late_followup_changed_reload:'มีการแก้ไขข้อมูลจากอีกบัญชีแล้ว กรุณาโหลดรายการใหม่',
  invalid_late_statistics_threshold:'เกณฑ์มาสายบ่อยเลือกได้ 3, 5 หรือ 10 ครั้ง',
  invalid_late_statistics_page:'รายการหน้าที่เลือกไม่ถูกต้อง กรุณาเริ่มค้นหาใหม่',
  invalid_late_time:'กรุณาเลือกเวลามาสายและเหตุผลที่ถูกต้องก่อนบันทึก',
  late_time_changed_reload:'เวลามาสายได้รับการแก้ไขจากอีกบัญชีแล้ว กรุณาโหลดข้อมูลล่าสุด',
  late_time_before_cutoff:'เวลาที่เลือกยังไม่ถึงเวลาเริ่มมาสาย กรุณาแก้สถานะเป็น มา แทน',
  invalid_manual_late_change:'ข้อมูลแก้ไขมาสายที่ครูบันทึกไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง',
  manual_late_not_found:'ไม่พบรายการมาสายที่ครูบันทึก กรุณาโหลดข้อมูลล่าสุด',
  manual_late_changed_reload:'รายการเช็กชื่อรายวันนี้เปลี่ยนแปลงแล้ว กรุณาโหลดข้อมูลล่าสุดก่อนแก้ไข',
  late_qr_requires_qr_edit:'รายการนี้มาจากการสแกน QR กรุณาใช้ปุ่มแก้ไขรายการ QR เพื่อรักษาประวัติการลงชื่อ',

  attendance_score_conflict:'ไม่สามารถแก้ไขเช็กชื่อได้ เพราะจะทำให้ยอดคะแนนความผิดและคะแนนปรับพฤติกรรมขัดกัน กรุณาให้ฝ่ายกิจการตรวจสอบประวัติคะแนนก่อน',
  late_qr_requires_admin_correction:'รายการมาสายนี้ได้รับการยืนยันผ่าน QR แล้ว กรุณาให้ผู้ดูแลระบบแก้ไขผ่านเมนูลงชื่อมาสาย เพื่อรักษาประวัติและการแจ้งเตือนให้ถูกต้อง',
  score_cancel_not_owner:'ยกเลิกได้เฉพาะรายการที่คุณบันทึกเอง หรือให้ผู้ดูแลระบบดำเนินการ',
  system_score_cannot_cancel:'คะแนนหนีเรียนจากระบบต้องแก้ไขผ่านเมนูเช็กชื่อรายคาบ ไม่ใช่ลบคะแนนโดยตรง',
  score_incident_state_changed:'รายการพฤติกรรมมีการเปลี่ยนแปลง กรุณาโหลดประวัติใหม่',
  cancel_adjustment_first:'ไม่สามารถยกเลิกคะแนนความผิดนี้ได้ เพราะมีการปรับพฤติกรรมไปแล้ว กรุณาตรวจรายการปรับพฤติกรรมก่อน',
  adjustment_schema_not_installed:'ยังไม่มีตารางระบบคะแนน/ปรับพฤติกรรมที่จำเป็นใน MariaDB กรุณาตรวจตาราง 003 และ 004 ก่อนบันทึก',
  lab_adjust_write_disabled:'การบันทึกปรับพฤติกรรมยังถูกปิดในโหมดทดสอบ กรุณาตั้งค่า RD_LEGACY_ADJUST_WRITE_LAB=1 แล้ว Restart Node.js',
  lab_policy_write_disabled:'การจัดการเกณฑ์คะแนนส่วนนี้ยังปิดอยู่ กรุณาเปิดสวิตช์ LAB ที่เกี่ยวข้องหลังสำรองข้อมูล',
  invalid_adjustment_request:'ข้อมูลการปรับพฤติกรรมไม่ถูกต้อง กรุณาเลือกเกณฑ์ใหม่',
  invalid_adjustment_students:'การเลือกนักเรียนต้องมี 1–200 คนต่อครั้ง',
  duplicate_adjustment_student:'มีนักเรียนซ้ำในคำขอปรับพฤติกรรม',
  invalid_adjustment_request_id:'รหัสคำขอไม่ถูกต้อง กรุณาโหลดหน้าใหม่',
  adjustment_rule_not_found:'ไม่พบเกณฑ์ปรับพฤติกรรมที่เปิดใช้งาน',
  adjustment_exceeds_remaining_conduct:'คะแนนความผิดคงเหลือของนักเรียนบางคนไม่เพียงพอ ระบบยังไม่บันทึกรายการใด ๆ',
  invalid_adjustment_points:'คะแนนปรับพฤติกรรมต้องเป็นจำนวนเต็มมากกว่า 0',
  invalid_policy_state:'กรุณาเลือกสถานะเปิดใช้งานหรือระงับให้ถูกต้อง',
  policy_rule_not_found:'ไม่พบเกณฑ์คะแนนที่ต้องการเปลี่ยนสถานะ',
  adjustment_save_cancelled:'ยกเลิกการบันทึกปรับพฤติกรรม LAB',
  confirmation_username_mismatch:'Username ที่พิมพ์ยืนยันไม่ถูกต้อง',
  student_number_exists:'เลขประจำตัวนักเรียนนี้มีอยู่แล้ว กรุณาค้นหารายชื่อเดิมและกดแก้ไข',
  student_number_immutable:'ไม่สามารถเปลี่ยนเลขประจำตัวนักเรียนจากหน้าแก้ไขได้ กรุณาติดต่อผู้ดูแลทะเบียน',
  student_confirmation_mismatch:'เลขประจำตัวนักเรียนที่พิมพ์ยืนยันไม่ตรงกับรายการ',
  use_student_transfer:'กรุณาใช้เมนูย้ายห้องเพื่อรักษาประวัติการเรียน',
  invalid_advisor_import_batch:'ชุดนำเข้าครูที่ปรึกษาไม่ถูกต้อง',
  invalid_advisor_import_row:'ข้อมูลครูที่ปรึกษาบางแถวไม่ถูกต้อง',
  invalid_advisor_username:'Username ครูที่ปรึกษาไม่ถูกต้อง',
  invalid_advisor_password:'รหัสผ่านครูใหม่ไม่ถูกต้อง',
  advisor_username_name_conflict:'Username เดียวกันมีชื่อไม่ตรงกันในไฟล์',
  duplicate_advisor_in_classroom:'Username ซ้ำในห้องเดียวกัน',
  too_many_advisors_in_classroom:'แต่ละห้องมีครูที่ปรึกษาได้ไม่เกิน 2 คน',
  advisor_import_conflict:'ข้อมูลครูหรือห้องเรียนมีการเปลี่ยนแปลง กรุณาตรวจสอบไฟล์ใหม่ก่อนนำเข้า',

  student_transfer_schema_install_required:'ไม่สามารถสร้างตารางแผนย้ายห้องอัตโนมัติ กรุณาติดตั้ง db/011_student_transfer_plans_live.sql โดยผู้ดูแลฐานข้อมูล',
  invalid_transfer_plan:'ข้อมูลแผนย้ายห้องไม่ถูกต้อง กรุณาเลือกนักเรียน ห้อง และปีการศึกษาอีกครั้ง',
  invalid_transfer_term:'ปีการศึกษาหรือภาคเรียนไม่ถูกต้อง',
  invalid_transfer_execute:'กรุณาระบุเลขที่ห้องปลายทาง',
  invalid_transfer_roll:'เลขที่ปลายทางต้องเป็นจำนวนเต็มระหว่าง 1–200',
  transfer_student_inactive:'บัญชีนักเรียนอยู่ในสถานะพักข้อมูล ไม่สามารถย้ายห้องได้',
  transfer_same_room:'ห้องปลายทางต้องต่างจากห้องปัจจุบัน',
  transfer_target_room_not_found:'ห้องปลายทางไม่อยู่ในระบบหรือไม่ได้เปิดใช้งาน',
  transfer_plan_already_exists:'มีแผนย้ายห้องที่รอยืนยันของนักเรียนในภาคเรียนนี้แล้ว',
  transfer_plan_not_found:'ไม่พบแผนย้ายห้องที่เลือก',
  transfer_plan_already_processed:'แผนนี้ถูกดำเนินการหรือยกเลิกไปแล้ว กรุณาโหลดหน้าจอใหม่',
  transfer_plan_room_changed:'ห้องปัจจุบันเปลี่ยนจากวันที่บันทึกแผน กรุณาสร้างแผนใหม่',
  transfer_attendance_today:'วันนี้นักเรียนมีข้อมูลเช็กชื่อหรือมาสายแล้ว กรุณาย้ายก่อนเริ่มเช็กชื่อในวันถัดไป',
  transfer_roll_taken:'เลขที่นี้มีนักเรียนใช้อยู่ในห้องปลายทาง กรุณาเลือกเลขที่ใหม่',
  transfer_enrollment_inconsistent:'ประวัติการสังกัดห้องไม่ตรงกับห้องปัจจุบัน กรุณาตรวจสอบทะเบียนก่อนย้าย',
  transfer_enrollment_started_today:'นักเรียนเริ่มสังกัดห้องปัจจุบันวันนี้ เพื่อป้องกันประวัติทับซ้อนกรุณาย้ายในวันถัดไป',
  invalid_student_request:'ข้อมูลนักเรียนไม่ถูกต้อง กรุณาตรวจสอบช่องกรอก',
  personnel_import_write_disabled:'ศูนย์นำเข้าบุคลากรยังไม่ได้เปิดสิทธิ์บันทึกข้อมูลใน MariaDB',
  personnel_profile_schema_install_required:'ฐานข้อมูลยังไม่มีตาราง personnel_profiles กรุณาติดตั้ง db/010_personnel_profiles_live.sql ด้วยผู้ดูแลฐานข้อมูล',
  personnel_profile_changed_reload:'ข้อมูลทะเบียนบุคลากรถูกเปลี่ยนจากหน้าจออื่น กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก',
  personnel_revision_required:'เวอร์ชันข้อมูลบุคลากรไม่ถูกต้อง กรุณาโหลดหน้าแก้ไขใหม่',
  personnel_username_exists:'ชื่อผู้ใช้นี้มีอยู่แล้ว กรุณาเลือกชื่อใหม่',
  personnel_account_requires_teacher_or_staff:'เพิ่มบัญชีให้เฉพาะครูและฝ่ายกิจการได้ เจ้าหน้าที่ทั่วไป/ผู้บริหารเก็บเป็นทะเบียนบุคลากรในศูนย์นำเข้า',
  personnel_national_id_required:'โปรดกรอกเลขบัตรประชาชน 13 หลัก',
  personnel_password_minimum:'รหัสผ่านบัญชีใหม่ยังสั้นเกินไป',
  personnel_import_conflict:'ข้อมูลบุคลากรเปลี่ยนแปลงหรือมี Username ซ้ำ กรุณาตรวจสอบใหม่ก่อนบันทึก',
  password_minimum_8:'รหัสผ่านสำหรับบัญชีใหม่ใน MariaDB ต้องมีอย่างน้อย 8 ตัวอักษร',
  invalid_timetable:'เลือกวัน คาบเดี่ยวหรือคาบคู่ที่ต่อเนื่องกัน คาบ 1–10 ให้ถูกต้อง',
  invalid_classroom:'ไม่พบห้องเรียนที่เปิดใช้งาน โปรดเลือกห้องเรียนใหม่',
  invalid_portal_role:'บัญชีที่ใช้ไม่ตรงกับประเภทผู้เข้าใช้งาน',
  session_not_remembered:'การเข้าสู่ระบบครั้งนี้ไม่ได้เลือกจดจำอุปกรณ์ กรุณาเข้าสู่ระบบใหม่เมื่อเซสชันหมดอายุ',
  room_inventory_too_large:'รายการห้องเรียนมากเกินกำหนด กรุณาติดต่อผู้ดูแลระบบ',
  invalid_timetable_record:'ตารางสอนบางรายการมีข้อมูลคาบหรือวันไม่ถูกต้อง กรุณาตรวจสอบข้อมูลต้นทาง',
  invalid_term_query:'ตัวกรองปีการศึกษา ภาคเรียน หรือห้องเรียนไม่ถูกต้อง',
  invalid_term_year:'ปีการศึกษาไม่ถูกต้อง (พ.ศ. 2500–2700)',
  invalid_term_semester:'ภาคเรียนต้องเป็น 1 หรือ 2',
  invalid_term_room:'ห้องเรียนที่เลือกไม่ถูกต้อง',
  invalid_term_capture_confirmation:'กรุณายืนยันบันทึกชุดข้อมูลอ้างอิงให้ถูกต้อง',
  term_snapshot_not_found:'ยังไม่มีข้อมูลอ้างอิงของภาคเรียนนี้',
  term_snapshot_schema_not_installed:'ยังไม่ได้ติดตั้งตารางสำหรับบันทึกภาคเรียน กรุณาติดตั้ง db/007_term_snapshots_live.sql ก่อน',
  term_snapshot_current_term_only:'บันทึกข้อมูลย้อนหลังไม่ได้ กรุณาเลือกปีและภาคเรียนปัจจุบัน',
  term_snapshot_already_exists:'ภาคเรียนนี้มีชุดข้อมูลอ้างอิงแล้ว ไม่สามารถเขียนทับได้',
  term_snapshot_too_large:'ข้อมูลอ้างอิงมีขนาดเกินกำหนด ไม่ได้บันทึกบางส่วน',
  term_snapshot_empty_source:'ยังไม่มีข้อมูลทะเบียนนักเรียนและห้องเรียนปัจจุบัน ระบบไม่สร้างชุดข้อมูลว่าง',
  term_snapshot_integrity_failed:'ข้อมูลอ้างอิงตรวจสอบความถูกต้องไม่ผ่าน โปรดแจ้งผู้ดูแลระบบ',
  invalid_subscription:'ข้อมูลสมัครรับแจ้งเตือนของอุปกรณ์ไม่ถูกต้อง กรุณาลองเปิดรับใหม่',
  invalid_push_endpoint:'ที่อยู่การแจ้งเตือนของอุปกรณ์ไม่ถูกต้อง',
  invalid_subscription_keys:'ข้อมูลกุญแจการแจ้งเตือนของอุปกรณ์ไม่ครบ กรุณาสมัครใหม่',
  push_vapid_not_ready:'เซิร์ฟเวอร์ยังไม่ได้กำหนดกุญแจ VAPID ที่ใช้งานได้',
  push_account_required:'กรุณาเข้าสู่ระบบด้วยบัญชีของตนเองก่อนตั้งค่า Push',
  invalid_push_policy_request:'ประเภทหรือสถานะการแจ้งเตือนกลางไม่ถูกต้อง',
  invalid_push_policy_key:'ไม่พบประเภทการแจ้งเตือนนี้ในระบบ MariaDB',
  invalid_school_settings:'ข้อมูลการตั้งค่าโรงเรียนไม่ครบหรือมีช่องที่ไม่ถูกต้อง',
  invalid_school_name:'กรุณาระบุชื่อโรงเรียน 2–100 ตัวอักษร',
  invalid_school_time:'รูปแบบเวลาเรียนไม่ถูกต้อง',
  late_cutoff_before_school_start:'เวลาเริ่มมาสายต้องไม่ก่อนเวลาเริ่มเรียน',
  invalid_semester_date_range:'วันเปิดและปิดภาคเรียนไม่ถูกต้อง',
  invalid_school_lunch:'เวลาพักกลางวันไม่ถูกต้อง',
  invalid_period_duration:'เลือกระยะเวลาคาบ 40, 45 หรือ 50 นาที',
  school_period_exceeds_day:'ตารางเวลาเรียนเกินช่วงเวลาหนึ่งวัน',
  invalid_portal_request:'ข้อมูลคำขอจัดการบัญชีไม่ถูกต้อง',
  invalid_portal_username:'Username ใช้ได้เฉพาะอักษรอังกฤษตัวเล็ก ตัวเลข จุด ขีดกลาง และขีดล่าง',
  invalid_portal_password:'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร และไม่ใช้เลขบัตรประชาชน',
  portal_username_exists:'Username นี้มีผู้ใช้แล้ว',
  portal_student_account_exists:'นักเรียนคนนี้มีบัญชีอยู่แล้ว',
  portal_student_username_conflict:'บัญชีนักเรียนเดิมมี Username ต่างจากไฟล์ ให้แก้ไขข้อมูลก่อนนำเข้า',
  portal_student_not_found:'ไม่พบนักเรียนที่เปิดใช้งานในทะเบียน',
  portal_account_not_found:'ไม่พบบัญชีนักเรียนหรือผู้ปกครอง',
  guardian_identity_confirmation_required:'ต้องยืนยันการตรวจสอบตัวตนและความสัมพันธ์ผู้ปกครองก่อน',
  portal_link_target_not_found:'ไม่พบผู้ปกครองหรือนักเรียนที่เปิดใช้งาน',
  portal_link_not_found:'ไม่พบความสัมพันธ์ที่ต้องการเพิกถอน',
  portal_username_confirmation_mismatch:'Username ยืนยันการนำบัญชีออกไม่ตรงกัน',
  student_new_password_required:'บัญชีนักเรียนใหม่ในไฟล์นำเข้าต้องกำหนดรหัสผ่าน 8 ตัวอักษรขึ้นไป',
  guardian_new_password_required:'บัญชีผู้ปกครองใหม่ในไฟล์นำเข้าต้องกำหนดรหัสผ่าน 8 ตัวอักษรขึ้นไป',
  invalid_portal_import:'ข้อมูลไฟล์นำเข้าบัญชีไม่ถูกต้อง',
  invalid_portal_role:'ประเภทบัญชีไม่ถูกต้อง',
  invalid_portal_page:'หมายเลขหน้าไม่ถูกต้อง',
  invalid_portal_limit:'จำนวนแถวต่อหน้าไม่ถูกต้อง',
  invalid_portal_search:'คำค้นหายาวเกินกำหนด',
  invalid_portal_status:'สถานะบัญชีไม่ถูกต้อง',
  student_messages_schema_not_installed:'ยังไม่ได้ติดตั้งตารางข้อความนักเรียน กรุณาสำรองฐานและติดตั้ง db/008_student_messages_live.sql ก่อน',
  invalid_student_message:'รูปแบบข้อความไม่ถูกต้อง',
  invalid_message_subject:'หัวข้อความยาว 2–80 ตัวอักษร และต้องไม่มีอักขระพิเศษที่ไม่รองรับ',
  invalid_message_body:'รายละเอียดต้องมีความยาว 5–500 ตัวอักษร',
  invalid_message_request_id:'ไม่สามารถสร้างรหัสคำขอข้อความได้ กรุณาโหลดหน้าใหม่',
  student_message_request_conflict:'พบคำขอส่งข้อความที่ซ้ำหรือข้อมูลไม่ตรงกัน',
  student_message_recipient_unavailable:'นักเรียนยังไม่มีบัญชีที่เปิดใช้งาน ไม่สามารถส่งข้อความได้',
  student_account_not_linked:'ยังไม่ได้เชื่อมบัญชีนักเรียนกับรายชื่อนี้ กรุณาจัดการที่เมนูบัญชีนักเรียน',
  student_account_inactive:'บัญชีนักเรียนถูกปิดใช้งาน กรุณาตรวจสอบที่เมนูบัญชีนักเรียน',
  student_account_wrong_role:'บัญชีที่เชื่อมอยู่ไม่ใช่บัญชีนักเรียน กรุณาให้ผู้ดูแลตรวจสอบความสัมพันธ์',
  student_inactive:'นักเรียนรายนี้ถูกปิดใช้งานในทะเบียน กรุณาตรวจสอบทะเบียนก่อนส่งข้อความ',
  student_message_not_found:'ไม่พบข้อความที่บัญชีนักเรียนนี้มีสิทธิ์อ่าน',
  student_only:'เมนูข้อความส่วนตัวนี้สำหรับนักเรียนเจ้าของบัญชีเท่านั้น',
  affairs_only:'การส่งข้อความถึงนักเรียนสำหรับฝ่ายกิจการนักเรียนและผู้ดูแลระบบเท่านั้น',
  invalid_late_qr:'กรุณาสแกน QR ลงชื่อมาสายถาวรของโรงเรียนอีกครั้ง',
  late_reason_not_persisted:'ระบบยังไม่รองรับการเก็บสาเหตุที่มาสายใน MariaDB กรุณาลบข้อความสาเหตุแล้วกดยืนยัน',
  late_already_recorded:'วันนี้นักเรียนลงชื่อมาสายแล้ว ไม่สามารถลงชื่อซ้ำได้',
  late_gate_not_open:'ยังไม่ถึงเวลาเปิดลงชื่อมาสาย กรุณาตรวจเวลาที่โรงเรียนกำหนด',
  student_account_missing:'บัญชีนักเรียนนี้ยังไม่ได้เชื่อมกับทะเบียนนักเรียน กรุณาให้ผู้ดูแลระบบเชื่อมบัญชีกับเลขประจำตัวนักเรียนก่อนลงชื่อ',
  late_already_recorded:'วันนี้มีรายการมาสายแล้ว หรือครูแก้ไขสถานะการเข้าเรียนไปแล้ว กรุณาให้ครูเวรตรวจสอบ',
  late_queue_too_large:'รายการมาสายมากเกินไป กรุณากรองช่วงวันที่',
  advisor_room_required:'บัญชีนี้ไม่ได้เป็นครูที่ปรึกษาของห้องเรียนที่เลือก',
  advisor_alert_list_too_large:'รายการรอตรวจสอบมีจำนวนมากเกินไป กรุณาติดต่อผู้ดูแลระบบ',
  advisor_truancy_list_too_large:'ประวัติหนีเรียนมีจำนวนมากเกินไป กรุณาติดต่อผู้ดูแลระบบ',
  advisor_alert_no_longer_pending:'รายการนี้มีการเปลี่ยนแปลงหรือไม่มีรายการให้ตรวจสอบแล้ว กรุณาโหลดข้อมูลใหม่',
  advisor_alert_already_reviewed:'รายการนี้ได้รับการตรวจสอบแล้ว กรุณาโหลดข้อมูลใหม่',
  invalid_advisor_review:'กรุณาเลือกผลการตรวจสอบให้ถูกต้อง',
  timetable_not_found:'ไม่พบตารางสอนที่ต้องการแก้ไขหรือรายการถูกลบไปแล้ว'
 };
 const problem=(code,status=501)=>make(status,{ok:false,error:reasons[code]||code,error_code:code});
 const asStaff=(record)=>{
  const role=record?.role;
  if(!['admin','teacher','affairs'].includes(role))return null;
  return {id:record.id,username:record.username,display_name:record.display_name,
   role:role==='affairs'?'staff':role,student_affairs:role==='affairs'?1:0};
 };
 async function upstream(route,method='GET',init={}){
  const headers=new Headers(init.headers||{});
  headers.delete('Authorization'); // Never forward old site's bearer secrets.
  headers.delete('X-RD-CSRF');
  headers.set('Accept','application/json');
  if(method==='POST'&&csrf)headers.set('X-RD-CSRF',csrf);
  return originalFetch(newApi+route,{
   ...init,method,headers,credentials:'same-origin',cache:'no-store'
  });
 }
 const issue=async(route,method,init,url)=>{
  // Opt-in face enrollment: pass only the three exact endpoints through the
  // legacy SPA bridge. Re-read the cookie-based session, verify Admin, and
  // refresh its CSRF token before any POST. Backend independently rechecks.
  if((method==='GET'&&['face-enrollment/status','face-enrollment/preview'].includes(route))||
     (method==='POST'&&['face-enrollment/register','face-enrollment/approve','face-enrollment/revoke'].includes(route))){
   const me=await upstream('me');
   if(!me.ok)return me;
   const body=await me.json().catch(()=>({}));
   const user=asStaff(body.account);
   if(user?.role!=='admin')return problem('face_enrollment_admin_required',403);
   csrf=body.csrf||null;
   if(method==='POST'&&!csrf)return problem('csrf_required',403);
   return upstream(route+(method==='GET'?url.search:''),method,init);
  }
  // Biometric descriptor APIs: Admin-only; forwarded with HttpOnly cookie and
  // CSRF for writes. Never forward legacy bearer tokens.
  if((method==='GET'&&route==='face-recognition/status')||
     (method==='POST'&&['face-recognition/reference','face-recognition/register-ready','face-recognition/enroll','face-recognition/match','face-recognition/match-batch','face-recognition/revoke'].includes(route))){
   const me=await upstream('me');
   if(!me.ok)return me;
   const data=await me.json().catch(()=>({}));
   const person=asStaff(data.account);
   if(person?.role!=='admin')return problem('face_recognition_admin_required',403);
   csrf=data.csrf||null;
   if(method==='POST'&&!csrf)return problem('csrf_required',403);
   return upstream(route+(method==='GET'?url.search:''),method,init);
  }
  // Face Pilot picker: forward only the existing authenticated student search GET.
  // MariaDB enforces the signed-in staff role and bounds every lookup; no writes.
  if(method==='GET'&&route==='legacy-preview/student-search')
   return upstream('legacy-preview/student-search'+url.search,'GET',{signal:init.signal});
  // Restore the original PWA's sliding 30-day remembered sessions.
  // Server validates remembered-session age before extending its cookie.
  if(method==='POST'&&['auth/keep-alive','portal/auth/keep-alive'].includes(route)){
   const portal=route.startsWith('portal/');
   const check=await upstream(portal?'portal/auth/me':'me');
   if(!check.ok)return check;
   const data=await check.json();
   if(portal?!asPortal(data.account):!asStaff(data.account))
    return problem(portal?'invalid_portal_role':'staff_role_required',403);
   csrf=data.csrf||null;
   if(!csrf)return problem('csrf_required',403);
   const refreshed=await upstream(route,'POST',{
    headers:{'Content-Type':'application/json'},body:'{}'
   });
   if(!refreshed.ok){
    const e=await refreshed.clone().json().catch(()=>({}));
    if(e.error==='session_not_remembered')return problem(e.error,refreshed.status);
   }
   return refreshed;
  }

  if(method==='POST'&&route==='portal/auth/login'){
   let body={};
   try{body=JSON.parse(init.body||'{}')}catch{return problem('invalid_portal_login',400)}
   if(!['student','guardian'].includes(body.role))return problem('invalid_portal_role',400);
   const r=await upstream('portal/auth/login',method,init);
   if(!r.ok)return r;
   const payload=await r.json(),account=asPortal(payload.account);
   if(!account||account.role!==body.role)return problem('invalid_portal_role',403);
   csrf=payload.csrf||null;staffId=null;staffRole=null;
   return make(200,{account,token:dummyToken,expires_in:body.remember===true?2592000:28800});
  }
  if(method==='GET'&&route==='portal/auth/me'){
   const r=await upstream('portal/auth/me');
   if(!r.ok)return r;
   const payload=await r.json(),account=asPortal(payload.account);
   if(!account)return problem('invalid_portal_role',403);
   csrf=payload.csrf||null;staffId=null;staffRole=null;
   return make(200,{account});
  }
  if(method==='POST'&&['portal/auth/logout','portal/auth/change-password'].includes(route)){
   if(!csrf){
    const check=await upstream('portal/auth/me');
    if(!check.ok)return check;
    csrf=(await check.json()).csrf||null;
   }
   if(!csrf)return problem('csrf_required',403);
   const isLogout=route==='portal/auth/logout';
   const target=isLogout?'portal/auth/logout':'auth/change-password';
   const r=await upstream(target,'POST',{
    headers:{'Content-Type':'application/json'},body:isLogout?'{}':init.body
   });
   if(r.ok&&isLogout){csrf=null;staffId=null;staffRole=null}
   return r;
  }
  // Public permanent QR intent is not a login credential; the session
  // cookie + student role + CSRF still authorize every attendance write.
  if(method==='POST'&&route==='portal/late/qr'){
   // Invalid QR payloads fail without network access or session renewal.
   let body;try{body=JSON.parse(init.body||'{}')}catch{return problem('invalid_late_qr',400)}
   if(!body||body.token!=='gate'||typeof body.reason!=='string')
    return problem('invalid_late_qr',400);
   if(!csrf){
    const check=await upstream('portal/auth/me');
    if(!check.ok)return check;
    const value=await check.json();
    if(!asPortal(value.account)||value.account.role!=='student')
     return problem('invalid_portal_role',403);
    csrf=value.csrf||null;
   }
   if(!csrf)return problem('csrf_required',403);
   const res=await upstream('legacy-preview/late/qr','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
   if(!res.ok){
    const error=await res.clone().json().catch(()=>({}));
    if(['invalid_late_qr','late_reason_not_persisted','late_already_recorded',
      'late_gate_not_open'].includes(error.error))
     return problem(error.error,res.status);
   }
   return res;
  }
  if(method==='GET'&&['portal/children','portal/records','portal/truancy','portal/term-scores','portal/semester-summary','portal/student-dashboard/scopes','portal/student-dashboard/summary'].includes(route))
   return upstream(route+url.search);
  if(method==='POST'&&route==='auth/login'){
   // Only staff is supported in this LAB milestone; no portal impersonation.
   const r=await upstream('auth/login',method,init);
   if(!r.ok)return r;
   const v=await r.json();
   csrf=v.csrf||null;
   const user=asStaff(v.account);
   if(!user){
    if(csrf)await upstream('auth/logout','POST',{body:'{}',headers:{'Content-Type':'application/json'}}).catch(()=>{});
    csrf=null;
    return problem('staff_role_required',403);
   }
   staffId=user.id;staffRole=user.role;
   // Marker cannot authenticate to any endpoint, and carries no real secret.
   const remember=(()=>{try{return JSON.parse(init.body||'{}').remember===true}catch{return false}})();
   return make(200,{user,token:dummyToken,expires_in:remember?2592000:28800});
  }
  if(method==='GET'&&route==='auth/me'){
   const r=await upstream('me');
   if(!r.ok)return r;
   const v=await r.json();
   const user=asStaff(v.account);
   if(!user)return problem('staff_role_required',403);
   csrf=v.csrf||null;staffId=user.id;staffRole=user.role;
   return make(200,{user});
  }
  if(method==='POST'&&route==='auth/logout'){
   if(!csrf){
    const check=await upstream('me');
    if(!check.ok)return check;
    csrf=(await check.json()).csrf||null;
   }
   if(!csrf)return problem('csrf_required',403);
   const r=await upstream('auth/logout','POST',{body:'{}',headers:{'Content-Type':'application/json'}});
   if(r.ok){csrf=null;staffId=null;staffRole=null}
   return r;
  }
  if(method==='POST'&&(/^school-gate\/(report|reviews|resolve|lookup|manual-arrive|status|match|arrive|camera-status|camera-frame)$/.test(route)||/^daily-face\/(status|register|remove|match|camera-status|camera-frame)$/.test(route))){
   if(!csrf){
    const check=await upstream('me');if(!check.ok)return check;
    csrf=(await check.json()).csrf;
   }
   if(!csrf)return problem('csrf_required',403);
   return upstream(route,'POST',init);
  }
  if(method==='POST'&&route==='attendance/face-present'){
   let body;
   try{body=JSON.parse(init.body)}catch{return problem('invalid_lab_daily_attendance',400)}
   if(body?.date!==todayBkk()||![body.classroom_id,body.student_id].every(id=>/^[1-9]\d{0,9}$/.test(String(id))))
    return problem('invalid_lab_daily_attendance',400);
   if(!csrf){
    const check=await upstream('me');if(!check.ok)return check;
    const account=await check.json();if(!asStaff(account.account))return problem('staff_role_required',403);
    csrf=account.csrf;
   }
   if(!csrf)return problem('csrf_required',403);
   return upstream('attendance/daily','POST',{headers:{'Content-Type':'application/json'},
    body:JSON.stringify({school_date:body.date,classroom_id:body.classroom_id,
     entries:[{student_id:body.student_id,status:'present',expected_status:null}]})});
  }
  if(method==='POST'&&route==='attendance'){
   let body;
   try{body=JSON.parse(init.body)}catch{return problem('invalid_lab_daily_attendance',400)}
   if(body?.kind==='period'){
    const date=body.date||'',room=String(body.classroom_id||''),slot=String(body.timetable_id||'');
    if(!/^[1-9]\d{0,9}$/.test(room)||
       !/^[1-9]\d{0,9}$/.test(slot)||!Array.isArray(body.entries)||
       body.entries.length<1||body.entries.length>120)
     return problem('invalid_lab_period_attendance',400);
    if(!writableDate(date))return problem('date_out_of_write_window',400);
    if(Object.hasOwn(body,'teaching_note')&&
       (typeof body.teaching_note!=='string'||body.teaching_note.length>2000||
        body.teaching_note.includes('\0')))
     return problem('invalid_teaching_note',400);
    if(!csrf||!staffRole){
     const check=await upstream('me');
     if(!check.ok)return check;
     const account=await check.json(),teacher=asStaff(account.account);
     if(!teacher||!['teacher','staff'].includes(teacher.role))
      return problem('teacher_account_required',403);
     csrf=account.csrf||null;staffRole=teacher.role;staffId=teacher.id;
    }
    if(!['teacher','staff'].includes(staffRole))
     return problem('teacher_account_required',403);
    if(!csrf)return problem('csrf_required',403);
    const truancy=body.entries.filter(x=>x.status==='truancy').length;
    if(typeof window.confirm==='function'&&!window.confirm(
      'ยืนยันบันทึกเช็กชื่อรายคาบวันที่ '+date+' จำนวน '+body.entries.length+' คน'+
      (truancy?' รวมหนีเรียน '+truancy+' คน (เตือน 2 ครั้งแรกโดยไม่หักคะแนน และเริ่มหัก 10 คะแนนตั้งแต่ครั้งที่ 3)':'')+
      '\\nการแก้ไขย้อนหลังอาจเปลี่ยนคะแนนและสร้างการแจ้งเตือนแก้ไขตามการตั้งค่าระบบ ยืนยันหรือไม่?'
    ))return problem('lab_period_save_cancelled',409);
    const r=await upstream('legacy-preview/attendance/period','POST',{
     headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    });
    if(!r.ok){
     const e=await r.clone().json().catch(()=>({}));
     if(['lab_period_write_disabled','invalid_lab_period_attendance','invalid_lab_period_status',
       'stale_lab_period_roster','daily_absent_truancy_conflict','teaching_note_schema_not_installed','invalid_teaching_note',
       'period_room_mismatch','wrong_weekday','attendance_score_conflict','attendance_changed_reload','invalid_expected_attendance_status'].includes(e.error))
      return problem(e.error,r.status);
    }
    return r;
   }
   // Only a current daily or explicitly opted-in current period register is writable.
   if(body?.kind!=='daily'||body?.timetable_id!=null||
      !Array.isArray(body.entries)||
      !/^[1-9]\d{0,9}$/.test(String(body.classroom_id)))
    return problem('invalid_lab_daily_attendance',400);
   if(!writableDate(body.date))return problem('date_out_of_write_window',400);
   if(!csrf){
    const check=await upstream('me');
    if(!check.ok)return check;
    const account=await check.json();
    if(!asStaff(account.account))return problem('staff_role_required',403);
    csrf=account.csrf||null;
   }
   if(!csrf)return problem('csrf_required',403);
   // Explicit click confirmation; never send a write for other legacy modules.
   if(typeof window.confirm==='function'&&!window.confirm('ยืนยันบันทึกเช็กชื่อรายวันที่ '+body.date+' จำนวน '+body.entries.length+' คน? การแก้ไขย้อนหลังอาจเปลี่ยนรายการหนีเรียนและส่งการแจ้งเตือนแก้ไข'))
    return problem('lab_daily_save_cancelled',409);
   const r=await upstream('legacy-preview/attendance/daily','POST',{
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({kind:'daily',date:body.date,classroom_id:body.classroom_id,
     timetable_id:null,entries:body.entries})
   });
   if(!r.ok){
    const e=await r.clone().json().catch(()=>({}));
    if(['lab_daily_write_disabled','invalid_lab_daily_attendance','stale_lab_daily_roster','attendance_score_conflict','late_qr_requires_admin_correction','attendance_changed_reload','invalid_expected_attendance_status'].includes(e.error))
     return problem(e.error,r.status);
   }
   return r;
  }

  // Student-only private message inbox. Never substitute a guardian account.
  if(method==='GET'&&route==='portal/messages')
   return upstream('legacy-preview/portal/messages');
  const studentMessageRead=route.match(/^portal\/messages\/([1-9]\d*)\/read$/);
  if(method==='POST'&&studentMessageRead){
   const check=await upstream('portal/auth/me');if(!check.ok)return check;
   const info=await check.json(),account=asPortal(info.account);
   if(!account||account.role!=='student')return problem('student_only',403);
   csrf=info.csrf||null;
   if(!csrf)return problem('csrf_required',403);
   return upstream('legacy-preview/portal/messages/'+studentMessageRead[1]+'/read','POST',{
    headers:{'Content-Type':'application/json'},body:'{}'
   });
  }
  // Staff-only sent history; the server enforces sender ownership.
  if(method==='GET'&&route==='affairs/messages/sent')
   return upstream('legacy-preview/affairs/messages/sent');
  if(method==='GET'&&route==='affairs/messages/recipient-status')
   return upstream('legacy-preview/affairs/messages/recipient-status'+url.search);
  if(method==='POST'&&route==='affairs/messages/send'){
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user||!['admin','staff'].includes(user.role))return problem('affairs_only',403);
   csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   if(!csrf)return problem('csrf_required',403);
   let body;try{body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object')throw Error('invalid')}
   catch{return problem('invalid_student_message',400)}
   const response=await upstream('legacy-preview/affairs/messages/send','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
   if(!response.ok){
    const failure=await response.clone().json().catch(()=>({}));
    if(typeof failure.error==='string'&&Object.hasOwn(reasons,failure.error))
     return problem(failure.error,response.status);
   }
   return response;
  }
  // Original staff PWA and student/guardian Push settings use the same
  // account-scoped MariaDB registry. A registered device is not a delivered Push.
  // Deep links are resolved server-side against the signed-in account's
  // adviser assignment or student/guardian relationship; never trust URL ids.
  if(method==='GET'&&[
   'push/target','portal/push/target','portal/student-push/target'
  ].includes(route))
   return upstream('legacy-preview/'+route+url.search);
  const portalPush=route.match(/^portal\/(student-push|push)\/(config|status|subscribe|unsubscribe|test)$/);
  const staffPush=route.match(/^push\/(config|diagnostics|status|subscribe|unsubscribe|test)$/);
  if(portalPush||staffPush){
   const action=portalPush?portalPush[2]:staffPush[1];
   if(method==='GET'){
    if(action!=='config'&&action!=='diagnostics')return problem('method_not_allowed',405);
    if(portalPush&&action!=='config')return problem('method_not_allowed',405);
    return upstream('legacy-preview/push/'+action);
   }
   if(method!=='POST'||!['status','subscribe','unsubscribe','test'].includes(action))
    return problem('method_not_allowed',405);
   // Re-fetch identity on a write/status operation so a stale UI marker from
   // another portal login never registers a device to the wrong account.
   const check=await upstream(portalPush?'portal/auth/me':'me');
   if(!check.ok)return check;
   const info=await check.json();
   if(portalPush){
    const account=asPortal(info.account);
    if(!account||account.role!==(portalPush[1]==='student-push'?'student':'guardian'))
     return problem('invalid_portal_role',403);
   }else if(!asStaff(info.account))return problem('staff_role_required',403);
   csrf=info.csrf||null;
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object')throw Error()}
   catch{return problem('invalid_subscription',400)}
   return upstream('legacy-preview/push/'+action,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }
  // The original UI has no Admin Push review API. Forward only to the
  // authenticated, role-checked MariaDB handler with the active session CSRF.
  const adminPushReview=route.match(/^admin\/push\/review\/([1-9]\d*)\/(ack|finalize)$/);
  if((method==='GET'&&route==='admin/push/review')||
     (method==='POST'&&adminPushReview)){
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user||user.role!=='admin')return problem('admin_required',403);
   csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   if(method==='GET')return upstream('legacy-preview/admin/push/review');
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object'||
       Object.keys(body).join(',')!=='reason'||
       !(adminPushReview[2]==='ack'?
        ['checking_provider','checking_device','outcome_unknown'].includes(body.reason):
        body.reason==='receipts_verified'))throw Error('invalid');
   }catch{return problem('invalid_push_review',400)}
   return upstream('legacy-preview/admin/push/review/'+adminPushReview[1]+'/'+adminPushReview[2],
    'POST',{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  // Notification inbox is scoped by the MariaDB session, never by a
  // client-supplied recipient ID; teachers only see their own messages.
  if(method==='GET'&&route==='notifications')
   return upstream('notifications');
  // Schoolwide student-affairs case records, protected by the existing
  // HttpOnly session and same-origin CSRF. No links to student portal yet.
  if(method==='GET'&&route==='affairs/students')
   return upstream('legacy-preview/student-search?query='+
    encodeURIComponent(url.searchParams.get('query')||''));
  if(method==='GET'&&route==='affairs/cases')
   return upstream('legacy-preview/affairs/cases'+url.search);
  // Management summaries use the authenticated real MariaDB API.
  // Never translate them into general-purpose student/score endpoints.
  if(method==='GET'&&['executive/access','executive/overview','executive/viewers'].includes(route))
   return upstream('legacy-preview/'+route+url.search);
  if(method==='POST'&&route==='executive/grant'){
   if(!csrf||!staffRole){
    const check=await upstream('me');
    if(!check.ok)return check;
    const v=await check.json(),actor=asStaff(v.account);
    if(!actor)return problem('staff_role_required',403);
    csrf=v.csrf||null;staffRole=actor.role;staffId=actor.id;
   }
   if(staffRole!=='admin')return problem('admin_only',403);
   if(!csrf)return problem('csrf_required',403);
   return upstream('legacy-preview/executive/grant','POST',init);
  }
  if(method==='GET'&&route==='affairs/report')
   return upstream('legacy-preview/affairs/report'+url.search);
  if(method==='GET'&&route==='affairs/report/trends')
   return upstream('legacy-preview/affairs/report/trends'+url.search);
  if(method==='GET'&&route==='affairs/report/attendance')
   return upstream('legacy-preview/affairs/report/attendance'+url.search);
  if(method==='GET'&&route==='affairs/report/attendance/roster')
   return upstream('legacy-preview/affairs/report/attendance/roster'+url.search);
  const caseReview=route.match(/^affairs\/cases\/([1-9]\d*)\/review$/);
  const caseNotice=route.match(/^affairs\/cases\/([1-9]\d*)\/notify-advisors$/);
  if(method==='POST'&&(route==='affairs/cases'||caseReview||caseNotice)){
   if(!csrf||!staffRole){
    const check=await upstream('me');
    if(!check.ok)return check;
    const v=await check.json(),user=asStaff(v.account);
    if(!user)return problem('staff_role_required',403);
    csrf=v.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(!['admin','staff'].includes(staffRole))return problem('affairs_only',403);
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object')throw Error('invalid')}
   catch{return problem('invalid_affairs_case',400)}
   const target=caseReview?
    'legacy-preview/affairs/cases/'+caseReview[1]+'/review':
    caseNotice?'legacy-preview/affairs/cases/'+caseNotice[1]+'/notify-advisors':
    'legacy-preview/affairs/cases';
   return upstream(target,'POST',{
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body)
   });
  }
  // Original adviser and ordinary-absence review pages now use live rows.
  if(method==='GET'&&route==='alerts/count')
   return upstream('legacy-preview/advisor/alerts/count');
  if(method==='GET'&&route==='alerts')
   return upstream('legacy-preview/advisor/alerts'+url.search);
  if(method==='GET'&&route==='truancy/advisor')
   return upstream('legacy-preview/advisor/truancy');
  if(method==='GET'&&route==='truancy-report/count')
   return upstream('legacy-preview/truancy-report/count');
  if(method==='GET'&&route==='truancy-report/access')
   return upstream('legacy-preview/truancy-report/access');
  if(method==='GET'&&route==='truancy-report')
   return upstream('legacy-preview/truancy-report'+url.search);
  const advisorReview=route.match(/^alerts\/([1-9]\d*)\/review$/);
  if(method==='POST'&&advisorReview){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const value=await check.json(),user=asStaff(value.account);
    if(!user)return problem('staff_role_required',403);
    csrf=value.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(!csrf)return problem('csrf_required',403);
   let body;try{body=JSON.parse(init.body||'{}')}catch{return problem('invalid_advisor_review',400)}
   if(!body||Array.isArray(body)||Object.keys(body).length!==1||
      !['confirmed','resolved'].includes(body.state))return problem('invalid_advisor_review',400);
   return upstream('legacy-preview/advisor/alerts/'+advisorReview[1]+'/review','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }
  // Schoolwide student-affairs attendance and staff assignments.
  if(method==='GET'&&route==='late/qr/print')
   return upstream('legacy-preview/late/qr/print');
  if(method==='GET'&&route==='late/qr/queue')
   return upstream('legacy-preview/late/qr/queue'+url.search);
  if(method==='GET'&&route==='affairs/late-statistics')
   return upstream('legacy-preview/affairs/late-statistics'+url.search);
  if(method==='GET'&&route==='affairs/late-statistics/history')
   return upstream('legacy-preview/affairs/late-statistics/history'+url.search);
  // Private late-support case file: adviser teachers may view their own rooms
  // and append support notes, but only Affairs/Admin can create or change status.
  if(method==='GET'&&(route==='late-followups'||/^late-followups\/[1-9]\d*$/.test(route)))
   return upstream('legacy-preview/'+route+url.search);
  if(method==='POST'&&(route==='late-followups'||route==='late-followups/install'||
    /^late-followups\/[1-9]\d*\/(update|note)$/.test(route))){
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||typeof body!=='object'||Array.isArray(body))throw Error();
   }catch{return problem('invalid_late_followup_request',400)}
   const me=await upstream('me');if(!me.ok)return me;
   const data=await me.json(),user=asStaff(data.account);
   if(!user)return problem('staff_role_required',403);
   if(route==='late-followups/install'&&user.role!=='admin')return problem('admin_required',403);
   if((route==='late-followups'||route.endsWith('/update'))&&
      !['admin','staff'].includes(user.role))return problem('affairs_only',403);
   csrf=data.csrf||null;if(!csrf)return problem('csrf_required',403);
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  // Existing staff account and CSRF guard protect changes to teacher late marks.
  if(method==='POST'&&route==='affairs/late-statistics/manual'){
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||typeof body!=='object'||Array.isArray(body)||
       !['correct','cancel'].includes(body.action)||
       Object.keys(body).sort().join(',')!==(body.action==='correct'?
        'action,expected_recorded_by,expected_updated_at,id,reason,status':'action,expected_recorded_by,expected_updated_at,id,reason'))
     throw Error();
   }catch{return problem('invalid_manual_late_change',400)}
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user||!['admin','staff'].includes(user.role))return problem('affairs_only',403);
   csrf=data.csrf||null;if(!csrf)return problem('csrf_required',403);
   return upstream('legacy-preview/affairs/late-statistics/manual','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  // Safe QR arrival-time changes for the school-affairs role.
  const lateTime=route.match(/^late\/qr\/auto-([1-9]\d*)\/time$/);
  if(method==='POST'&&lateTime){
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||Object.keys(body).sort().join(',')!=='expected_time,reason,time'||
       !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(body.time))||
       !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(body.expected_time))||
       !['incorrect_time','school_review'].includes(body.reason))throw Error();
   }catch{return problem('invalid_late_time',400)}
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user||!['admin','staff'].includes(user.role))return problem('affairs_only',403);
   csrf=data.csrf||null;
   if(!csrf)return problem('csrf_required',403);
   return upstream('legacy-preview/late/qr/auto-'+lateTime[1]+'/time','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  // Backward-compatible duty delete: the original button posts "{}".
  // Status/reason corrections remain a separate reviewed backend action.
  const lateCorrection=route.match(/^late\/qr\/auto-([1-9]\d*)\/delete$/);
  if(method==='POST'&&lateCorrection){
   let body,action;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||typeof body!=='object'||Array.isArray(body))throw Error('bad');
    const fields=Object.keys(body).sort().join(',');
    if(fields==='')action='cancel';
    else if(fields==='reason,status'&&
       ['present','absent','leave'].includes(body.status)&&
       ['wrong_scan','incorrect_status','school_review'].includes(body.reason))
      action='correct';
    else throw Error('bad');
   }catch{return problem('invalid_late_correction',400)}
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user||!['admin','staff'].includes(user.role))return problem('affairs_only',403);
   csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   if(!csrf)return problem('csrf_required',403);
   return upstream('legacy-preview/late/qr/auto-'+lateCorrection[1]+'/'+action,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }
  // Admin-only QR cancellation. Never infer a previous attendance status.
  const lateCancel=route.match(/^late\/qr\/auto-([1-9]\d*)\/cancel$/);
  if(method==='POST'&&lateCancel){
   let body;try{
    body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||
      (Object.keys(body).length!==0&&
       !(Object.keys(body).length===1&&['wrong_scan','incorrect_status','school_review'].includes(body.reason))))throw Error('bad');
   }catch{return problem('invalid_late_cancel',400)}
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user||!['admin','staff'].includes(user.role))return problem('affairs_only',403);
   csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   if(!csrf)return problem('csrf_required',403);
   return upstream('legacy-preview/late/qr/auto-'+lateCancel[1]+'/cancel','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }
  if(method==='GET'&&route==='affairs/attendance')
   return upstream('legacy-preview/affairs/attendance'+url.search);
  if(method==='GET'&&route==='affairs/people')
   return upstream('legacy-preview/affairs/people');
  if(method==='GET'&&route==='affairs/reminder-status')
   return upstream('legacy-preview/affairs/reminder-status');
  if(method==='GET'&&route==='affairs/closed-days')
   return upstream('legacy-preview/affairs/closed-days');

  if(method==='POST'&&['affairs/remind','affairs/settings',
    'affairs/closed-days','affairs/closed-days/remove'].includes(route)){
   if(!csrf||!staffRole){
    const check=await upstream('me');
    if(!check.ok)return check;
    const data=await check.json(),user=asStaff(data.account);
    if(!user)return problem('staff_role_required',403);
    csrf=data.csrf||null;staffRole=user.role;staffId=user.id;
   }
   if(!['admin','staff'].includes(staffRole))return problem('affairs_only',403);
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object')throw Error('bad')}
   catch{return problem('invalid_json',400)}
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }
  if(method==='POST'&&['affairs/heads','affairs/advisor'].includes(route)){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const data=await check.json(),user=asStaff(data.account);
    if(!user)return problem('staff_role_required',403);
    csrf=data.csrf||null;staffRole=user.role;staffId=user.id;
   }
   if(!['admin','staff'].includes(staffRole))return problem('affairs_only',403);
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object')throw Error('invalid')}
   catch{return problem('invalid_json',400)}
   const response=await upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
   if(route==='affairs/heads'&&!response.ok){
    const error=await response.clone().json().catch(()=>({}));
    if(error.error==='grade_head_changed_reload')
     return problem('grade_head_changed_reload',409);
   }
   return response;
  }
  // Existing conduct and score features use their own permission gates.
  if(method==='GET'&&route==='affairs/behavior/monitor/summary')
   return upstream('legacy-preview/score-monitor');
  if(method==='GET'&&route==='affairs/behavior/monitor/history')
   return upstream('legacy-preview/score-history'+url.search);
  if(method==='GET'&&route==='affairs/behavior/students')
   return upstream('legacy-preview/student-search'+url.search);
  if(method==='GET'&&route==='affairs/behavior/rules')
   return upstream('legacy-preview/score/rules');
  // Original XLSX import: authenticate and forward only to a dedicated endpoint.
  if(method==='POST'&&[
   'affairs/behavior/rules/import/preview',
   'affairs/behavior/rules/import/commit'
  ].includes(route)){
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user||!['admin','staff'].includes(user.role))return problem('affairs_only',403);
   csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object')throw Error();
   }catch{return problem('invalid_criteria_import',400)}
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }
  if(method==='GET'&&route==='affairs/behavior/conduct-policy')
   return upstream('legacy-preview/score/conduct-policy');
  // Administration needs inactive rules as well so they can be reactivated.
  // The classroom adjustment picker still requests active rules only.
  if(method==='GET'&&route==='affairs/behavior/adjustment-rules')
   return upstream('legacy-preview/adjust/rules/all');
  // Manual school merit criteria editor; the old UI uses negative merit IDs.
  // Both changes and soft-suspension verify the current user and CSRF.
  if(method==='POST'&&['affairs/behavior/merit-rules',
    'affairs/behavior/merit-rules/delete'].includes(route)){
   const del=route.endsWith('/delete');
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object')throw Error();
    const keys=Object.keys(body);
    if(del){
     if(keys.length!==1||!Number.isSafeInteger(body.id)||body.id>=0)
      throw Error();
    }else if(keys.some(k=>!['id','name','category','points','active'].includes(k))||
      typeof body.name!=='string'||body.name.trim().length<2||
      body.name.length>120||/[<>\x00-\x1f]/.test(body.name)||
      body.category!=='good'||!Number.isSafeInteger(body.points)||
      body.points<1||body.points>100000||typeof body.active!=='boolean'||
      (Object.hasOwn(body,'id')&&(!Number.isSafeInteger(body.id)||body.id>=0)))
     throw Error();
   }catch{return problem('invalid_merit_rule_form',400)}
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user||!['admin','staff'].includes(user.role))return problem('affairs_only',403);
   csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   if(!csrf)return problem('csrf_required',403);
   const target=del?'legacy-preview/score/policy/merit/'+(-body.id)+'/state':
    'legacy-preview/score/merit-policy';
   return upstream(target,'POST',{headers:{'Content-Type':'application/json'},
    body:JSON.stringify(del?{active:false}:body)});
  }
  if(method==='POST'&&['affairs/behavior/rules','affairs/behavior/rules/delete'].includes(route)){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const d=await check.json(),user=asStaff(d.account);
    if(!user)return problem('staff_role_required',403);
    csrf=d.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(!['admin','staff'].includes(staffRole))return problem('affairs_only',403);
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object')throw Error('bad')}
   catch{return problem('invalid_conduct_rule',400)}
   const target=route.endsWith('/delete')?'legacy-preview/score/conduct-policy/delete':
     'legacy-preview/score/conduct-policy';
   return upstream(target,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  if(method==='POST'&&route==='affairs/behavior/record/bulk'){
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||typeof body!=='object'||Array.isArray(body))throw Error('bad');
   }catch{return problem('invalid_score_bulk',400)}
   if(!csrf||!staffRole){
    const check=await upstream('me');
    if(!check.ok)return check;
    const data=await check.json(),user=asStaff(data.account);
    if(!user)return problem('staff_role_required',403);
    csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(!['admin','teacher','staff'].includes(staffRole))return problem('staff_role_required',403);
   if(!csrf)return problem('csrf_required',403);
   const isMerit=Number(body.rule_id)<0;
   if(typeof window.confirm==='function'&&!window.confirm(
    'ยืนยันบันทึก'+(isMerit?'คะแนนความดี':'คะแนนพฤติกรรม')+
    ' นักเรียน '+(Array.isArray(body.student_ids)?body.student_ids.length:0)+' คนหรือไม่?'+
    '\nการแจ้งเตือนจะทำงานตามสิทธิ์ผู้รับและสถานะ Push ของโรงเรียน การบันทึกซ้ำด้วยรหัสคำขอเดิมจะไม่เพิ่มคะแนนหรือแจ้งเตือนซ้ำ'
   ))return problem('score_bulk_cancelled',409);
   const response=await upstream('legacy-preview/score/bulk','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
   if(!response.ok){
    const error=await response.clone().json().catch(()=>({}));
    if(['lab_score_write_disabled','score_schema_not_installed','score_request_id_conflict',
      'score_rule_not_found','student_not_authorized','invalid_score_bulk',
      'invalid_score_bulk_students','duplicate_score_student','invalid_score_request_id',
      'invalid_score_rule','invalid_score_reason','affairs_only','invalid_rule_or_warning_policy',
      'date_out_of_write_window'].includes(error.error))
     return problem(error.error,response.status);
   }
   return response;
  }

  // Exact-original adjustment page: preview is read-only; commit requires a
  // stable request UUID generated by the served UI to avoid double credits.
  if(method==='GET'&&route==='affairs/behavior/approved-adjustments')
   return upstream('legacy-preview/adjust/rules');
  if(method==='POST'&&['affairs/behavior/adjust/preview','affairs/behavior/adjust/bulk'].includes(route)){
   let body;
   try{body=JSON.parse(init.body||'{}');if(!body||typeof body!=='object'||Array.isArray(body))throw Error('invalid')}
   catch{return problem('invalid_adjustment_request',400)}
   if(!csrf||!staffRole){
    const check=await upstream('me');
    if(!check.ok)return check;
    const data=await check.json(),user=asStaff(data.account);
    if(!user)return problem('staff_role_required',403);
    csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(!['admin','teacher','staff'].includes(staffRole))return problem('staff_role_required',403);
   if(!csrf)return problem('csrf_required',403);
   const commit=route.endsWith('/bulk');
   if(commit&&typeof window.confirm==='function'&&!window.confirm(
    'LAB เท่านั้น: ยืนยันปรับคะแนนความผิดคงเหลือของนักเรียน '+
    (Array.isArray(body.student_ids)?body.student_ids.length:0)+
    ' คนหรือไม่?\nระบบจะไม่ส่ง Push และการส่งรหัสคำขอเดิมซ้ำจะไม่เพิ่มคะแนนอีก'
   ))return problem('adjustment_save_cancelled',409);
   const response=await upstream(commit?'legacy-preview/adjust/bulk':'legacy-preview/adjust/preview','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(!response.ok){
    const e=await response.clone().json().catch(()=>({}));
    if(['adjustment_schema_not_installed','lab_adjust_write_disabled',
      'invalid_adjustment_request','invalid_adjustment_students','duplicate_adjustment_student',
      'invalid_adjustment_request_id','adjustment_rule_not_found',
      'adjustment_exceeds_remaining_conduct','score_request_id_conflict','student_not_authorized',
      'invalid_score_reason','score_schema_not_installed'].includes(e.error))
     return problem(e.error,response.status);
   }
   return response;
  }

  // LAB policy maintenance is limited to administrators and student affairs.
  if(method==='GET'&&route==='affairs/behavior/policy'){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const d=await check.json(),user=asStaff(d.account);
    if(!user)return problem('staff_role_required',403);
    csrf=d.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(!['admin','staff'].includes(staffRole))return problem('forbidden',403);
   return upstream('legacy-preview/score/policy');
  }
  // Original Student Affairs rule form differs from the advanced rule-code API.
  // Require current credentials, validate all submitted fields and preserve
  // backend errors such as history-protected criteria.
  if(method==='POST'&&route==='affairs/behavior/adjustment-rules'){
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    const keys=Object.keys(body||{});
    if(!body||Array.isArray(body)||typeof body!=='object'||
       keys.some(k=>!['id','name','points','active'].includes(k))||
       typeof body.name!=='string'||!body.name.trim()||
       body.name.length>120||/[<>\\x00-\\x1f]/.test(body.name)||
       !Number.isSafeInteger(body.points)||body.points<1||body.points>50||
       typeof body.active!=='boolean'||
       (Object.hasOwn(body,'id')&&
        (!Number.isSafeInteger(body.id)||body.id<1)))throw Error('invalid');
   }catch{return problem('invalid_adjustment_rule_form',400)}
   const auth=await upstream('me');if(!auth.ok)return auth;
   const data=await auth.json(),user=asStaff(data.account);
   if(!user||!['admin','staff'].includes(user.role))return problem('affairs_only',403);
   csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   if(!csrf)return problem('csrf_required',403);
   const response=await upstream('legacy-preview/adjust/rules/original-form','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
   if(!response.ok){
    const error=await response.clone().json().catch(()=>({}));
    if(['invalid_adjustment_rule_form','invalid_adjustment_points',
      'adjustment_rule_has_history','adjustment_rule_not_found',
      'adjustment_schema_not_installed','lab_adjust_write_disabled'].includes(error.error))
     return problem(error.error,response.status);
   }
   return response;
  }
  // Original Student Affairs delete button must only suspend a rule.
  // Historical scores and adjustment awards remain untouched.
  if(method==='POST'&&route==='affairs/behavior/adjustment-rules/delete'){
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object'||
       Object.keys(body).length!==1||!Number.isSafeInteger(body.id)||body.id<1)
     throw Error('invalid_adjustment_rule_id');
   }catch{return problem('invalid_policy_state',400)}
   // Revalidate the current account rather than trusting a cached role.
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user||!['admin','staff'].includes(user.role))return problem('affairs_only',403);
   csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   if(!csrf)return problem('csrf_required',403);
   return upstream('legacy-preview/score/policy/adjustment/'+body.id+'/state','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify({active:false})
   });
  }
  const policyState=route.match(/^affairs\/behavior\/policy\/(merit|adjustment)\/([1-9]\d*)\/state$/);
  if(method==='POST'&&(route==='affairs/behavior/policy/merit'||
       route==='affairs/behavior/policy/adjustment'||policyState)){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const d=await check.json(),user=asStaff(d.account);
    if(!user)return problem('staff_role_required',403);
    csrf=d.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(!['admin','staff'].includes(staffRole))return problem('forbidden',403);
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{body=JSON.parse(init.body||'{}');if(!body||Array.isArray(body)||typeof body!=='object')throw Error('bad')}
   catch{return problem('invalid_policy_state',400)}
   const path=policyState?'legacy-preview/score/policy/'+policyState[1]+'/'+policyState[2]+'/state':
    route.endsWith('/merit')?'legacy-preview/score/merit-rules':'legacy-preview/adjust/rules';
   const response=await upstream(path,'POST',{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(!response.ok){
    const e=await response.clone().json().catch(()=>({}));
    if(['lab_policy_write_disabled','lab_adjust_write_disabled','lab_score_write_disabled',
      'adjustment_schema_not_installed','score_schema_not_installed',
      'invalid_policy_state','policy_rule_not_found','invalid_adjustment_points',
      'invalid_merit_points'].includes(e.error))
     return problem(e.error,response.status);
   }
   return response;
  }
  // Cancel only an authorized manually recorded score, retaining the ledger.
  const scoreDelete=route.match(/^behavior\/records\/([1-9]\d*)\/delete$/);
  if(method==='POST'&&scoreDelete){
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length)
     throw Error('bad');
   }catch{return problem('invalid_score_cancel_request',400)}
   const auth=await upstream('me');if(!auth.ok)return auth;
   const a=await auth.json(),user=asStaff(a.account);
   if(!user)return problem('staff_role_required',403);
   csrf=a.csrf||null;staffRole=user.role;staffId=user.id;
   if(!csrf)return problem('csrf_required',403);
   return upstream('legacy-preview/score/records/'+scoreDelete[1]+'/cancel','POST',{
    headers:{'Content-Type':'application/json'},body:'{}'
   });
  }
  if(method==='GET'&&route==='behavior')
   return upstream('legacy-preview/score-history'+url.search);
  // Original all-room XLSX/CSV importer: the old Worker endpoints now talk
  // to MariaDB, with existing admin session/CSRF and 20-row transactions.
  if(['admin/unified-import/health','admin/unified-import/preview','admin/unified-import/commit'].includes(route)){
   const expected=route.endsWith('/health')?'GET':'POST';
   if(method!==expected)return problem('method_not_allowed',405);
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const data=await check.json(),user=asStaff(data.account);
    if(!user)return problem('admin_required',403);
    csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(staffRole!=='admin')return problem('admin_required',403);
   if(method==='POST'&&!csrf)return problem('csrf_required',403);
   return upstream('legacy-import/'+route.split('/').at(-1),method,
    method==='POST'?{headers:{'Content-Type':'application/json'},body:init.body||'{}'}:{});
  }
  // Original advisor-file importer, same validated Admin cookie/CSRF as
  // the personnel importer. A teacher/guardian cannot assign classroom access.
  if(method==='POST'&&['admin/advisors/preview','admin/advisors/commit'].includes(route)){
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user||user.role!=='admin')return problem('admin_required',403);
   csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object'||
       !['skip','replace'].includes(body.existingMode)||
       !Array.isArray(body.advisors))throw Error('invalid');
   }catch{return problem('invalid_advisor_import_batch',400)}
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }
  // Full staff profile editor: the self route binds identity to the cookie.
  // The client never supplies a CSRF token; the bridge reads one from /api/me.
  const ownProfile=route==='personnel/profile/me';
  const adminProfile=route.match(/^admin\/personnel-profile\/([1-9]\d{0,17})$/);
  if((ownProfile||adminProfile)&&['GET','POST'].includes(method)){
   const check=await upstream('me');if(!check.ok)return check;
   const data=await check.json(),user=asStaff(data.account);
   if(!user)return problem('staff_role_required',403);
   csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   if(adminProfile&&user.role!=='admin')return problem('admin_required',403);
   if(method==='GET')return upstream('legacy-preview/'+route);
   if(!csrf)return problem('csrf_required',403);
   let parsed;
   try{
    parsed=JSON.parse(init.body||'{}');
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('invalid');
   }catch{return problem('invalid_personnel_account_request',400)}
   if(typeof parsed.revision!=='string'||!/^[a-f0-9]{64}$/.test(parsed.revision))
    return problem('personnel_revision_required',400);
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(parsed)
   });
  }
  // The existing Add Account form requests a detailed school personnel
  // identity; admin-only, cookie/CSRF-protected (never trust UI role labels).
  if(method==='GET'&&route==='admin/personnel-username'){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const data=await check.json(),account=asStaff(data.account);
    if(!account)return problem('admin_required',403);
    csrf=data.csrf||null;staffId=account.id;staffRole=account.role;
   }
   if(staffRole!=='admin')return problem('admin_required',403);
   return upstream('legacy-preview/admin/personnel-username?username='+
    encodeURIComponent(url.searchParams.get('username')||''));
  }
  if(method==='POST'&&route==='admin/personnel-create'){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const data=await check.json(),account=asStaff(data.account);
    if(!account)return problem('admin_required',403);
    csrf=data.csrf||null;staffId=account.id;staffRole=account.role;
   }
   if(staffRole!=='admin')return problem('admin_required',403);
   if(!csrf)return problem('csrf_required',403);
   let data;
   try{data=JSON.parse(init.body||'{}');
    // The old login_role field was removed from the Admin form. Work level
    // and primary duty are authoritative; the server validates both.
    if(!data||typeof data!=='object'||Array.isArray(data)||
      !['0','3','4','5'].includes(String(data.role))||
      (data.login_role!==undefined&&
       !['teacher','affairs'].includes(data.login_role)))throw Error('invalid');
   }catch{return problem('invalid_personnel_account_request',400)}
   return upstream('legacy-preview/admin/personnel-create','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
   });
  }
  // Personnel import was visible in the original Settings UI but had no
  // MariaDB mapping. Keep authorization on the real account/session/CSRF.
  if(method==='POST'&&['admin/personnel-import/preview',
   'admin/personnel-import/commit'].includes(route)){
   if(!csrf||!staffRole){
    const check=await upstream('me');
    if(!check.ok)return check;
    const data=await check.json(),account=asStaff(data.account);
    if(!account)return problem('admin_required',403);
    csrf=data.csrf||null;staffId=account.id;staffRole=account.role;
   }
   if(staffRole!=='admin')return problem('admin_required',403);
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object'||
       !Array.isArray(body.people)||!['skip','update'].includes(body.mode))
     throw Error('invalid');
   }catch{return problem('invalid_personnel_batch',400)}
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }
  // Original immutable semester roster/timetable references; admin-only.
  if(method==='GET'&&route==='admin/term-snapshots')
   return upstream('legacy-preview/admin/term-snapshots'+url.search);
  if(method==='POST'&&route==='admin/term-snapshots'){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const info=await check.json(),user=asStaff(info.account);
    if(!user)return problem('admin_required',403);
    csrf=info.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(staffRole!=='admin')return problem('admin_required',403);
   if(!csrf)return problem('csrf_required',403);
   let body;try{body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object'||body.confirm!==true||
       Object.keys(body).length!==3)throw Error('invalid')}
   catch{return problem('invalid_term_capture_confirmation',400)}
   return upstream('legacy-preview/admin/term-snapshots','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  // Per-account mobile Push event switches. Server binds the account from
  // the HttpOnly session; portal users cannot edit another account.
  if(method==='GET'&&route==='notification-preferences')
   return upstream('notification-preferences');
  if(method==='POST'&&route==='notification-preferences'){
   const check=await upstream('portal/auth/me');if(!check.ok)return check;
   const data=await check.json(),account=asPortal(data.account);
   if(!account||!['student','guardian'].includes(account.role))
    return problem('portal_required',403);
   csrf=data.csrf||null;
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||Object.keys(body).sort().join(',')!=='enabled,event_key'||
       !['attendance_daily','attendance_reminder','truancy','late','behavior','score','message'].includes(body.event_key)||
       typeof body.enabled!=='boolean')throw Error();
   }catch{return problem('invalid_notification_preference',400)}
   return upstream('notification-preferences','POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }
  // Original admin Push switches: authenticated MariaDB policy only.
  if(method==='GET'&&route==='admin/notification-preferences')
   return upstream('legacy-preview/admin/notification-preferences');
  if(method==='POST'&&[
   'admin/notification-preferences',
   'admin/notification-preferences/all'
  ].includes(route)){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const data=await check.json(),user=asStaff(data.account);
    if(!user)return problem('admin_required',403);
    csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(staffRole!=='admin')return problem('admin_required',403);
   if(!csrf)return problem('csrf_required',403);
   let body;try{
    body=JSON.parse(init.body||'{}');
    const bulk=route.endsWith('/all');
    if(!body||Array.isArray(body)||typeof body.enabled!=='boolean'||
       (bulk?(Object.keys(body).length!==1):
        (typeof body.key!=='string'||Object.keys(body).length!==2)))throw Error();
   }catch{return problem('invalid_push_policy_request',400)}
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  // Schoolwide configuration in original admin UI; storage remains app_settings.
  if(method==='GET'&&['admin/school-settings','admin/semester-history'].includes(route))
   return upstream('legacy-preview/'+route);
  if(method==='POST'&&['admin/school-settings','admin/semester-history','admin/semester-history/activate'].includes(route)){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const data=await check.json(),user=asStaff(data.account);
    if(!user)return problem('admin_required',403);
    csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(staffRole!=='admin')return problem('admin_required',403);
   if(!csrf)return problem('csrf_required',403);
   let body;try{body=JSON.parse(init.body||'{}');
    if(!body||Array.isArray(body)||typeof body!=='object')throw Error()}
   catch{return problem('invalid_school_settings',400)}
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  // Portal owners see only their own account. Admin edits never change
  // student or guardian relationships and use the existing CSRF bridge.
  const ownPortalProfile=route==='portal/profile/me';
  const editPortalAccount=route.match(/^admin\/portal\/accounts\/([1-9]\d{0,17})\/edit$/);
  if((ownPortalProfile||editPortalAccount)&&['GET','POST'].includes(method)){
   const check=await upstream(ownPortalProfile?'portal/auth/me':'me');
   if(!check.ok)return check;
   const info=await check.json();
   const user=ownPortalProfile?asPortal(info.account):asStaff(info.account);
   if(!user||(editPortalAccount&&user.role!=='admin'))
    return problem(editPortalAccount?'admin_required':'invalid_portal_role',403);
   csrf=info.csrf||null;
   if(method==='GET')return upstream('legacy-preview/'+route);
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||typeof body!=='object'||Array.isArray(body))throw Error('invalid');
   }catch{return problem('invalid_portal_profile_request',400)}
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }
  // Original admin student, guardian and link screens. Validate the user's
  // cookie/CSRF role on every write; never forward the old bearer marker.
  if(method==='GET'&&['admin/portal/summary','admin/portal/accounts',
   'admin/portal/links','admin/portal/room-status'].includes(route))
   return upstream('legacy-preview/'+route+url.search);
  const portalAccountAction=route.match(/^admin\/portal\/accounts\/([1-9]\d*)\/(reset|status|delete)$/);
  const portalLinkRevoke=route.match(/^admin\/portal\/links\/([1-9]\d*)\/([1-9]\d*)\/revoke$/);
  const portalBulkStatus=/^admin\/portal\/accounts\/bulk-status\/(preview|commit)$/.test(route);
  if(method==='POST'&&(['admin/portal/accounts','admin/portal/links',
     'admin/portal/import'].includes(route)||portalAccountAction||portalLinkRevoke||portalBulkStatus)){
   if(!csrf||!staffRole){
    const check=await upstream('me');if(!check.ok)return check;
    const info=await check.json(),current=asStaff(info.account);
    if(!current)return problem('admin_required',403);
    csrf=info.csrf||null;staffId=current.id;staffRole=current.role;
   }
   if(staffRole!=='admin')return problem('admin_required',403);
   if(!csrf)return problem('csrf_required',403);
   let body;try{body=JSON.parse(init.body||'{}');
    if(!body||typeof body!=='object'||Array.isArray(body))throw Error('invalid')}
   catch{return problem('invalid_portal_request',400)}
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  if(method==='GET'&&route==='admin/student-statistics')
   return upstream('legacy-preview/admin/student-statistics');
  if(method==='GET'&&route==='admin/timetable/audit')
   return upstream('legacy-preview/admin/timetable/audit');
  if(method==='GET'&&route==='admin/users')
   return upstream('legacy-preview/admin/users');
  if(method==='GET'&&route==='admin/students')
   return upstream('legacy-preview/admin/students'+url.search);
  if(method==='GET'&&route==='admin/enrollments'){
   // Server validates Admin; historical membership comes from actual enrollment rows.
   return upstream('legacy-preview/admin/enrollments'+url.search);
  }
  const transferAction=route.match(/^admin\/transfer-plans\/([1-9]\d*)\/(execute|cancel)$/);
  if((method==='GET'&&route==='admin/transfer-plans')||
     (method==='POST'&&(route==='admin/transfer-plans'||transferAction))){
   const check=await upstream('me');if(!check.ok)return check;
   const auth=await check.json(),user=asStaff(auth.account);
   if(!user||user.role!=='admin')return problem('admin_required',403);
   csrf=auth.csrf||null;staffId=user.id;staffRole=user.role;
   if(method==='GET')return upstream('legacy-preview/admin/transfer-plans'+url.search);
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{
    body=JSON.parse(init.body||'{}');
    if(!body||typeof body!=='object'||Array.isArray(body))throw Error('invalid');
    const fields=Object.keys(body).sort().join(',');
    if(transferAction?fields!==(transferAction[2]==='cancel'?'':'roll_no'):
       fields!=='school_year,student_id,term,to_classroom_id')throw Error('invalid');
   }catch{return problem('invalid_transfer_plan',400)}
   return upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
  }

  if(method==='GET'&&route==='admin/student-search')
   return upstream('legacy-preview/admin/student-search?query='+encodeURIComponent(url.searchParams.get('q')||''));

  // Original admin forms are read-write only when the SERVER has explicitly
  // enabled RD_LEGACY_ADMIN_WRITE_LAB=1. Non-admins are rejected before writes.
  const oldAdminPerson=route.match(/^admin\/users\/([1-9]\d{0,9})(\/delete)?$/);
  const oldAdminStudent=route.match(/^admin\/students\/([1-9]\d{0,9})(\/delete)?$/);
  if(method==='POST'&&(route==='admin/students'||oldAdminStudent||
      route==='admin/users'||oldAdminPerson||
      route==='admin/advisor'||route==='admin/timetable')){
   if(!csrf||!staffRole){
    const check=await upstream('me');
    if(!check.ok)return check;
    const p=await check.json(),account=asStaff(p.account);
    if(!account)return problem('admin_required',403);
    csrf=p.csrf||null;staffRole=account.role;staffId=account.id;
   }
   if(staffRole!=='admin')return problem('admin_required',403);
   if(!csrf)return problem('csrf_required',403);
   let body;
   try{body=JSON.parse(init.body||'{}');if(!body||Array.isArray(body)||typeof body!=='object')throw Error('bad')}
   catch{return problem('invalid_json',400)}
   const r=await upstream('legacy-preview/'+route,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
   });
   if(!r.ok){
    const v=await r.clone().json().catch(()=>({}));
    if(['lab_admin_write_disabled','confirmation_username_mismatch','password_minimum_8'].includes(v.error))
     return problem(v.error,r.status);
   }
   return r;
  }
  // The score recorder may list pupils across rooms, independently of
  // the teacher-scoped attendance roster endpoint.
  if(method==='GET'&&route==='score/roster')
   return upstream('legacy-preview/score/roster'+url.search);
  if(method==='GET'&&route==='classrooms/catalog'){
   const r=await upstream('legacy-preview/classrooms/catalog');
   if(!r.ok){
    const error=await r.clone().json().catch(()=>({}));
    if(error.error==='teacher_account_required')return problem('teacher_account_required',r.status);
   }
   return r;
  }
  const lessonAction=route.match(/^my-timetable\/([1-9]\d{0,9})\/(update|archive)$/);
  if(method==='POST'&&(route==='my-timetable'||lessonAction)){
   if(!csrf||!staffRole){
    const check=await upstream('me');
    if(!check.ok)return check;
    const account=await check.json(),user=asStaff(account.account);
    if(!user)return problem('teacher_account_required',403);
    csrf=account.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(!['teacher','staff'].includes(staffRole))return problem('teacher_account_required',403);
   if(!csrf)return problem('csrf_required',403);
   const archive=lessonAction?.[2]==='archive';
   let payload={};
   if(!archive){
    try{
     const body=JSON.parse(init.body||'{}');
     if(!body||typeof body!=='object'||Array.isArray(body))throw Error('invalid');
     const first=Number(body.period),last=Number(body.end_period);
     if(!Number.isInteger(first)||!Number.isInteger(last))throw Error('invalid periods');
     payload={classroom_id:body.classroom_id,day_of_week:body.day_of_week,
      period_start:first,period_end:last,subject_code:body.subject_code,subject:body.subject};
     if(lessonAction&&Object.hasOwn(body,'expected'))payload.expected=body.expected;
    }catch{return problem('invalid_lab_timetable_input',400)}
   }else{
    try{
     const body=JSON.parse(init.body||'{}');
     if(!body||typeof body!=='object'||Array.isArray(body)||
        Object.keys(body).some(key=>key!=='expected'))throw Error('invalid');
     if(Object.hasOwn(body,'expected'))payload.expected=body.expected;
    }catch{return problem('invalid_lab_timetable_input',400)}
   }
   // Never accept user-submitted teacher_id; MariaDB binds owner to authenticated cookie.
   const path='legacy-preview/my-timetable'+(lessonAction?'/'+lessonAction[1]+'/'+lessonAction[2]:'');
   const r=await upstream(path,'POST',{
    headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
   });
   if(!r.ok){
    const err=await r.clone().json().catch(()=>({}));
    if(['lab_timetable_write_disabled','teacher_account_required','timetable_conflict',
      'timetable_has_attendance_history','not_owner','invalid_timetable','invalid_lab_timetable_input',
      'timetable_changed_reload','invalid_expected_timetable'].includes(err.error))
     return problem(err.error,r.status);
   }
   return r;
  }
  if(method==='GET'&&route==='my-timetable'){
   const r=await upstream('timetable');
   if(!r.ok)return r;
   const d=await r.json();
   return make(200,{items:(d.items||[]).map(x=>({
    ...x,period:Number(x.period_start),end_period:Number(x.period_end),
    active:1,approval_status:'approved'
   }))});
  }
  if(method==='GET'&&route==='my-timetable/week-status'){
   return upstream('legacy-preview/period-week-status'+url.search);
  }
  // Original "รายงานการเช็กชื่อ" tab. No writes or cross-teacher access:
  // server validates date limits and binds course ownership to the cookie.
  if(method==='GET'&&route==='my-timetable/report')
   return upstream('legacy-preview/period-report'+url.search);
  if(method==='GET'&&route==='school/period-clock'){
   const r=await upstream('legacy-preview/period-clock');
   if(!r.ok)return r;
   const data=await r.json();
   if(data.lab_clock_defaults_used){
    const banner=document.querySelector?.('.rd-compat-banner');
    if(banner&&!banner.dataset.clockWarned){
     banner.dataset.clockWarned='1';
     banner.textContent+=' • เวลาคาบใช้ค่าเริ่มต้น โปรดตั้งค่าก่อนใช้งาน';
    }
   }
   return make(200,data);
  }
  if(method==='GET'&&route==='timetable'){
   const selected=url.searchParams.get('date')||'';
   if(!/^\d{4}-\d{2}-\d{2}$/.test(selected)||selected>todayBkk()||
     !Number.isFinite(Date.parse(selected+'T00:00:00Z')))
    return problem('invalid_lab_period_attendance',400);
   const day=(new Date(selected+'T00:00:00.000Z').getUTCDay()+6)%7+1;
   const r=await upstream('timetable','GET',{signal:init.signal});
   if(!r.ok)return r;
   const d=await r.json();
   return make(200,{items:(d.items||[]).filter(x=>Number(x.day_of_week)===day).map(x=>({
    ...x,period:Number(x.period_start),end_period:Number(x.period_end)
   }))});
  }
  if(method==='GET'&&route==='classrooms'){
   // Startup calls /auth/me and /classrooms in Promise.all. On a fresh page,
   // /classrooms may complete first; never return an unannotated catalog that
   // makes an assigned adviser look unassigned. Resolve the actual session
   // independently when needed, without changing any MariaDB assignments.
   if(!staffId||!staffRole){
    const me=await upstream('me','GET',{signal:init.signal});
    if(!me.ok)return me;
    const data=await me.json(),user=asStaff(data.account);
    if(!user)return problem('staff_role_required',403);
    csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   }
   const r=await upstream('classrooms','GET',{signal:init.signal});
   if(!r.ok)return r;
   const d=await r.json();
   if(staffRole==='admin'){
    const advisorResponse=await upstream('legacy-preview/admin/rooms','GET',{signal:init.signal});
    if(!advisorResponse.ok)return advisorResponse;
    const all=new Map(((await advisorResponse.json()).items||[]).map(x=>[String(x.classroom_id),x.advisors||[]]));
    return make(200,{...d,items:(d.items||[]).map(x=>({
     ...x,id:Number(x.id),
     advisor_user_id:all.get(String(x.id))?.[0]?.id!=null?Number(all.get(String(x.id))[0].id):null,
     advisor2_user_id:all.get(String(x.id))?.[1]?.id!=null?Number(all.get(String(x.id))[1].id):null
    }))});
   }
   const advisors=await upstream('legacy-preview/advisor-rooms','GET',{signal:init.signal});
   if(!advisors.ok)return advisors;
   const rooms=new Set(((await advisors.json()).items||[]).map(x=>String(x.id)));
   return make(200,{...d,items:(d.items||[]).map(x=>({
    ...x,id:Number(x.id),
    advisor_user_id:rooms.has(String(x.id))?Number(staffId):null,advisor2_user_id:null
   }))});
  }
  if(method==='GET'&&route==='dashboard/advisor-rooms'){
   return upstream('legacy-preview/advisor-rooms'+url.search,'GET',{signal:init.signal});
  }
  // Historical views are READ ONLY. Never interpret the current roster as
  // proof of past enrollment, and never synthesize Dashboard totals.
  if(method==='GET'&&route==='students'){
   const date=url.searchParams.get('date')||todayBkk();
   const classroomId=url.searchParams.get('classroom_id')||'';
   if(!/^[1-9]\d{0,9}$/.test(classroomId))return problem('invalid_classroom_id',400);
   const r=await upstream('legacy-preview/history/roster?classroom_id='+
    encodeURIComponent(classroomId)+'&date='+encodeURIComponent(date),'GET',{signal:init.signal});
   if(!r.ok)return r;
   const d=await r.json();
   return make(200,{items:d.items||[],roster_info:d.roster_info||null});
  }
  if(method==='GET'&&route==='attendance'){
   const kind=url.searchParams.get('kind');
   if(!['daily','period'].includes(kind))
    return problem('period_attendance_not_yet_mapped',400);
   const date=url.searchParams.get('date')||'';
   const classroomId=url.searchParams.get('classroom_id')||'';
   if(!/^[1-9]\d{0,9}$/.test(classroomId))return problem('invalid_classroom_id',400);
   let routeName='legacy-preview/history/daily?classroom_id='+
    encodeURIComponent(classroomId)+'&date='+encodeURIComponent(date);
   if(kind==='period'){
    const slot=url.searchParams.get('timetable_id')||'';
    if(!/^[1-9]\d{0,9}$/.test(slot))return problem('invalid_timetable_id',400);
    routeName='legacy-preview/history/period?classroom_id='+
     encodeURIComponent(classroomId)+'&date='+encodeURIComponent(date)+
     '&timetable_id='+encodeURIComponent(slot);
   }
   const r=await upstream(routeName,'GET',{signal:init.signal});
   if(!r.ok)return r;
   const d=await r.json();
   const statuses=new Set(['present','absent','leave','truancy']);
   const daily=new Set(['present','absent','leave','late']);
   return kind==='period'?make(200,{
    items:(d.items||[]).filter(x=>statuses.has(x.status)).map(x=>({
     student_id:x.student_id,status:x.status
    })),
    daily_items:(d.daily_items||[]).filter(x=>daily.has(x.status)).map(x=>({
     student_id:x.student_id,status:x.status
    })),
    teaching_note:d.teaching_note||'',
    teaching_note_updated_at:d.teaching_note_updated_at||null,
    teaching_note_available:d.teaching_note_available===true
   }):make(200,{items:(d.items||[]).filter(x=>daily.has(x.status)).map(x=>({
    student_id:x.student_id,status:x.status
   }))});
  }
  if(method==='GET'&&route==='dashboard'){
   const date=url.searchParams.get('date')||todayBkk();
   return upstream('legacy-preview/history/dashboard?date='+encodeURIComponent(date));
  }
  // Forward only these explicit photo routes to the real MariaDB server.
  // Without this allowlist the original UI shim answers HTTP 501 for them,
  // even though the dedicated photo API is installed and authorized.
  if(method==='GET'&&route==='me'){
   const r=await upstream('me');
   if(r.ok){
    const data=await r.clone().json().catch(()=>null),user=asStaff(data?.account);
    if(user){csrf=data.csrf||null;staffId=user.id;staffRole=user.role}
   }
   return r;
  }
  if(method==='GET'&&(
   route==='student-photos/rooms'||route==='student-photos/roster'||route==='student-photos/visible'||
   /^student-photos\/[1-9]\d*\/image$/.test(route)))
   return upstream(route+url.search);
  if(method==='POST'&&/^student-photos\/[1-9]\d*(?:\/delete)?$/.test(route)){
   if(!csrf||!staffRole){
    const check=await upstream('me');
    if(!check.ok)return check;
    const data=await check.json(),user=asStaff(data.account);
    if(!user)return problem('staff_role_required',403);
    csrf=data.csrf||null;staffId=user.id;staffRole=user.role;
   }
   if(!csrf)return problem('csrf_required',403);
   // The upstream helper strips forged auth/CSRF headers and supplies the
   // authenticated cookie-bound CSRF, retaining the original JSON body.
   return upstream(route,'POST',init);
  }
  // DMC history uses the authenticated MariaDB API. The old UI compatibility
  // fetch shim must explicitly forward this route or it returns HTTP 501 even
  // when the API exists and the current user is the administrator.
  if(method==='GET'&&['student-history/status','student-history/search',
    'student-history/profile','student-history/overview','student-history/classrooms',
    'student-history/roster','student-history/revision-status',
    'student-history/runs','student-history/changes'].includes(route))
   return upstream(route+url.search);
  if(method==='POST'&&['student-history/install','student-history/preview',
    'student-history/import','student-history/revision-install',
    'student-history/compare','student-history/begin','student-history/apply',
    'student-history/finish','student-history/restore'].includes(route)){
   // Never trust a role or CSRF value supplied by the caller. Resolve these
   // from the existing HttpOnly session, then let the server recheck privileges.
   const check=await upstream('me');
   if(!check.ok)return check;
   const session=await check.json(),user=asStaff(session.account);
   if(!user||user.role!=='admin')return problem('forbidden',403);
   csrf=session.csrf||null;staffId=user.id;staffRole=user.role;
   if(!csrf)return problem('csrf_required',403);
   return upstream(route,'POST',init);
  }
  // Visual attendance reports are read-only. Authentication and staff scope
  // remain enforced by the real MariaDB server on every request.
  if(method==='GET'&&['attendance-report/classrooms','attendance-report/daily',
    'attendance-report/monthly'].includes(route))
   return upstream(route+url.search);
  // RD Care Admin Dashboard: forward the exact READ-ONLY readiness route.
  // Use captured native fetch, not the legacy shim, to avoid HTTP 501 and
  // recursion when oldApi and newApi are identical at the application root.
  // The server authenticates the HttpOnly session and enforces S.admin(u).
  if(method==='GET'&&route==='admin/rd-care/readiness')
   return upstream('admin/rd-care/readiness');
  if(method==='GET'&&route==='admin/rd-care/advisor-gaps')
   return upstream('admin/rd-care/advisor-gaps');
  // Detailed anomaly rows are bounded, private and read-only. Forward
  // only the selected category; native endpoint enforces Admin + allowlist.
  if(method==='GET'&&route==='admin/rd-care/integrity-details')
   return upstream('admin/rd-care/integrity-details?kind='+
    encodeURIComponent(url.searchParams.get('kind')||''));
  if(method==='GET'&&route==='admin/rd-care/menu-api-audit')
   return upstream('admin/rd-care/menu-api-audit');
  // Hard deny all other routes, especially any write/action. No DB mutation.
  return problem('legacy_api_not_yet_mapped');
 };
 window.fetch=function(input,init={}){
  const target=typeof input==='string'||input instanceof URL?input:input?.url;
  if(!target)return originalFetch(input,init);
  const url=new URL(target,location.href);
  if(url.origin!==location.origin||!url.pathname.startsWith(oldApi))
   return originalFetch(input,init);
  const route=url.pathname.slice(oldApi.length);
  const method=String(init.method||(input?.method)||'GET').toUpperCase();
  return issue(route,method,init,url);
 };
})();
