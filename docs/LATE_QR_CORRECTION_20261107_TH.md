# RD CONNECT — แก้ไขรายการมาสายผ่าน QR อย่างปลอดภัย (7 พฤศจิกายน 2569)

**Repository/branch:** `yoottana-cyber/rd-connect-mariadb` / `feature/exact-original-ui-rar-20261104`  
**สถานที่:** `/web/rd-connect-rebuild-lab/` / MariaDB ปัจจุบัน

## เหตุผลที่ไม่ใช้ “ลบและคืนสถานะเดิม”

`late_records` มี `state` แบบ `approved/cancelled` และ `daily_attendance` มีสถานะปัจจุบัน แต่ **ไม่บันทึกสถานะเช็กชื่อก่อนสแกน QR**. การกดยกเลิกแล้วเดาว่าเดิมคือ “มา” หรือ “ขาด” จะทำให้ข้อมูลไม่ตรงข้อเท็จจริง. จึงต้องให้ผู้ดูแลระบุสถานะใหม่เอง

## สิ่งที่แก้ใน GitHub

- `src/legacy-late-qr-live.cjs`: คิว QR แสดงปุ่มแก้ไขเฉพาะ Admin และเฉพาะรายการที่สถานะรายวันยังเป็น `late` โดย `recorded_by` เป็นบัญชีนักเรียนที่เชื่อมกับแถวนั้น (ครูยังไม่แก้ทีหลัง)
- เพิ่ม `correct(pool,u,id,{status,reason})`: **Admin-only**; status ต้องเป็น `present` / `absent` / `leave`; reason เป็นหนึ่งใน `wrong_scan` / `incorrect_status` / `school_review`
- ใช้ MariaDB transaction + `FOR UPDATE`: ตรวจ `late_records`, `daily_attendance`, ความสัมพันธ์บัญชีนักเรียนก่อนเปลี่ยน `late_records.state` เป็น `cancelled` และอัปเดต `daily_attendance.status` / `recorded_by`
- หากครูเปลี่ยนสถานะรายวันแล้ว หรือรายการ QR ถูกยกเลิกแล้ว ระบบตอบข้อผิดพลาดโดย **ไม่เขียนทับ** ไม่ปลอมสถานะย้อนหลัง
- เมื่อแก้เป็น `absent` ตรวจและยกเลิกเหตุหนีเรียนซ้ำวันนั้นแบบ `is_void` พร้อม score entries; หากยอดปรับพฤติกรรมจะเกินยอด conduct หลังยกเลิก ระบบตอบ 409 โดยไม่เขียนข้อมูล
- บันทึก `audit_logs` ที่ระบุผู้ดำเนินการ, เวลาจาก DB, รายการ, สถานะใหม่ และรหัสเหตุผลใน `action` (ตารางเดิม **ไม่มีช่องเก็บรายละเอียดข้อความเหตุผลแบบอิสระ**)
- Queue การแจ้งแก้ไขสถานะไปยังนักเรียน/ผู้ปกครองที่มีบัญชีเชื่อม โดยยังต้องมีตัวส่ง Push ที่เปิดจริง; Push ก่อนหน้าไม่สามารถเรียกคืนได้
- `src/server.cjs`: `POST /api/legacy-preview/late/qr/auto-:id/correct` ผ่าน session, CSRF, Admin role และ daily write gate
- `src/legacy-compat-preview.js`: แปลง URL ของฟอร์มเดิม `POST /api/late/qr/auto-:id/delete` เป็น `correct` โดยตรวจ body/role/CSRF
- เพิ่ม `src/legacy-late-ui-correction.cjs` และแก้ `src/legacy-live-ui.cjs` เพื่อเพิ่มตัวเลือก **สถานะที่ถูกต้อง** และ **เหตุผล** ในหน้าสถานี QR โดยไม่เปลี่ยน `legacy-original-web/late-gate.js`

**ข้อจำกัดที่ต้องทราบ:** ยกเลิก QR แล้วนักเรียนจะไม่สามารถสแกนซ้ำวันเดิมได้อัตโนมัติ เนื่องจากมี unique key ต่อคนต่อวันและระบบลงชื่อจะปฏิเสธรายการซ้ำ. ให้ผู้ดูแลแก้สถานะด้วยเมนูเช็กชื่อที่ได้รับสิทธิ์ถ้าต้องแก้เพิ่มเติม.

## การตรวจสอบและเงื่อนไขก่อน Deploy

- เพิ่ม `tests/legacy-late-correction-live.test.cjs` 8 กรณี ครอบคลุมสิทธิ์, สถานะซ้ำ, ครูแก้ทีหลัง, กรณีคะแนนปรับพฤติกรรม, คิว QR, UI patch และ CSRF bridge
- ตรวจไวยากรณ์ไฟล์ JS ใหม่/ที่แก้ ผ่าน, ทดลองโมดูลด้วย mock ในพื้นที่พัฒนา ผ่านในกรณีพื้นฐาน
- **ยังไม่ได้รัน `npm test` ทุกกรณีใน Repository และยังไม่ได้ทดลองกับ MariaDB จริง**; GitHub CI ไม่มีผลใหม่ที่ตรงกับ Commit ชุดนี้
- ควรสำรองฐานข้อมูลและซอร์สก่อนอัปโหลด และรัน `npm test` ในเครื่องที่มีโครงการครบก่อน Deploy
- Live `/api/health` ตอบแล้ว แต่ไม่สามารถบ่งชี้จาก health อย่างเดียวว่าโค้ดรุ่นนี้ Deploy แล้ว; ตรวจ `/api/app-version` เปรียบเทียบก่อน/หลัง Restart และตรวจ API/หน้า QR จริงด้วย

## ไฟล์ที่ต้อง Sync เพื่อให้ครบทุกงานที่ทำต่อเนื่องก่อนหน้า

ใช้ไฟล์ใน **สาขาเดียวกัน** จาก `src/` ไป `/rd-connect-rebuild-lab/src/` แบบเลือกไฟล์ ไม่ใช้การ Sync ทั้งโฟลเดอร์:

1. `service.cjs`
2. `server.cjs`
3. `legacy-compat-preview.js`
4. `legacy-live-ui.cjs`
5. `legacy-notification-target-live.cjs` (ใหม่จากงาน Push-target)
6. `legacy-read-features.cjs` (จากงานยกเลิกคะแนน)
7. `legacy-score-void-live.cjs` (ใหม่จากงานยกเลิกคะแนน)
8. `legacy-late-qr-live.cjs`
9. `legacy-late-ui-correction.cjs` (ใหม่จากงานแก้มาสาย)

หากบางไฟล์ถูกอัปโหลดแล้ว การแทนที่ด้วยไฟล์ล่าสุดจากสาขาเดียวกันทำให้ชุด API/หน้าจอตรงกัน. **ไม่อัปโหลด** `.env`, `db/`, `tests/`, `legacy-original-web/`, `node_modules/` หรือโครงการ `rd-connect-fast`. ไม่ต้องรัน SQL หรือเปลี่ยนค่าฐานข้อมูลในการแก้รอบนี้

## ตรวจรับหลังติดตั้ง

1. รีสตาร์ต Node.js App ใน DirectAdmin และรีโหลดหน้าเว็บแบบไม่ใช้ cache
2. ตรวจผู้ใช้ Admin ในเมนู QR ว่ารายการที่ยังไม่ถูกแก้มีฟอร์มเลือกสถานะ/เหตุผล; ครูเห็นรายการที่อนุญาตแต่ไม่มีปุ่มแก้
3. เลือกรายการมาสายผิดจริงหนึ่งรายการ (มีหลักฐาน) เปลี่ยนเป็นสถานะจริง แล้วตรวจหน้าเช็กชื่อรายวันว่าตรงกับที่เลือก
4. ตรวจหน้าประวัติและ Audit Log; ประวัติ QR ไม่ถูกลบถาวร, คิวจะไม่แสดงรายการที่ `cancelled`
5. ตรวจว่าแก้รายการที่ครูเปลี่ยนไปแล้วไม่ได้; ถ้าเปลี่ยนเป็นขาดเรียนมีกรณีคะแนนขัดแย้งต้องแจ้ง 409 และไม่เขียนอะไร
6. ตรวจการส่ง Push แยกในเมนูศูนย์แจ้งเตือน เพราะการเข้าคิวไม่รับประกันว่าอุปกรณ์ได้รับ

## ระบบ Push: งานถัดไป

การส่งจริงต้องตรวจ `/api/push/diagnostics` ขณะเข้าสู่ระบบ และค่า `RD_PUSH_DELIVERY_ENABLED`, `RD_PUSH_DISPATCH_CONFIRM`, `RD_PUSH_CUTOVER_AFTER_UTC`, VAPID และ `school_push_dispatch_last_run` ใน MariaDB. ห้ามเปิด Push ส่งย้อนหลังเพียงเพราะ API Health ตอบ Live.
