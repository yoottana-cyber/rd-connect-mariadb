# RD CONNECT — จัดการนักเรียนบน MariaDB (หน้าตาเดิม)

## ฟังก์ชันที่ทำงาน
- หน้า จัดการนักเรียน ดูทั้งรายการใช้งานและพักข้อมูลในห้อง
- ปุ่มเพิ่ม แก้ไข พักข้อมูล เปิดใช้งาน และนำออกจากทะเบียนแบบเก็บประวัติ เชื่อม MariaDB
- ค้นหาได้ทั้งโรงเรียนด้วยชื่อหรือเลขประจำตัว รวมรายการที่พักข้อมูลไว้
- เลขประจำตัวนักเรียนเป็นคีย์เดียวที่ห้ามซ้ำ ส่วนเลขที่ซ้ำได้ หลังทำ migration 005 ตามรอบก่อน
- หน้าแก้ไขไม่ให้เปลี่ยนเลขประจำตัว; การย้ายห้องต้องใช้ขั้นตอนแยกเพื่อรักษาประวัติ
- ปุ่มลบแบบเดิมคือการพักข้อมูล (soft archive) ไม่ลบเช็กชื่อหรือคะแนน
- เมื่อพักข้อมูล บัญชีนักเรียนและผู้ปกครองจะไม่สามารถอ่านข้อมูลนักเรียนที่พักผ่าน Portal; ผู้ปกครองยังเข้าดูลูกคนอื่นได้

## ขั้นตอนอัปเดตบน DirectAdmin
1. GitHub Desktop เลือก Branch feature/exact-original-ui-rar-20261104 แล้ว Fetch origin, Pull origin
2. WinSCP อัปโหลดเฉพาะ 6 ไฟล์จาก src/ ไปยัง /rd-connect-rebuild-lab/src/:
   - legacy-student-management.cjs (ไฟล์ใหม่)
   - legacy-read-features.cjs
   - legacy-compat-preview.js
   - legacy-live-ui.cjs
   - service.cjs
   - server.cjs
3. DirectAdmin Restart แอป rd-connect-rebuild-lab, startup app.js
4. Ctrl+Shift+R ในหน้าเว็บและเปิดเมนูจัดการนักเรียน

ไม่ต้องรัน SQL เพิ่ม ไม่ต้อง Sync ทั้ง repository หรืออัปโหลด .env, db, node_modules หรือ legacy-original-web
หาก GitHub Desktop ยังแสดงไฟล์เปลี่ยนแปลงจำนวนมากบน main ห้าม Discard/Commit/Bring changes ข้าม Branch โดยไม่ตรวจสอบ
GitHub merge ไม่ได้ deploy ไปเซิร์ฟเวอร์โรงเรียนอัตโนมัติ