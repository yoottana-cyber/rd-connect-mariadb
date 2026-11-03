# RD CONNECT — MariaDB Rebuild (Development Mainline)

ระบบใหม่ที่ใช้พัฒนาต่อจาก RD CONNECT เดิม: Node.js 24 + MariaDB, แยกโปรเจกต์/ฐานข้อมูลจาก SQLite/Worker เดิมทั้งหมด

**สถานะ 3 พฤศจิกายน 2569:** LAB ONLY / Production `NO_GO` แม้การติดตั้ง Schema, Admin, Health, Live Read-Only Check บน DirectAdmin ผ่านแล้ว ยังไม่ผ่านการทดสอบทุกฟังก์ชันสำหรับการใช้งานจริงทั้งโรงเรียน

**อ่าน [SOURCE_OF_TRUTH_TH.md](SOURCE_OF_TRUTH_TH.md) ก่อนแก้หรือ Deploy.**

## โครงสร้าง

- `app.js` — DirectAdmin Application startup file
- `src/` — API, auth, permission checks, database access, business services
- `public/` — UI ที่ปรับเทียบ RD CONNECT เดิม พร้อมฟอนต์ Prompt
- `db/001_schema.sql` — ฐาน MariaDB LAB รุ่นใหม่, **ห้ามรันซ้ำกับฐานที่ติดตั้งไปแล้ว**
- `scripts/` — schema check/verify, DB diagnosis, live read-only checks
- `tests/` — regression tests

## คำสั่งพัฒนา

```shell
npm install
npm test
npm run db:diagnose
npm run db:verify
npm run live:check
```

ไม่ควรใช้ `db:install`, `admin:create` ซ้ำในฐาน LAB ปัจจุบัน. คำสั่ง `db:diagnose`, `db:verify`, `live:check` ต้องอาศัย environment variables ของแอปที่ตั้งแยกจาก GitHub และไม่มีไฟล์รหัสผ่านอยู่ใน repository.

## Deployment

สร้าง private GitHub repo ใหม่ เช่น `rd-connect-mariadb`; อัปโหลด source เป็น baseline. ทดสอบการเปลี่ยนแปลงใน branch ใหม่ และ Deploy เฉพาะไฟล์ที่เปลี่ยนไปยัง `rd-connect-rebuild-lab` เท่านั้น พร้อม backup/rollback. **ห้าม Deploy ทับเว็บไซต์หรือฐาน SQLite เดิมโดยอัตโนมัติ.**

## Parity Phase 1 (3 พฤศจิกายน 2569)

มีการเพิ่มหน้าจัดการครู/นักเรียน/ครูที่ปรึกษา/Portal, รายงานการเช็คชื่อ, การนำเข้า CSV แบบรวม และข้อจำกัดการปรับคะแนนพฤติกรรม. อ่าน [docs/PARITY_STATUS_TH.md](docs/PARITY_STATUS_TH.md) และ [DEPLOY_PARITY_PHASE1_TH.md](DEPLOY_PARITY_PHASE1_TH.md) ก่อนนำขึ้น DirectAdmin. **ยังไม่ครบเท่าเว็บ RD CONNECT เดิม** และยังคง `Production NO_GO`.


## Phase 2B + 2C (LAB only)

เตรียมสิทธิ์ครูหลายหน้าที่/หัวหน้าระดับ + ศูนย์ติดตามการเช็คชื่อและแจ้งเตือน, พร้อม Migration 4 ตาราง, 7 FK. **อย่า Sync โค้ดใหม่ก่อน Backup และแผนติดตั้ง Migration:** อ่าน `docs/PHASE2_BIG_DEPLOY_TH.md`.
