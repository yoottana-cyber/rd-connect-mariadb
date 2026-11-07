# RD CONNECT — ตรวจซ้ำเมนูจากสาขา Exact Original UI (7 พ.ย. 2569)

**Repository:** `yoottana-cyber/rd-connect-mariadb`  
**สาขา:** `feature/exact-original-ui-rar-20261104`  
**เว็บไซต์อ้างอิง:** `https://ratsada.ac.th/web/rd-connect-rebuild-lab/`

## ขอบเขต / ข้อจำกัด

ตรวจ source ของสาขานี้โดยตรง ไม่ใช่สาขา `main`. ตรวจ `legacy-original-web/`, `src/legacy-compat-preview.js`, `src/legacy-live-ui.cjs` และ `src/server.cjs`. ไม่ได้ล็อกอินหรือเข้าถึงฐาน MariaDB โรงเรียน; เว็บและ `/api/health` ไม่สามารถเรียกจากเครื่องมือเว็บที่ใช้ตรวจได้. ดังนั้น **มีโค้ด/route ไม่เท่ากับยืนยันว่าเมนูบนเซิร์ฟเวอร์ใช้งานจริงแล้ว**; ไม่ยืนยันค่าตัวแปรสภาพแวดล้อมหรือไฟล์ที่ Deploy จริง.

## สิ่งที่เอกสารตรวจเมนู 5 พ.ย. ระบุว่ายังขาด แต่พบว่ามี handler แล้ว

| กลุ่มเมนู | หลักฐานจาก source ปัจจุบัน | ยังต้องยืนยัน |
|---|---|---|
| ระบบครู/บุคลากร | `legacy-preview/admin/users`, `legacy-preview/admin/personnel-create`, `personnel-import/preview` และ `commit`, รองรับ `.xls` ในชั้น UI/reader | รูปแบบ Excel ครูจริง, อัปเดตชื่อซ้ำ, สิทธิ์ |
| สถานี QR มาสาย | `legacy-preview/late/qr/print`, `queue`, `POST late/qr`; หน้ามาสายบุคลากรใน live ใช้ QR station | สแกนและบันทึกจริง, ผลรายวัน, การแก้รายการผิด |
| ส่งข้อความนักเรียน | `legacy-preview/affairs/messages/sent`, `send`, `portal/messages`, `.../read` | สิทธิ์ผู้ส่ง/ผู้รับ และสถานะอ่านข้อความ |
| บัญชีนักเรียน/ผู้ปกครอง | `legacy-preview/admin/portal/summary`, `accounts`, `links`, `room-status` และ POST จัดการ | การนำเข้าซ้ำ, ผูกสิทธิ์, ระงับบัญชี |
| ตั้งค่าโรงเรียน | `legacy-preview/admin/school-settings` GET/POST | ค่าที่บันทึกจริงและผลต่อเวลาเรียน |
| ตั้งค่า Push ของโรงเรียน | `legacy-preview/admin/notification-preferences` GET/POST | การส่ง Push จริงและกระบวนการเรียกอัตโนมัติ |
| ภาคเรียน/ประวัติ | `legacy-preview/admin/term-snapshots` GET/POST | ผล snapshot จริงและการแสดงย้อนหลัง |

สถานะทั้งหมดข้างต้นคือ **มีเส้นทางในซอร์ส** เท่านั้น ไม่ใช่ผลทดสอบ End-to-End.

## ช่องว่างที่ยังพบจาก frontend เทียบ API bridge

1. **กดการแจ้งเตือนเพื่อเปิดรายการเฉพาะ:** frontend เรียก `push/target`, `portal/push/target`, `portal/student-push/target` แต่ยังไม่พบ mapping ตรงใน `legacy-compat-preview.js`. มีการ catch error บางหน้า จึงไม่ใช่หลักฐานว่าเมนูทั้งหมดล่ม แต่ deep link รายการอาจไม่แสดง.
2. **ลบประวัติคะแนนตามเมนูเดิม:** `POST behavior/records/:id/delete` จาก `student-affairs.js` ไม่มี mapping โดยตรงใน bridge ที่ตรวจ. ห้ามต่อเข้าการลบฐานตรง ๆ โดยไม่มีการตรวจสิทธิ์และผลย้อนคะแนน.
3. **จัดการเกณฑ์ปรับพฤติกรรมผ่านฟอร์มเดิม:** `POST affairs/behavior/adjustment-rules` (สร้าง/แก้เกณฑ์) ยังไม่พบ mapping ตรง; ตัวจัดการเกณฑ์อีกชุด `affairs/behavior/policy/adjustment` มี mapping อยู่แล้ว แต่สัญญาข้อมูลคนละแบบ. ต้องทำ mapping และกฎการแก้เกณฑ์โดยไม่กระทบคะแนนเก่า.
4. **รหัสแจ้งมาสายเดิม:** `late/self/requests` และ `late/self/code` จาก `app.js` ต้นฉบับยังไม่มี mapping โดยตรง แต่ `legacy-live-ui.cjs` เปลี่ยนเมนูมาสายของครูไปใช้ QR ถาวรแล้ว. ห้ามรายงานว่าเมนูมาสายทั้งหมดใช้งานไม่ได้ตามโค้ดที่ไม่ถูกเรียก.
5. **การแก้รายการ QR มาสายผิด:** `LegacyLate.queue` กำหนด `can_delete:false` เพราะ schema ไม่มีข้อมูลสถานะรายวันก่อนเปลี่ยนเป็นสาย. ต้องออกแบบการคืนสถานะ/บันทึกตรวจสอบก่อนเปิดปุ่มลบ ไม่ควรเปิดโดยไม่มีข้อมูลรองรับ.

## สิ่งที่แก้บนสาขานี้ในการตรวจรอบ 7 พ.ย.

- เชื่อม `POST affairs/behavior/adjustment-rules/delete` จากปุ่มเดิมไป `POST legacy-preview/score/policy/adjustment/:id/state` โดยส่ง `{active:false}` (soft disable ไม่ลบเกณฑ์และประวัติคะแนน).
- Bridge ตรวจ payload ว่ามีเพียง `id` ที่เป็นจำนวนเต็มบวก, ดึง session/role/CSRF ปัจจุบันใหม่, จำกัดสิทธิ์ Admin และฝ่ายกิจการ. Backend คงตรวจสิทธิ์และ write gate อีกชั้น.
- เพิ่ม `tests/legacy-adjustment-rule-delete-bridge.test.cjs` 3 กรณี: mapping/CSRF, payload ไม่ถูกต้อง, ครูไม่มีสิทธิ์.
- **ยังไม่ได้รัน npm test หรือทดสอบ MariaDB จริง**; ไม่มีการ Deploy, SQL, เปลี่ยน Environment Variables หรือเขียนข้อมูลนักเรียน.

## ขั้นตอนดำเนินงานถัดไป

1. ตรวจอาการเมนู/หน้าต่างที่เกี่ยวกับ `push/target` พร้อมแหล่งข้อมูลและสิทธิ์ผู้ดู ก่อนเชื่อม deep link.
2. ทำ POST ฟอร์มเกณฑ์ปรับพฤติกรรมเดิมให้ครบ create/update ด้วย validation และประวัติแบบไม่แก้คะแนนย้อนหลัง.
3. ตรวจปุ่มลบประวัติคะแนนกับกติกาคืนคะแนนและ audit ก่อนเปิด.
4. ตรวจเมนูบัญชีบุคลากร/นักเรียน/ผู้ปกครองและนำเข้า Excel กับข้อมูลจริง โดยไม่สรุปจาก unit test ว่าผ่านทั้งหมด.
5. ตรวจ `npm test`, ผล deploy, login ตามบทบาท, บันทึก/อ่านกลับและสิทธิ์ MariaDB ตามลำดับ.

**การติดตั้งโค้ดรอบนี้ (เมื่อพร้อม):** ใช้ GitHub Desktop บนสาขานี้ ดึง commit ล่าสุด แล้วอัปโหลดเฉพาะ `src/legacy-compat-preview.js` จากต้นทางไป `src/` ของแอป Node บนเซิร์ฟเวอร์. หลัง Restart ให้ทดสอบปุ่มกับบัญชี Admin/ฝ่ายกิจการที่ได้รับอนุญาต ไม่ Sync `db/`, `.env`, `node_modules/` หรือระบบเดิม. ขอให้สำรองข้อมูลก่อน Deploy แม้แพตช์ไม่เพิ่ม SQL.
