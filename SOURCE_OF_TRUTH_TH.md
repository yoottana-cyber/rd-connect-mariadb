# RD CONNECT — MAINLINE สำหรับพัฒนาต่อ (Node.js + MariaDB)

**ทิศทางการพัฒนาใหม่:** ใช้ Rebuild นี้เป็นฐานโค้ดหลักต่อจากนี้; `rd-care` / ระบบ SQLite/Worker เดิมเก็บไว้เป็นระบบอ้างอิงและย้อนกลับเท่านั้น ห้าม Deploy ทับระบบเดิมโดยไม่ได้เตรียมแผนย้ายและทดสอบครบ

## สภาพแวดล้อมที่ตรวจแล้ว ณ 3 พ.ย. 2569

- Application Root: `/home/ratsadaa/rd-connect-rebuild-lab/`
- Application URL: `https://ratsada.ac.th/web/rd-connect-rebuild-lab/`
- Startup: `app.js` (ห้ามใช้ `maintenance.cjs` เมื่อเปิดเว็บใช้งาน)
- MariaDB LAB: `ratsadaa_rebuild_lab`
- Schema: 21 InnoDB tables / 29 FKs / 48 classroom labels
- Admin bootstrap ผ่าน, `db:verify` ผ่าน, `live:check` บนเซิร์ฟเวอร์จริง PASS 11/11
- ปัจจุบันเป็น **LAB/PRODUCTION NO_GO**; ชุดตรวจ 11/11 เป็น read-only และยังไม่ยืนยันครบทุก workflow

## ซอร์สหลักที่รวมไว้ในชุดนี้

- ฐาน `RD_CONNECT_REBUILD_CLEAN_MARIADB_WEB_V1`
- `RD_CONNECT_REBUILD_DB_DIAGNOSTIC_V1`
- `RD_CONNECT_REBUILD_REAL_LAB_CHECK_V1`
- `RD_CONNECT_REBUILD_UI_MATCH_GITHUB_V2`
- `RD_CONNECT_REBUILD_PROMPT_FONT_PATCH_V1`
- คำสั่ง `package.json` รวมครบทุกชุดโดยไม่ต้องเติมเองอีก

## วิธีนำไปเป็น Repository หลัก

1. สร้าง GitHub Repository ใหม่ชื่อ `rd-connect-mariadb` เป็น **Private**, แยกจาก `rd-care` เก่า
2. อัปโหลดไฟล์และโฟลเดอร์จาก ZIP นี้โดยคงโครงสร้าง root (เช่น `app.js`, `public`, `src`, `db`, `scripts`, `tests`, `package.json`)
3. ห้ามอัปโหลด `.env` จริง, credentials, ไฟล์ฐานจริงหรือข้อมูลนักเรียน
4. หลังจากนี้แก้ไขบน repository ใหม่เท่านั้น ทดสอบใน branch ก่อนรวม `main`, แล้วค่อยอัปโหลดเฉพาะไฟล์ที่เปลี่ยนไปยัง DirectAdmin LAB
5. การปล่อยขึ้น LAB ให้สำรองไฟล์เดิมและมีแผนย้อนกลับเสมอ; ห้ามรัน `db:install` ซ้ำเพราะ Schema ถูกติดตั้งแล้ว

## คำสั่งตรวจ

- `npm test`: ชุดทดสอบออฟไลน์ของ source
- `npm run db:verify`: ตรวจโครงสร้าง DB จริง (ต้องตั้งค่า env)
- `npm run db:diagnose`: ตรวจการเชื่อมต่อ/ฐานแบบอ่านอย่างเดียว
- `npm run live:check`: ทดสอบ MariaDB จริง + HTTPS/API แบบอ่านอย่างเดียว
- `npm run release:gate`: คงข้อจำกัดและ guard ของรุ่นทดลอง

## ขอบเขต/คุณสมบัติที่ยังไม่ควรสรุปว่าพร้อมใช้

- การทดสอบการเขียนข้อมูล การเช็คชื่อหลายครู/หลายคาบ การแจ้งเตือน Push และ idempotency
- การทดสอบสิทธิ์นักเรียน/ผู้ปกครองด้วยข้อมูลสมมติครบเส้นทาง
- Load / concurrency tests, backup-restore บนสำเนาแยก, logs/monitoring, audit และขั้นตอน release
- ระบบนำเข้าข้อมูลจริงและการย้ายจาก SQLite จำเป็นต้องทำเป็นกระบวนการแยกและตรวจ reconciliation ก่อนเปิดใช้จริง

## การนำ ZIP นี้ไปใช้งาน

ชุดนี้เป็น **snapshot สำหรับเก็บ source ใน GitHub เป็นหลัก** ไม่ใช่ hotfix ที่จำเป็นต้องอัปโหลดทับเว็บที่ทำงานอยู่ทันที โดยเฉพาะอย่างยิ่งหากมีการแก้ไฟล์บน DirectAdmin หลังจากแพตช์สุดท้าย ต้องเปรียบเทียบกับไฟล์ปัจจุบันก่อน Deploy

## Mainline Parity Phase 1 (3 พ.ย. 2569)

ชุดนี้เพิ่ม `src/operations.cjs` และ `public/parity.js` บน Schema 21 ตารางเดิม โดยไม่มี DDL เพิ่ม. การทดสอบออฟไลน์รวม 66/66 ผ่าน, มีการจำลอง Browser หน้าจอคอมและมือถือ. **ยังไม่ทดสอบ API ใหม่กับ MariaDB จริง**. รายละเอียดความสามารถและสิ่งที่ยังไม่เสร็จอ่าน `docs/PARITY_STATUS_TH.md`.
