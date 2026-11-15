# RD Care: ธีมสีที่ผู้ดูแลระบบเลือกได้ (Theme Manager V9)

**ค่าเริ่มต้น: เขียวมรกต Emerald** พร้อม **ฟอนต์ Sarabun**
และตัวเลือกเพิ่มเติม แดงเลือดหมู / น้ำเงิน

## การใช้งาน
1. เข้าระบบด้วยบัญชี Admin
2. เปิดเมนู **ตั้งค่าระบบ** แล้วดูหัวข้อ **ธีมสีของระบบ RD Care**
3. คลิกตัวอย่างสีเพื่อทดลองบนหน้าปัจจุบัน ยังไม่มีการเปลี่ยนข้อมูลบนเซิร์ฟเวอร์
4. กด **บันทึกธีมให้ทั้งโรงเรียน**
5. ทุกบัญชี (Admin, ครู, นักเรียน, ผู้ปกครอง) ใช้สีเดียวกันหลังเปิดหน้า/รีเฟรชเว็บ
6. กด **ยกเลิกการทดลอง** เพื่อคืนค่าที่บันทึกล่าสุด

## ความปลอดภัย/สถาปัตยกรรม
- ใช้ตารางเดิม `app_settings` คีย์ `school_ui_theme` ไม่มี SQL migration
- บันทึกได้เฉพาะ Admin ผ่าน POST `/api/ui/theme`:
  cookie HttpOnly + CSRF เดิม + ตรวจกำหนดค่า allowlist `green|burgundy|ocean`
- การอ่าน GET `/api/ui/theme` ไม่ต้องเข้าสู่ระบบ เพราะส่งกลับเพียงชื่อธีม
  ไม่เปิดเผยการตั้งค่าอื่นหรือข้อมูลส่วนบุคคล
- ตรวจ LIVE/LAB write guard, บันทึก audit log เมื่อค่าเปลี่ยน
- ไม่กระทบสิทธิ์บัญชีหรือ API เช็กชื่อ พฤติกรรม/คะแนน DMC และรายงาน PDF
- สีสถานะ มาเรียน/ลา/มาสาย/ขาด ยังแยกตามความหมาย
- หน้าเว็บเดิมถ้าระบบธีมโหลดไม่ได้จะแสดงสีเขียวค่าเริ่มต้น ไม่บล็อก Login
- ธีมทุกแบบใช้ Sarabun (Google Fonts + ฟอนต์ไทยสำรอง)
- การเลือกเปลี่ยนเฉพาะ **โทนสีและองค์ประกอบหน้าจอ** ไม่เปลี่ยนค่าสถานะรายงาน

## ไฟล์ในรอบนี้
- `src/rd-care-theme-preferences.cjs`: validation + read/write + audit
- `src/server.cjs`: GET public theme + POST admin theme
- `src/rd-care-school-theme-live.js`: อ่าน/ใช้ธีม และแผง Admin ตั้งค่าระบบ
- `src/rd-care-school-theme-live.css`: Sarabun, ตัวเลือก และสี Ocean
- `src/legacy-preview.cjs`: โหลด CSS/JS และปิด V8 แดงเป็นค่าเริ่มต้น
- `tests/rd-care-theme-manager.test.cjs`: tests สำหรับสิทธิ์/ค่าที่อนุญาต/UI

## Deploy
1. GitHub Desktop: Fetch origin > Pull origin บน
   `feature/exact-original-ui-rar-20261104`
2. WinSCP: อัปโหลดจากโฟลเดอร์ `src` เฉพาะ
   `server.cjs`, `legacy-preview.cjs`, `rd-care-theme-preferences.cjs`,
   `rd-care-school-theme-live.js`, `rd-care-school-theme-live.css`
3. ตรวจว่าปลายทางเป็นโฟลเดอร์แอป Node.js ใน DirectAdmin ที่ใช้งานจริง
4. Restart Node Application และ Ctrl+Shift+R
5. ตรวจจาก Admin ว่ามีแผง **ธีมสีของระบบ RD Care** และสลับ/บันทึกได้
6. ลอง Refresh ด้วยบัญชีครูและผู้ปกครอง เพื่อยืนยันผล

**ไม่ต้องลบหรือซิงค์ไฟล์ทั้งโฟลเดอร์ และอย่าเขียนทับ .env**

## Rollback
คืน `src/server.cjs` และ `src/legacy-preview.cjs` เวอร์ชันก่อนอัปเดต
แล้ว Restart; ข้อมูลสีที่บันทึกไว้ใน app_settings จะไม่กระทบการใช้ระบบเดิม
และค่า default ในหน้าเว็บใหม่เป็นเขียวแม้ API ชั่วคราวติดต่อไม่ได้

## ข้อจำกัด
- การเปลี่ยนสีในแท็บอื่นไม่เกิดแบบ Push real-time; ต้องเปิดหน้าใหม่
- ผู้ใช้ที่เปิด Dark Mode จะยังคงพื้นมืดเพื่อความชัดเจนของข้อมูล
- ต้องตรวจ UI จริงหลัง Deploy: การทดสอบอัตโนมัติไม่ใช่การยืนยันว่าทุกหน้า
  บนมือถือไม่มีข้อความกลืนกับสีพื้น
