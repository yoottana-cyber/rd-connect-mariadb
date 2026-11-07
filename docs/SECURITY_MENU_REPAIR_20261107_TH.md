# RD CONNECT — ซ่อมสิทธิ์ครูและการเปิดรายละเอียดจากแจ้งเตือน (7 พฤศจิกายน 2569)

**สาขาพัฒนาต่อ:** `feature/exact-original-ui-rar-20261104`  
**เว็บเดิม:** `https://ratsada.ac.th/web/rd-connect-rebuild-lab/`  
**ฐานเดิม:** MariaDB ของ Rebuild (ไม่เปลี่ยนฐาน/Schema)

## แก้แล้วใน GitHub

1. `src/service.cjs`: `rooms()` ให้ครูเห็นเฉพาะห้องที่เป็นที่ปรึกษาหรือมีตารางสอนที่ active; ผู้ดูแลและฝ่ายกิจการเห็นโรงเรียนทั้งหมด
2. `src/service.cjs`: `students()` ตรวจ `teacherRoom(...,'read')` ก่อนคืนข้อมูลสำหรับครู **ทุกครั้ง** (ก่อนหน้านี้เงื่อนไขกลับด้าน) ป้องกันการดึงทะเบียนต่างห้องผ่าน `/api/students`
3. `src/service.cjs`: เพิ่ม `scoreRoster()` แยกจาก roster เช็กชื่อ เพื่อรักษานโยบายเดิมที่ครูบันทึกความดี/ความผิดของนักเรียนต่างห้องได้
4. `src/server.cjs`: เพิ่ม `GET /api/legacy-preview/score/roster` และเปิด `classrooms/catalog` ให้ Admin ใช้ร่วมกับครู/ฝ่ายกิจการ (มีตรวจสิทธิ์ server)
5. `src/legacy-compat-preview.js`, `src/legacy-live-ui.cjs`: UI คะแนนแบบเดิมเลือกห้องทั่วโรงเรียนและโหลด score-roster แยก ไม่ขยายสิทธิ์เช็กชื่อ; ใช้ตัวแปรห้องของเมนูคะแนนเอง ไม่สลับห้องเช็กชื่อหลัก
6. เพิ่ม `src/legacy-notification-target-live.cjs`: อ่านรายละเอียด Push จากแถวที่มีจริงสำหรับ มาสาย / หนีเรียน / ขาดรายคาบรอตรวจ โดยตรวจความสัมพันธ์ teacher-adviser และ guardian/student links ใน SQL; ไม่ส่งข้อมูลหากรายการไม่ใช่ของบัญชี, ถูกยกเลิกหรือสิ้นสุดการตรวจ
7. `src/server.cjs`, `src/legacy-compat-preview.js`: เชื่อม `GET push/target`, `portal/push/target`, `portal/student-push/target` อย่างจำกัดบทบาท; โมดูล target โหลดเมื่อเรียก route นี้เท่านั้นเพื่อไม่ให้การอัปโหลดไม่ครบทำให้ทั้งเว็บล่ม

**ข้อสำคัญ:** ระบบ Push ส่งออกยังเป็นอีกกระบวนการหนึ่ง การมี deep link handler ไม่ได้แปลว่าตัวส่ง Push ทำงานหรือมี event ID ใน payload. ปัจจุบัน dispatcher อาจส่ง generic `school_notice` ที่เข้าศูนย์แจ้งเตือนแทนรายการเฉพาะ

## ชุดทดสอบเพิ่มในสาขา

- `tests/teacher-classroom-scoping.test.cjs`: 7 กรณี สิทธิ์ห้อง/roster/score
- `tests/teacher-score-roster-bridge.test.cjs`: 3 กรณี การปรับ UI, API bridge และ API server
- `tests/legacy-notification-target-live.test.cjs`: 5 กรณี staff, student, guardian, void/review, bridge

รวม **15 กรณีใหม่**. ตรวจไวยากรณ์ JS ของไฟล์ที่แก้แล้ว และรัน mock เฉพาะจุดในเครื่องมือพัฒนาแล้ว. **ยังไม่ได้รัน `npm test` ทั้ง repository หรือทดสอบ MariaDB/Browser บนเว็บจริงในรอบนี้**. GitHub Actions ล่าสุดที่พบในสาขาเป็น workflow เก่าก่อนชุด Commit นี้ จึงไม่ถือว่า CI ผ่านสำหรับชุดล่าสุด.

## ส่วนที่ยังต้องพัฒนาหรือยืนยัน

- การเพิ่ม/แก้เกณฑ์ปรับพฤติกรรมจากหน้าฟอร์มเก่า: `POST affairs/behavior/adjustment-rules` ไม่ได้ map ครบ; หน้า Live ปัจจุบันซ่อนปุ่มส่วนนี้และชี้ไปเมนูเกณฑ์คะแนน ไม่ควรเปิดปุ่มโดยไม่มี API ที่แก้ประวัติได้ถูกต้อง
- การลบ/ยกเลิกรายการคะแนน `POST behavior/records/:id/delete` ต้องนิยามการคืนคะแนน/การหักซ้ำและ audit ก่อนเปิด ไม่ควรลบแถวจาก ledger ตรง ๆ
- QR มาสาย: `can_delete:false` เนื่องจากไม่มี snapshot สถานะเช็กชื่อเดิม; ต้องใช้การแก้สถานะพร้อมเหตุผลและ audit หรือ migration ที่รองรับการคืนสถานะก่อนเปิดปุ่มยกเลิก
- รายงานตารางสอนย้อนหลังบางหน้า ยังมีเงื่อนไขวันที่ปัจจุบัน; ต้องแยกระหว่างรายการปัจจุบันกับ snapshot ภาคเรียนก่อนหน้า
- Push delivery ต้องตรวจ `RD_PUSH_DELIVERY_ENABLED`, `RD_PUSH_DISPATCH_CONFIRM`, `RD_PUSH_CUTOVER_AFTER_UTC`, VAPID, ตาราง receipts และ heartbeat `school_push_dispatch_last_run` บนเครื่องจริง; ไม่มีการเปิดสวิตช์จาก GitHub
- สิทธิ์จริงของแต่ละบทบาท, ความครบของข้อมูลย้อนหลัง,การนำเข้าบุคลากร `.xls`, ผลการสร้าง/แก้ข้อมูลจาก UI ยังไม่ได้ตรวจบน MariaDB จริง

## อัปเดตไฟล์บนเซิร์ฟเวอร์เมื่อพร้อม

1. GitHub Desktop เลือก **สาขาเดิม** แล้ว Fetch/Pull ล่าสุด
2. สำรองซอร์สบนเซิร์ฟเวอร์และ MariaDB ตามขั้นตอนโรงเรียน
3. อัปโหลดไฟล์จาก `src/` **5 ไฟล์** ไปยัง `/home/ratsadaa/rd-connect-rebuild-lab/src/`:
   - `service.cjs`
   - `server.cjs`
   - `legacy-compat-preview.js`
   - `legacy-live-ui.cjs`
   - `legacy-notification-target-live.cjs` (ไฟล์ใหม่)
4. ไม่ต้องรัน SQL / ไม่เพิ่ม env / ไม่เปลี่ยน `RD_DB_NAME`. ห้าม Sync `db/`, `.env`, `node_modules/`, `legacy-original-web/` หรือโปรเจกต์ `rd-connect-fast`
5. Restart Node.js App Rebuild ใน DirectAdmin และตรวจ Login, teacher roster cross-room (ต้อง 403), คะแนนข้ามห้องที่อนุญาต, Push target ตามสิทธิ์
6. หากพบปัญหา กู้ไฟล์ `src/` 5 ไฟล์จากสำรองก่อน Restart ใหม่ ไม่ล้าง/ย้ายฐานข้อมูล

**Deploy:** รอบแก้ GitHub นี้ยังไม่ได้อัปโหลด/Restart เว็บจริง.
