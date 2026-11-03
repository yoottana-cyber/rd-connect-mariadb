# ติดตั้ง RD CONNECT Parity Phase 1 บน DirectAdmin LAB

## เป้าหมาย

`/home/ratsadaa/rd-connect-rebuild-lab/` — Application startup `app.js`
URL: `https://ratsada.ac.th/web/rd-connect-rebuild-lab/`
ฐานข้อมูล LAB เดิม: `ratsadaa_rebuild_lab`

**ไฟล์นี้คือ UI/API Patch ไม่ใช่เครื่องมือย้ายฐานหรือเปิด Production**

1. สร้าง Backup ของโฟลเดอร์แอปใน DirectAdmin รวมถึง `src/server.cjs`, `src/admin.cjs`, `src/service.cjs`, `public/app.js`, `public/index.html`, `public/style.css` และ Export ฐาน LAB ด้วย phpMyAdmin (เก็บในที่ปลอดภัย)
2. ใน Setup Node.js App ให้ **STOP APP เฉพาะ `rd-connect-rebuild-lab`**. อย่าหยุด RD CONNECT เดิม
3. เปิด File Manager `/home/ratsadaa/rd-connect-rebuild-lab/`, อัปโหลด **PATCH ZIP**, กด Extract โดยรักษา path จาก root แล้วอนุญาตเขียนทับไฟล์ที่ระบุ
4. ตรวจว่าไฟล์ใหม่ `src/operations.cjs` และ `public/parity.js` อยู่ตรงโฟลเดอร์. Startup ยังคง `app.js`
5. ใน Setup Node.js App กด START/RESTART แล้ว `Run JS Script` → `test`. ต้องผ่าน 66/66 (หรือมากกว่าตามรุ่น)
6. เรียก `/api/health`, หน้า Login, เข้า Admin แล้วทดสอบแท็บ "ครูและบุคลากร", "ทะเบียนนักเรียน", "ครูที่ปรึกษา" และ "รายงานเช็คชื่อ" ด้วยข้อมูลทดลองเท่านั้น
7. หากพบ 500/หน้าขาว ให้คืนไฟล์จาก backup, Restart, รัน `npm test` และส่ง Error Log โดยปิดบังความลับ

**ห้าม:** `db:install`, `admin:create`, `ALTER DATABASE`, นำเข้ารายชื่อจริง, แก้ฐาน SQLite/Worker เดิม, เปลี่ยน Origin/VAPID โดยไม่มีเหตุผล

## GitHub

ZIP ชุด `FULL_SOURCE` มีทั้งโค้ดและ `.github/workflows/check.yml` ไว้เป็นต้นทางหลักสำหรับ repo `rd-connect-mariadb` (Private). ถ้า GitHub browser upload โยน Error ให้แตก ZIP แล้วใช้ `git` ใน PowerShell เพื่อ push แทน.
