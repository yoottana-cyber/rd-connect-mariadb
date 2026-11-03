# RD CONNECT REBUILD — ปรับฟอนต์ไทย Prompt (V1)

สำหรับ RD CONNECT **Rebuild LAB** เท่านั้น ที่ `/home/ratsadaa/rd-connect-rebuild-lab/` ใช้ฐาน `ratsadaa_rebuild_lab` ไม่เกี่ยวกับระบบเดิม.

## เปลี่ยนอะไร

- โหลดฟอนต์ **Prompt** จาก Google Fonts เหมือน RD CONNECT เดิมใน GitHub
- ใช้ฟอนต์ไทยอย่างสม่ำเสมอทั้งหัวข้อ ตาราง ฟอร์ม ปุ่ม แถบเมนู Desktop/Mobile
- ปรับน้ำหนักตัวอักษรและระยะบรรทัดเพื่ออ่านภาษาไทยง่ายขึ้น
- หากโหลด Google Fonts ไม่ได้ ระบบจะใช้ Sarabun / Noto Sans Thai / Tahoma / ฟอนต์ระบบแทน
- คง URL เส้นทาง API, การยืนยันตัวตน, ฐานข้อมูล และข้อมูลทั้งหมดเหมือนเดิม

## ไฟล์ที่ติดตั้ง

- `public/index.html` — เพิ่มลิงก์โหลด Prompt และ `font.css` จากเว็บไซต์เดียวกัน
- `public/font.css` — กฎเรื่องฟอนต์ที่โหลดทับ CSS เดิม
- `src/server.cjs` — อนุญาต route เฉพาะ `/font.css` และเพิ่ม Content-Security-Policy เฉพาะ Google Fonts ใน style-src/font-src; ค่า script-src/connect-src รวมถึงการป้องกัน API **ไม่เปลี่ยน**
- `tests/rd-font-thai.test.cjs` — ตรวจการตั้งค่าฟอนต์และ CSP แบบออฟไลน์

ไม่ได้แนบไฟล์ฟอนต์ ไม่มี `public/app.js`, `public/style.css`, `app.js` ระดับราก, ฐานข้อมูล หรือ Environment Variables ใน ZIP

## ติดตั้ง DirectAdmin

1. สำรองไฟล์ `public/index.html` และ `src/server.cjs` ที่อยู่ในระบบ **Rebuild LAB** ขณะนี้ก่อน โดยเก็บไว้ที่ปลอดภัยนอก `public/` พร้อมจดวันที่สำรอง
2. เข้า File Manager ไปที่ `/home/ratsadaa/rd-connect-rebuild-lab/` (Application Root)
3. Upload ZIP และ Extract **ใน Application Root** ให้ได้ `public/font.css`, `public/index.html`, `src/server.cjs` และ `tests/rd-font-thai.test.cjs` (ห้าม Extract เข้า `public/` โดยตรง)
4. ยืนยันเขียนทับเฉพาะ `public/index.html` และ `src/server.cjs` ตรวจให้แน่ใจว่าใน App Root ยังคงมี `app.js` ของเดิมอยู่
5. ที่ Setup Node.js App ตรวจ `Application startup file = app.js` แล้วกด Restart เฉพาะ Rebuild LAB
6. เลือก Run JS Script -> `test` ต้อง `fail 0`; ชุดทดสอบจะเพิ่ม 4 รายการ
7. เปิด `https://ratsada.ac.th/web/rd-connect-rebuild-lab/` แบบ Private/Incognito หรือ Ctrl+F5 และตรวจฟอนต์หน้า Login/Dashboard/มือถือ
8. ตรวจ `/api/health` ยังคงตอบ `ok:true`, `production_ready:false`

## สิ่งที่ควรทราบ

Google Fonts เป็นแหล่งโหลดไฟล์ฟอนต์ภายนอก เบราว์เซอร์ต้องเชื่อมต่อ `fonts.googleapis.com` และ `fonts.gstatic.com` ได้ ระบบไม่ส่งข้อมูลนักเรียนหรือรหัสผ่านไปยังบริการนี้ และลิงก์สไตล์ตั้ง `referrerpolicy=no-referrer` แต่ผู้ให้บริการจะเห็นข้อมูลการเชื่อมต่อปกติ (เช่น IP) หากโรงเรียนต้องการปิดการร้องขอภายนอก ให้ใช้ฟอนต์ fallback หรือขอเวอร์ชันแบบไม่พึ่ง Google Fonts.

## ย้อนกลับ

คืน `public/index.html` และ `src/server.cjs` จากไฟล์สำรอง แล้วลบ `public/font.css` (และไฟล์ทดสอบใหม่ถ้าต้องการ) กด Restart เฉพาะ Rebuild LAB. อย่าใช้ `db:install` ในการแก้ปัญหาหน้าเว็บ.

LAB ONLY / production NO_GO. ชุดทดสอบออฟไลน์ไม่ใช่การรับรองผลหลังติดตั้งบนโฮสต์จริง.
