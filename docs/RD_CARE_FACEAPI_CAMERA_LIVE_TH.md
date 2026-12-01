# RD Face Key • FaceAPI (กล้องตรวจจับตำแหน่งเท่านั้น)

ใช้ @vladmandic/face-api 1.7.15 (MIT; upstream archived) และ Tiny Face Detector. ไม่ระบุตัวนักเรียน ไม่สร้างเวกเตอร์ ไม่บันทึกภาพหรือเวลาเรียน ไม่มีการเปลี่ยนฐานข้อมูล. เมนูในแอปจำกัดบัญชี Admin; ไฟล์โมเดลเป็นไฟล์สาธารณะที่ไม่มีข้อมูลนักเรียน.

## ติดตั้งบนเว็บจริง
1. Pull สาขา feature/exact-original-ui-rar-20261104.
2. บนเครื่อง Node.js 22+ ที่มีอินเทอร์เน็ต: node scripts/rd-faceapi-camera-preview.cjs --live-setup
3. Deploy โค้ดและทั้งโฟลเดอร์ src/rd-care-faceapi-assets/ ไปยังโฮสต์เดิม; ไฟล์โมเดลไม่ได้อยู่ใน Git.
4. ตั้ง environment ของ Node.js: RD_FACE_API_CAMERA_ENABLED=1, RD_FACE_PILOT_ENABLED=1, RD_FACE_RECOGNITION_ENABLED=0, RD_FACE_ENROLLMENT_ENABLED=0. ต้องใช้ RD_CARE_UI_VERSION=v3 และโหมด live เดิม. Restart Node.js แล้วเปิด PWA ใหม่.
5. Admin → RD Face Key • กล้อง → เปิดกล้อง. ใช้ HTTPS. Full Screen ใช้ native หรือ CSS fallback. กล้องหยุดเมื่อออกจากหน้า/ซ่อนแท็บ.

ปิด RD_FACE_API_CAMERA_ENABLED=0 หรือถอด flag เพื่อกลับ UI เดิม; ไม่ลบข้อมูลเดิม. ไม่เปิด flags ชีวมิติเดิมโดยไม่มีการอนุมัติ. ตรวจกล้องจริงบน iPad ก่อนใช้กับนักเรียน; FPS เป็นค่าประมาณ ไม่ใช่การรับรองความเร็ว.

## ถ้าเปิดกล้องไม่ได้
กด **ตรวจไฟล์โมเดล** ในหน้า RD Face Key หรือเปิด faceapi-ready.json ภายใต้ URL ของแอป. ต้องได้ ready:true และ missing/invalid เป็น array ว่าง. ถ้าไฟล์ไม่ครบ รัน --live-setup บนเครื่องที่มีอินเทอร์เน็ตแล้วอัปโหลดโฟลเดอร์ src/rd-care-faceapi-assets ทั้งโฟลเดอร์; Git Pull อย่างเดียวไม่ดาวน์โหลด vendor binary. ถ้าโฟลเดอร์เดิมครบ installer จะข้ามโดยปลอดภัย. ถ้าไม่ครบ เปลี่ยนชื่อโฟลเดอร์เดิมก่อนติดตั้งซ้ำ.
ข้อความใหม่แยก camera_permission, video_play, asset_check, model_init, inference. WebGL ไม่พร้อมจะลอง CPU โดยไม่เพิ่ม unsafe-eval. ไม่ต้องเปิด RD_FACE_ENROLLMENT_ENABLED หรือ RD_FACE_RECOGNITION_ENABLED สำหรับกล้องตรวจจับนี้.

## หน้ากล้อง V3
กล้องหน้า/หลัง ความละเอียด 640/1280/1920 (ideal; แสดงค่าที่ได้รับจริง) โหมดเร็ว/สมดุล/ละเอียด input 224/320/416 ช่วงตรวจเป้าหมาย 170/250/350 ms. แยกการวาดกรอบออกจากการประมวลผล ไม่เชื่อมตำแหน่งกับตัวบุคคล. Fullscreen native หรือ CSS fallback ที่ย้าย stage ออกจาก app shell ชั่วคราว. ไม่ต้องติดตั้งโมเดลใหม่หรือแก้ SQL. FPS วัดจากรอบตรวจที่เสร็จจริง ไม่รับประกันความเร็วบน iPad.

## V4: ใช้กล้องร่วมกับงานเช็กชื่อ
ตรวจสถานะไฟล์โมเดลอัตโนมัติเมื่อเปิดเมนู RD Face Key โดยไม่เปิดกล้องเอง. ปุ่มเช็กชื่อรายวันและ QR มาสายเปิดเมนูเดิมผ่าน showTab/safeRun (สิทธิ์เดิมและการหยุดกล้องเมื่อเปลี่ยนหน้า). กล้องไม่เลือกชื่อนักเรียนและไม่สร้างรายการเช็กชื่อ. ไม่ต้องแก้ SQL หรือดาวน์โหลดโมเดลใหม่หากไฟล์ครบ.
