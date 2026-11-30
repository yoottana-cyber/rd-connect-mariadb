# RD Care โรงเรียนรัษฎา — Face Recognition (เสนอชื่อเท่านั้น)

## ขอบเขตที่สร้างแล้ว
- Human FaceRes 3.3.6 สร้าง Face Descriptor จำนวน 1024 ค่าในเบราว์เซอร์จากภาพที่ Admin อนุมัติ
- Server รับ Descriptor ทาง HTTPS แล้วเข้ารหัส AES-256-GCM ใน MariaDB
- สแกนกล้องด้วยโมเดลในเครื่องของ Admin และเทียบกับเฉพาะนักเรียนที่ลงทะเบียน/อนุมัติ/ไม่หมดอายุ
- แสดงชื่อที่ AI เสนอเมื่อได้ชื่อเดิมอย่างน้อย 2 ครั้ง; เจ้าหน้าที่ต้องกดยืนยัน
- ไม่มีการบันทึกการมาเรียน มาสาย พฤติกรรม หรือส่ง Push อัตโนมัติ
- โมเดล FaceRes นี้ไม่ใช่ face-api.js 128 ค่า และไม่ได้ใช้ threshold 0.55 ของ face-api
- ระบบยังไม่มีการตรวจ liveness ที่เชื่อถือได้ จึงต้องให้เจ้าหน้าที่ยืนยันตัวตนและมีช่องทางเช็กชื่ออื่น

## ข้อกำหนดด้านข้อมูลผู้เยาว์
ต้องได้รับอนุญาตตามนโยบายและฐานกฎหมายของโรงเรียน รวมถึงหลักฐานความยินยอมที่ถูกต้อง
สำหรับข้อมูลชีวมิติ การแจ้งวัตถุประสงค์ สิทธิถอนข้อมูล และทางเลือกที่ไม่ใช้ใบหน้า
ไม่อนุญาตให้ส่งภาพหรือ Descriptor ไปยังบริการภายนอก Browser ไม่เก็บไว้ใน localStorage
เฉพาะ Admin เรียก API; Server ตรวจ session HttpOnly และ CSRF สำหรับ POST
ผลความใกล้เคียงไม่ใช่ความน่าจะเป็นว่าเป็นบุคคลเดียวกัน ห้ามอาศัยผลนี้ลงชื่ออัตโนมัติ

## การติดตั้งครั้งเดียว
1. สำรองฐานข้อมูล; Pull สาขา feature/exact-original-ui-rar-20261104
2. ตรวจระบบลงทะเบียนใบหน้าที่มีอยู่ และ Admin อนุมัติภาพแล้ว
3. ติดตั้ง SQL: db/020_face_recognition_optin.sql บน MariaDB ของโรงเรียน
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
2. กด สร้างข้อมูลจำหน้าจากภาพที่อนุมัติ เมื่อสำเร็จจะมี readback จาก MariaDB
   นักเรียนที่ลงทะเบียนก่อนหน้าต้องทำขั้นตอนนี้เพิ่มเองอย่างน้อยหนึ่งครั้ง
3. เปิดกล้องและกด เริ่มเสนอชื่อจากกล้อง; ให้ยืนทีละคน
4. AI เปรียบเทียบและเสนอชื่อ นักเรียน ชั้น และเลขที่เมื่อพบผลที่น่าเชื่อถือ
5. เจ้าหน้าที่ตรวจตัวจริงและกด เจ้าหน้าที่ยืนยันว่าเป็นคนนี้
6. ระบบเพียงแสดงชื่อ ไม่ได้แก้ข้อมูลการมาเรียน; หากขึ้น ไม่พบชื่อที่น่าเชื่อถือ
   ให้ตรวจด้วยวิธีเดิม อย่าลดเกณฑ์โดยไม่มีข้อมูลประเมินความแม่นยำ

## API Admin เท่านั้น
- GET /api/face-recognition/status?student_id=<id>
- GET /api/face-recognition/reference?student_id=<id> : JPEG ชั่วคราวจากภาพที่อนุมัติ
- POST /api/face-recognition/enroll : บันทึก Descriptor เข้ารหัส
- POST /api/face-recognition/match : ผล candidate หรือ unknown ไม่มี attendance writes
คำขอถี่เกินไปตอบ 429; ไม่ได้รับสิทธิ์ 403; กุญแจผิด/threshold ผิด 503
หาก 500 ตรวจ migration / DB / สิทธิ์ SQL

## การถอนข้อมูล
SQL Trigger จะลบ Descriptor เมื่อถอนทะเบียน ลงทะเบียนใหม่ หรือหมดอายุผ่าน
face:prune ระบบกรองข้อมูลที่หมดอายุออกจากการจับคู่ทันที แต่การลบข้อมูลที่หมดอายุ
ต้องจัดรอบ prune ตามนโยบายโรงเรียน รวมถึงนโยบายลบข้อมูลจาก backup และ binlog
ปิดโมดูลได้ด้วย RD_FACE_RECOGNITION_ENABLED=0 และ Restart Node.js
แต่การปิดฟีเจอร์เพียงอย่างเดียวไม่ลบข้อมูลเดิม
