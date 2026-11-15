# RD Care โรงเรียนรัษฎา • Emerald Unified UI V6
วันที่ 15 พฤศจิกายน 2569 • สาขา feature/exact-original-ui-rar-20261104

## แนวทาง
ปรับหน้าตาทั้งระบบเป็นโทน **เขียวเข้ม → เขียวมรกต → เขียวมิ้นต์ → ขาว**
โดยไม่จำกัดแนวหน้าตาตามเวอร์ชันเก่า เน้นความเป็นระบบเดียวกัน (Design Tokens),
การ์ดที่อ่านง่าย, เมนูเด่น, การจัดลำดับข้อมูล, แสดงผลมือถือ, focus และ Dark Mode

## รายการที่ครอบคลุม
- Staff: sidebar, topbar, Dashboard, welcome hero, app shortcuts, KPI, กราฟ/พื้นที่ข้อมูล,
  เมนูตั้งค่าและงานฝ่ายกิจการ, ฟอร์ม, ตาราง, import และสถานะการเช็กชื่อ
- Student/guardian: header, hero, card, metric, bottom navigation, ฟอร์มและการ์ดประวัติ
- รูปนักเรียน/ประวัติ DMC: หน้าเต็ม, ส่วนหัว, การ์ดค้นหา, สรุปการดูแลและตัวแสดงรูปเดิม
- Attendance report: หน้าเต็ม, ตัวกรอง, tabs, KPI, ตารางสรุปรายวัน/รายเดือน, สีของหัวตาราง
- Login: รูปแบบแผงเข้าสู่ระบบ พื้นหลัง และส่วนแบรนด์
- มือถือ: ช่องกรอก >= 16px เพื่อหลีกเลี่ยง auto zoom, responsive cards และตารางเลื่อนแนวนอน
- Dark Mode: ไม่บังคับพื้นขาว/ตัวหนังสือเขียวเข้มที่มองไม่เห็น

**สถานะการมาเรียนยังแยกสีตามความหมาย**: มาเรียนเขียว, ลาเหลือง, สายฟ้า,
ขาดแดง, หนีเรียนส้ม/แดง; คำเตือนและปุ่มลบยังใช้สีเตือนที่ต่างจากเขียว

## Architecture
- ไฟล์เพิ่ม \`src/rd-care-emerald-ui-v6.css\` เป็น skin CSS อย่างเดียว ไม่มี JavaScript, API,
  SQL หรือโค้ดเปลี่ยนสิทธิ์ ไม่ซ่อนเมนู/ปุ่ม ไม่มีการแก้ฐานข้อมูล
- \`src/legacy-preview.cjs\` จ่าย stylesheet จาก \`/original-ui/emerald-ui-v6.css\`
  **เฉพาะ Live ที่เปิด compatibility UI**; ไม่จ่ายใน LAB
- ใน HTML จ่าย V6 **หลัง** \`professional-ui.css\`, \`gradient-v4.css\`
  และ \`attendance-report.css\` เพื่อให้ไม่มีสีแดงใน sidebar/report ของธีมเดิม
- Cache token: \`?rd_visual=20261115_emerald_v6\`; Asset no-store
- ทดสอบ: \`tests/rd-care-emerald-ui-v6.test.cjs\`

## ติดตั้งบนเว็บจริง
1. สำรอง \`src/legacy-preview.cjs\` เดิมไว้สำหรับ Rollback
2. GitHub Desktop → Fetch origin → Pull origin บนสาขา
   \`feature/exact-original-ui-rar-20261104\`
3. WinSCP: Sync \`src\` ที่อัปเดตไปยัง **application root จริงใน DirectAdmin**
   โดยปิด Delete files และไม่แก้ \`.env\`
4. ตรวจว่ามีไฟล์ใหม่ \`src/rd-care-emerald-ui-v6.css\` และ
   ไฟล์อัปเดต \`src/legacy-preview.cjs\`
5. Restart Node application → hard refresh (Ctrl+Shift+R)
6. ทดสอบ Dashboard, สถิติ/รายงาน, บันทึกการมาเรียน, ประวัตินักเรียน,
   รูปนักเรียน, บัญชี Admin/ครู และบนมือถือก่อนใช้งานต่อ

## Rollback ภาพหน้าตาอย่างเดียว
คืนเวอร์ชันก่อนหน้าของ \`src/legacy-preview.cjs\` หรือเอาเฉพาะ
\`<link rel="stylesheet" href="./emerald-ui-v6.css?rd_visual=20261115_emerald_v6">\`
ออกจาก HTML injection; restart และ hard refresh
ไม่ต้องเปลี่ยนฐานข้อมูลหรือไฟล์ข้อมูลโรงเรียน

## ขอบเขต/คำเตือน
- เป็นการปรับ theme และ layout presentation ด้วย CSS; ไม่ย้ายระบบ backend
  และไม่เปลี่ยนสิทธิ์ Admin/ครู/ฝ่ายกิจการ/ผู้ปกครอง
- ตารางบางหน้าจะเลื่อนแนวนอนบนมือถือเพื่อคงคอลัมน์ทั้งหมด
- การพิมพ์รายงานใช้ CSS สำหรับพิมพ์ที่มีอยู่ (ต่างจากหน้าจอ)
- แอป/เบราว์เซอร์ที่ cache PWA เก่าอาจต้องปิดเปิดแล้ว hard refresh
- ชุดทดสอบอัตโนมัติไม่ใช่การยืนยันการแสดงผลบนเครื่องจริงของโรงเรียน
