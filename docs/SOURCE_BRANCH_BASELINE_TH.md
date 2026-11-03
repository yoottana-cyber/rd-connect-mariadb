# RD CONNECT MariaDB — ต้นฉบับสำหรับเทียบความสามารถ (Pinned Branch)

**วันที่ตรวจสอบ:** 3 พฤศจิกายน 2569 (Asia/Bangkok)

## ต้นทางที่ผู้ใช้ยืนยัน

- Source repository: `yoottana-cyber/rd-care`
- **Source branch: `feature/school-root-subdomain`** (ไม่ใช้ `main` เป็น baseline)
- **Pinned source commit: `986f01251185b021c38bae6ea29a6ff7daea9509`**
- GitHub commit time: 2026-11-01 15:40:17 UTC (22:40:17 ICT)
- Source tree: `f69cac063937e630231ff89291daf8cd883f3aee`
- Link: https://github.com/yoottana-cyber/rd-care/tree/feature/school-root-subdomain
- ลักษณะต้นฉบับ: โค้ดหน้าเว็บ RD CONNECT (PWA) พร้อม Cloudflare Worker/D1 และ school-hosting Node.js/SQLite; **ไม่ใช่โค้ด MariaDB**

## โครงการเป้าหมาย (ที่ต้องพัฒนาต่อ)

- Target repository: `yoottana-cyber/rd-connect-mariadb` (Private)
- Branch ที่ Deploy ไป LAB: `main` ของ target หลังผ่าน tests เท่านั้น
- Node.js 24 + MariaDB / ฐานทดลอง `ratsadaa_rebuild_lab`
- URL LAB: https://ratsada.ac.th/web/rd-connect-rebuild-lab/
- โครงสร้าง ณ 3 พ.ย. 2569: 21 tables / 29 FK / 48 rooms
- **Production NO_GO** จนผ่าน integration test, performance, privacy, backup/restore และการรับรองระบบจริง

## ผลตรวจระดับโครงสร้าง

สาขาต้นทางที่ตรึงไว้มี **468 files** (รวม tests/docs/scripts), โฟลเดอร์ `web/` 108 files,
`school-hosting/` 54 files และ `worker/src/` 43 files. ตัวเลขนี้คือ inventory
ไม่ใช่การรับรองว่าทุกฟังก์ชันพร้อมใช้งาน Production.

Branch `feature/school-root-subdomain` แยกทางจาก `main` เดิม (ahead 318 / behind 2)
จึงห้ามนำ `main` เดิมมาแทนโดยไม่ได้ตรวจ SHA อีกครั้ง.

## ลำดับการย้ายความสามารถ

**Phase 1 — มีแล้วใน target บางส่วน; ต้องทดสอบกับ MariaDB จริง**
- Admin: บัญชีครู/บุคลากร, ทะเบียนนักเรียนค้นหา/แบ่งหน้า, ครูที่ปรึกษาหลายคน
- Student/guardian portal, import CSV, attendance summary และหลักเกณฑ์คะแนน
- Login/session/CSRF; UI Prompt + dashboard sidebar/mobile
- ตรวจรายละเอียดได้ที่ `docs/PARITY_STATUS_TH.md`

**Phase 2 — ต้องทำต่อ**
- แยกสิทธิ์ครูผู้สอน + ฝ่ายกิจการ + หัวหน้าระดับภายในคนเดียวโดยบังคับสิทธิ์ API
- ศูนย์ติดตามการเช็คชื่อและแจ้งเตือนอัตโนมัติพร้อมวันหยุดโรงเรียน
- ศูนย์งานครูที่ปรึกษาตรวจหนีเรียนรายคาบ; แจ้งเตือนเมื่อแก้สถานะ
- ปรับเกณฑ์/ประวัติคะแนนความดี, คะแนนผิด, คะแนนปรับพฤติกรรม และมาตรการ
- นำเข้า XLSX/CSV ครู, นักเรียน, ครูที่ปรึกษา, portal พร้อม Preview/ตรวจซ้ำ/Resume
- ตัวเลือกวันที่ภาษาไทย `web/thai-date.js`, `web/thai-date-picker.js`, `web/attendance-date.js`
- UI หน้า Admin/teacher/student/guardian และ PWA ตาม branch นี้

**Phase 3 — ต้องทำต่อและทดสอบจริง**
- QR มาสายหลัง 08:00, ลบ/แก้พร้อม Audit, Push ครูที่ปรึกษา/ผู้ปกครอง
- Push ของครู นักเรียน ผู้ปกครอง, queue/receipts/cron, device permissions
- ตารางสอนคาบเดี่ยว/คู่, ตรวจชน, วันเรียนพิเศษ, คาบ 40/45/50 นาที
- ย้ายห้อง/ประวัติภาคเรียนและ Snapshot, รายงานกราฟ และ Export
- การตรวจสิทธิ์และข้อมูลส่วนบุคคลตาม PDPA, ควบคุม session และบัญชี
- Integration/API regression, โหลดพร้อมกัน, backup/restore/recovery

## กติกาการพัฒนาและ Deploy

1. เทียบโค้ดใหม่กับ **source branch และ SHA ที่ระบุด้านบน**; เมื่อ user ระบุให้ใช้ล่าสุดในอนาคตให้ตรวจ branch head ใหม่ก่อนเริ่มงาน
2. ปรับ business rules มาใช้ MariaDB/Node อย่างเป็นอิสระ ห้ามคัดลอก Worker SQL/SQLite SQL/trigger/paths มาทับฐาน MariaDB ตรง ๆ
3. เขียน migration ที่ทำงานเฉพาะ LAB ผ่าน preflight และ backup ก่อนเพิ่ม schema; ห้ามรัน `db:install` หรือ `admin:create` ซ้ำ
4. ทดสอบ unit + integration บน synthetic LAB, สิทธิ์ทุก role, race cases และ restore ก่อน Deploy
5. กด Fetch/Pull ใน GitHub Desktop ที่ **target repo** แล้ว WinSCP sync Local → Remote โดยปิด Delete และยกเว้น `.env`, `node_modules`, `.git` และ backup
6. ห้ามทับ RD CONNECT SQLite เดิม หรือเปลี่ยน `rd-connect.ratsada.ac.th` ไปชี้ MariaDB ก่อน release readiness
7. เก็บค่าความลับและข้อมูลจริงนอก GitHub; อย่านำข้อมูลเด็กจริงเข้า LAB ก่อนตรวจความปลอดภัย

**หมายเหตุ:** การสร้างเอกสารนี้เป็นการ pin baseline เท่านั้น ไม่ใช่การย้ายโมดูลทั้งหมดจาก SQLite/D1 ไป MariaDB และไม่ทำให้ระบบพร้อม Production
