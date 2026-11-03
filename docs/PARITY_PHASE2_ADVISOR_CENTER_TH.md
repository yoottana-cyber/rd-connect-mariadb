# RD CONNECT MariaDB — Parity Phase 2A: ศูนย์ตรวจรายการไม่เข้าคาบ

Source baseline: `yoottana-cyber/rd-care` สาขา `feature/school-root-subdomain`, commit `986f01251185b021c38bae6ea29a6ff7daea9509`.

## ส่วนที่พัฒนาแล้ว (เฉพาะ Phase 2A)
- เพิ่มหน้า `ติดตามหนีเรียนรายคาบ` สำหรับผู้ดูแล ครูที่ปรึกษา และฝ่ายกิจการ
- เพิ่ม `GET /api/advisor/period-cases?date=YYYY-MM-DD&classroom_id=...&page=1&page_size=50` ฝั่ง Node/MariaDB
- รายการรายคาบที่บันทึก `absent` โดยรายวัน **ไม่ได้** เป็น `absent` ถือเป็นสัญญาณให้ตรวจ ไม่ใช่คำตัดสินว่าเด็กหนีเรียน
- ครูที่ปรึกษาอ่านได้เฉพาะห้องที่ได้รับมอบหมายจริงตามตาราง `classroom_advisors`; การระบุห้องอื่นตอบ HTTP 403
- ผู้ดูแลและบทบาทฝ่ายกิจการดูภาพรวมโรงเรียนได้; นักเรียนและผู้ปกครองไม่ได้รับสิทธิ์
- กรองวันที่/ห้องเรียน, หน้าละไม่เกิน 100 รายการ; SQL parameterized; HTML escaping
- หน้าอ่านอย่างเดียว ไม่มีปุ่มรับทราบ ไม่มี Push ใหม่ ไม่มีคำสั่งเขียนคะแนนหรือเช็คชื่อ
- ไม่เพิ่มตาราง ไม่แก้ `db/001_schema.sql`, ไม่ต้องรัน `db:install`/`admin:create` ซ้ำ

## ผลทดสอบ
- `npm test`: 73/73 ผ่านบนโค้ดรวม Phase 1 + Phase 2A ในเครื่อง (offline mocks)
- ตรวจ blob SHA ของไฟล์ทั้ง 6 ที่อัปโหลด GitHub ตรงกับไฟล์ที่ทดสอบ
- **ยังไม่ทดสอบการอ่านรายการด้วย MariaDB จริง** และยังไม่ทดสอบครบทุกบทบาทบนเซิร์ฟเวอร์
- `production: NO_GO` จนกว่าจะผ่าน integration/security/performance/backup-restore

## ขั้นตอนทดสอบบน LAB (หลัง Merge และสำรองข้อมูล)
1. สำรอง application root และ export ฐาน `ratsadaa_rebuild_lab`; ตรวจว่า source branch บน GitHub เป็น `main` ที่ merge ผ่านแล้ว
2. GitHub Desktop: Fetch Origin → Pull Origin; WinSCP Synchronize Local → Remote โดย preview, ปิด Delete และ exclude env/secrets/node_modules/backup
3. DirectAdmin Restart `rd-connect-rebuild-lab` เท่านั้น, ตรวจ Startup `app.js`
4. Run JS Script → `test`; ต้องผ่านอย่างน้อย 73 ข้อ, run `db:verify` และ `live:check`
5. ใช้บัญชี Admin/ฝ่ายกิจการ/ครู **ที่ปรึกษาห้องทดสอบ** เปิด `ติดตามหนีเรียนรายคาบ`
6. ตรวจบัญชีครูที่ **ไม่ได้** เป็นที่ปรึกษาห้องอื่นว่าถูกปฏิเสธการอ่านห้องนั้น (HTTP 403), ตรวจบัญชีนักเรียน/ผู้ปกครองว่าเข้าถึง API นี้ไม่ได้
7. ใช้ข้อมูลสมมติในการทดสอบรายคาบ/รายวัน; ยืนยันว่าหน้าใหม่ไม่เปลี่ยนข้อมูลใด ๆ

## ส่วนที่ยังไม่ได้ทำใน Phase 2A
- ระบบบันทึกรับทราบ/ตรวจสอบโดยครูที่ปรึกษาและการแจ้งเตือนตามผลการตรวจ
- ให้ครูมีสิทธิ์ฝ่ายกิจการควบคู่กับครูผู้สอน และหัวหน้าระดับ (ต้องมี migration/permission audit)
- เกณฑ์คะแนนปรับพฤติกรรมครบ, Push อัตโนมัติ, Excel, ย้ายห้องย้อนหลัง, รายงานเชิงลึก และความสามารถอื่นใน `docs/PARITY_STATUS_TH.md`
- ไม่มีการ Deploy/เปลี่ยนฐาน Live, ไม่มีการย้ายข้อมูลนักเรียนจริง

**ห้ามนำโค้ด SQLite/Worker ต้นฉบับมาทับ API หรือฐาน MariaDB เดิมโดยตรง**
