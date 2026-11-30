# RD Care โรงเรียนรัษฎา — Face Recognition (เสนอชื่อเท่านั้น)

## ขอบเขตที่สร้างแล้ว
- Human FaceRes 3.3.6 สร้าง Face Descriptor จำนวน 128 ค่าในเบราว์เซอร์จากภาพที่ Admin อนุมัติ
- Server รับ Descriptor ทาง HTTPS แล้วเข้ารหัส AES-256-GCM ใน MariaDB
- สแกนกล้องด้วยโมเดลในเครื่องของ Admin และเทียบกับเฉพาะนักเรียนที่ลงทะเบียน/อนุมัติ/ไม่หมดอายุ
- แสดงชื่อที่ AI เสนอเมื่อได้ชื่อเดิมอย่างน้อย 2 ครั้ง; เจ้าหน้าที่ต้องกดยืนยัน
- ไม่มีการบันทึกการมาเรียน มาสาย พฤติกรรม หรือส่ง Push อัตโนมัติ
- Human FaceRes และ face-api.js ต่างสร้างเวกเตอร์ 128 ค่าได้ แต่เป็นคนละโมเดล **ห้ามนำเวกเตอร์มาเทียบกัน** และห้ามนำเกณฑ์ 0.55 ของ face-api มาใช้แทนค่าที่ผ่านการประเมิน
- ระบบยังไม่มีการตรวจ liveness ที่เชื่อถือได้ จึงต้องให้เจ้าหน้าที่ยืนยันตัวตนและมีช่องทางเช็กชื่ออื่น

## ข้อกำหนดด้านข้อมูลผู้เยาว์
ต้องได้รับอนุญาตตามนโยบายและฐานกฎหมายของโรงเรียน รวมถึงหลักฐานความยินยอมที่ถูกต้อง
สำหรับข้อมูลชีวมิติ การแจ้งวัตถุประสงค์ สิทธิถอนข้อมูล และทางเลือกที่ไม่ใช้ใบหน้า
เนื่องจากเอกสารลงทะเบียนรูปเดิมระบุว่าไม่ใช้ระบุตัวตนอัตโนมัติ จึงต้องมี
**เอกสารความยินยอมเฉพาะการรู้จำ/เสนอชื่อ** แยกจากเอกสารเดิม พร้อมเลขอ้างอิง
วันลงนาม วันหมดอายุ และการยืนยันผู้ปกครองกับนักเรียนก่อนสร้างเวกเตอร์
ไม่อนุญาตให้ส่งภาพหรือ Descriptor ไปยังบริการภายนอก Browser ไม่เก็บไว้ใน localStorage
เฉพาะ Admin เรียก API; Server ตรวจ session HttpOnly และ CSRF สำหรับ POST
ผลความใกล้เคียงไม่ใช่ความน่าจะเป็นว่าเป็นบุคคลเดียวกัน ห้ามอาศัยผลนี้ลงชื่ออัตโนมัติ

## การติดตั้งครั้งเดียว
1. สำรองฐานข้อมูล; Pull สาขา feature/exact-original-ui-rar-20261104
2. ตรวจระบบลงทะเบียนใบหน้าที่มีอยู่ และ Admin อนุมัติภาพแล้ว
3. ติดตั้ง SQL: db/020_face_recognition_optin.sql บน MariaDB ของโรงเรียน
   โดยตารางใหม่เก็บหลักฐานอ้างอิงของความยินยอมเฉพาะการรู้จำด้วย
   จำเป็นต้องมีสิทธิ TRIGGER และต้องตรวจว่าตาราง face_recognition_templates กับ
   Trigger tr_rd_face_recognition_clear มีอยู่จริง หากติดตั้งไม่สำเร็จ ห้ามเปิดใช้ฟีเจอร์
4. บนคอมพิวเตอร์ Node 22+ ที่ต่ออินเทอร์เน็ต รัน:
       npm.cmd run face:recognition:setup
   เป็นการดาวน์โหลด Human 3.3.6 และ blazeface, facemesh, faceres รุ่นกำหนด
   สคริปต์บันทึก SHA-256 ใน src/rd-care-human-assets/manifest.json
5. Deploy ทั้งโฟลเดอร์ src/rd-care-human-assets/ ไปยัง src/ บนโฮสต์ Node.js
   ต้องมีไฟล์ human.js, blazeface.json/bin, facemesh.json/bin, faceres.json/bin
6. ตั้งค่าสิ่งแวดล้อมบนโฮสต์ Node.js เท่านั้น (ห้าม Commit ค่า Secret):
       RD_FACE_ENROLLMENT_ENABLED=1
       RD_FACE_RECOGNITION_ENABLED=1
       RD_FACE_ENROLLMENT_KEY=<64-character-hex-secret>
       RD_FACE_MATCH_SUGGEST_THRESHOLD=0.78
       RD_FACE_MATCH_SUGGEST_MARGIN=0.08
   ตัวเลขเป็นเกณฑ์เสนอชื่อให้เจ้าหน้าที่ตรวจเท่านั้น ไม่ใช่เกณฑ์การเช็กชื่ออัตโนมัติ
7. รัน npm.cmd test; Deploy src/ ที่แก้ไข Restart Node.js แล้วเปิด PWA ใหม่

## วิธีใช้งาน
1. Admin เปิดเมนู ลงทะเบียนใบหน้านักเรียน แล้วเลือกนักเรียนที่มีสถานะ อนุมัติแล้ว
   กรอกเอกสารยินยอม **สำหรับการรู้จำใบหน้า** โดยเฉพาะ พร้อมวันที่และเลือกยืนยันทั้ง 3 ช่อง
   หากไม่มีหลักฐานส่วนนี้ ระบบต้องปฏิเสธการเปิดภาพเพื่อสร้างเวกเตอร์หรือบันทึกเวกเตอร์
2. กด สร้างข้อมูลจำหน้าจากภาพที่อนุมัติ เมื่อสำเร็จจะมี readback จาก MariaDB
   นักเรียนที่ลงทะเบียนก่อนหน้าต้องทำขั้นตอนนี้เพิ่มเองอย่างน้อยหนึ่งครั้ง
3. เปิดกล้องและกด เริ่มเสนอชื่อจากกล้อง; ให้ยืนทีละคน
4. AI เปรียบเทียบและเสนอชื่อ นักเรียน ชั้น และเลขที่เมื่อพบผลที่น่าเชื่อถือ
5. เจ้าหน้าที่ตรวจตัวจริงและกด เจ้าหน้าที่ยืนยันว่าเป็นคนนี้
6. ระบบเพียงแสดงชื่อ ไม่ได้แก้ข้อมูลการมาเรียน; หากขึ้น ไม่พบชื่อที่น่าเชื่อถือ
   ให้ตรวจด้วยวิธีเดิม อย่าลดเกณฑ์โดยไม่มีข้อมูลประเมินความแม่นยำ

## API Admin เท่านั้น
- GET /api/face-recognition/status?student_id=<id>
- POST /api/face-recognition/reference : ส่ง student_id พร้อมเลข/วัน/การตรวจความยินยอมเฉพาะการรู้จำ ผ่าน CSRF ก่อนคืน JPEG ชั่วคราวจากภาพที่อนุมัติ
- POST /api/face-recognition/enroll : ส่ง Descriptor พร้อมข้อมูลความยินยอมเฉพาะการรู้จำ แล้วบันทึกเข้ารหัส
- POST /api/face-recognition/match : ผล candidate หรือ unknown ไม่มี attendance writes
- POST /api/face-recognition/revoke : Admin ถอนเฉพาะ Descriptor พร้อม audit โดยไม่ลบรูปที่ลงทะเบียนเดิม
คำขอถี่เกินไปตอบ 429; ไม่ได้รับสิทธิ์ 403; กุญแจผิด/threshold ผิด 503
หาก 500 ตรวจ migration / DB / สิทธิ์ SQL

## การถอนข้อมูล
นักเรียนสามารถถอนความยินยอมเฉพาะการรู้จำได้โดยไม่ต้องลบภาพที่ลงทะเบียนเดิม
Admin เลือกนักเรียนแล้วกด ถอนข้อมูลจำหน้า (คงรูปลงทะเบียนเดิม) ระบบลบ Descriptor ในฐานข้อมูล
และบันทึก audit; การจับคู่ครั้งถัดไปจะไม่ใช้ข้อมูลของนักเรียนที่ถอนแล้ว
SQL Trigger จะลบ Descriptor เมื่อถอนทะเบียน ลงทะเบียนรูปใหม่ หรือเมื่อ Face Enrollment
หมดอายุผ่าน face:prune ระบบกรอง Descriptor ที่หมดอายุความยินยอมเฉพาะการรู้จำ
ออกจากการจับคู่ทันที แม้ว่าความยินยอมของรูปภาพเดิมยังไม่หมดอายุ
ให้ผู้ดูแลที่ได้รับอนุมัติวางรอบงานลบรายการที่หมดอายุแยกต่างหากด้วย:
    npm.cmd run face:recognition:prune -- --apply
และงานเดิม:
    npm.cmd run face:prune -- --apply
ทั้งสองคำสั่งไม่ทำงานอัตโนมัติหลัง Deploy ต้องกำหนดรอบดำเนินการเองตามนโยบาย
รวมถึงนโยบายทำลายข้อมูลจาก backup และ binlog
ปิดโมดูลได้ด้วย RD_FACE_RECOGNITION_ENABLED=0 และ Restart Node.js
แต่การปิดฟีเจอร์เพียงอย่างเดียวไม่ลบข้อมูลเดิม

## ตรวจสถานะเมื่อหน้าจอแจ้งยังไม่พร้อม (ภาพ 1 ธันวาคม 2569)
หน้าเว็บที่โหลดมาได้แปลว่าเครื่องเปิด UI ส่วนเสริมแล้ว แต่ **ยังไม่ยืนยันว่า MariaDB พร้อม**.
รุ่นล่าสุดของ `GET /api/face-recognition/status` (เฉพาะ Admin) ส่ง reason ที่ไม่เปิดเผยกุญแจ:
- `schema_missing` — ยังไม่ได้ติดตั้ง `db/020_face_recognition_optin.sql`
- `schema_outdated` — ตารางมีอยู่แต่คอลัมน์ความยินยอมไม่ครบ
- `model_assets_missing` — ไฟล์ `human.js`/โมเดล `json` และ `bin` ใน `src/rd-care-human-assets` ไม่ครบ
- `feature_disabled` — ไม่ได้เปิดทั้ง enrollment และ recognition บน Node.js
- `encryption_key_missing` — กุญแจ `RD_FACE_ENROLLMENT_KEY` ไม่ถูกต้อง ห้ามส่งค่ากุญแจลงแชตหรือเก็บใน log
- `threshold_invalid` — ค่า threshold/margin นอกช่วงอนุญาต
- 500/network — ตรวจ Node.js logs / Database network และสิทธิ์ SQL ห้ามสรุปว่าเป็นตารางหาย
ใช้ phpMyAdmin **กับฐานข้อมูลที่ Node.js ใช้จริง** ตรวจอย่างอ่านอย่างเดียว:
```sql
SELECT DATABASE() AS current_database;
SHOW TABLES LIKE 'face_recognition_templates';
SELECT COLUMN_NAME FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='face_recognition_templates'
 AND COLUMN_NAME IN ('student_id','recognition_expires_on','descriptor_cipher','model_version');
```
หากยังไม่มีตาราง ต้องติดตั้ง SQL ที่ระบุในขั้นตอนติดตั้ง (ต้องสำรองก่อนและมีสิทธิ์ TRIGGER)
จากนั้นตรวจว่าค่า flags อยู่ในโฮสต์ Node.js และ Restart แล้ว
หากขาดโมเดล ให้รัน `npm.cmd run face:recognition:setup` ในคอมพิวเตอร์ที่มีอินเทอร์เน็ต
แล้วอัปโหลดทั้งโฟลเดอร์ `src/rd-care-human-assets` โดยไม่ผ่าน GitHub
สถานะพร้อม **ไม่ได้รับรองความแม่นยำของ Face Recognition** ต้องตรวจสอบกับอุปกรณ์จริงอีกครั้ง
