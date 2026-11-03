# RD CONNECT MariaDB — GitHub upload without SVG

ชุดนี้เหมือน Mainline 2026-11-03 โดยแปลง `public/brand.svg` เป็น `public/brand.png`
และปรับการอ้างอิงใน HTML, JS, Web Manifest, Server allowlist, Test และเอกสาร
**ไม่เปลี่ยนฐานข้อมูล, คำสั่งติดตั้ง Schema หรือ API**

## อัปโหลด
1. แตก ZIP บนคอมพิวเตอร์ก่อน อย่าอัปโหลด ZIP ทั้งก้อนขึ้นเว็บ GitHub
2. เปิด `yoottana-cyber/rd-connect-mariadb` (Private)
3. Add file > Upload files แล้วลากไฟล์และโฟลเดอร์ทั้งหมดจากโฟลเดอร์ที่แตกแล้ว
4. ถ้าอัปโหลดจำนวนมากล้มเหลว ให้แบ่ง 2–4 รอบ โดยเริ่มจากไฟล์ระดับบน, `public/`, `src/`, `scripts/` และ `tests/` + `docs/`
5. ตรวจว่า `public/brand.png` ปรากฏ และไม่มี `public/brand.svg`
6. Commit message: Initial RD CONNECT MariaDB mainline (PNG icon)

อย่าอัปโหลด `.env` ที่มีข้อมูลจริง, `node_modules`, สำรองฐานข้อมูล หรือข้อมูลนักเรียน
