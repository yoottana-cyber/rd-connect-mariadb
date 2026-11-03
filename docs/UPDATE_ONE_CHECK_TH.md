# RD CONNECT MariaDB — อัปเดตแบบง่าย (LAB, Phase 2D)

**เป้าหมาย:** ลดการรันคำสั่งซ้ำใน DirectAdmin. การทดสอบโค้ดออฟไลน์เกิดบน **GitHub Actions** อัตโนมัติทุก PR และทุก Push ไป main. LAB ยังมีสถานะ **Production NO_GO**.

## แยกวิธีอัปเดตตามการเปลี่ยนแปลง

| สิ่งที่แก้ | งานฝั่งคุณ |
| --- | --- |
| CSS / ไฟล์ JS ฝั่งหน้าเว็บเท่านั้น | GitHub Desktop Fetch/Pull → WinSCP Sync (ปิด Delete) → Reload หน้าเว็บ |
| Node.js / API | Fetch/Pull → Sync → Restart เฉพาะแอป LAB → รัน `update:check` **ครั้งเดียว** |
| MariaDB schema / Migration | Backup DB + ทดสอบ Restore → Sync → Preflight → Apply Migration **ครั้งเดียว** → Restart → `update:check` **ครั้งเดียว** |
| กำลังเตรียม Production | ตรวจเชิงลึก, integration, privacy, concurrency, Push จริง, backup & restore แยกตาม release gate |

**ใช้กับ Phase 2D:** ผู้ใช้ติดตั้งสำเร็จ 26 ตาราง / 38 FK แล้ว **ไม่ต้องรัน** `phase2d:apply` ซ้ำ. ไม่ต้องรัน `db:install` หรือ `admin:create` อีก.

## ตรวจหลังอัปเดตในหนึ่งคำสั่ง

**DirectAdmin → Setup Node.js App → Run JS Script → `update:check`**

หรือผ่าน Node CLI:

```bash
npm run update:check
```

ผลสำเร็จตัวอย่าง (จำนวนอุปกรณ์/คิวจริงอาจต่างกัน):

```text
RD_CONNECT_UPDATE_CHECK={"result":"PASS","suite":"RD_CONNECT_LAB_UPDATE_CHECK_V1","target":"ratsadaa_rebuild_lab","schema":{"tables":26,"fks":38},"https":"11/11","active_push_devices":0,"push_outbox":[],"push_receipts":[],"sql_writes":false,"send_push":false,"production":"NO_GO"}
```

สคริปต์ตรวจ:
- ฐานข้อมูลต้องเป็น `ratsadaa_rebuild_lab`, HTTPS origin `https://ratsada.ac.th` และ mount `/web/rd-connect-rebuild-lab`
- Schema และ checksum + 26 ตาราง / 38 FK; admin และ 48 ห้อง
- HTTPS หน้าแรก, health check, API ปฏิเสธผู้ไม่ล็อกอิน, ป้องกัน cross origin
- นับสถานะคิวและ receipt ของ Push แต่ **ไม่เรียก `push:dispatch`** และไม่พิมพ์ Endpoint/Keys/ข้อมูลนักเรียน
- ถ้าขั้นใดล้มเหลว จะแสดง `result=BLOCKED`, stage/reason พร้อม exit code ไม่สำเร็จเพื่อให้หยุดก่อนเปิดใช้งาน

## การ Sync ที่ต้องระวัง

จาก GitHub Desktop ต้องเลือก Repository `rd-connect-mariadb` และสาขาที่มีโค้ดล่าสุดที่อนุมัติ. สาขา `feature/mariadb-push-phase2d` ยังเป็น Draft PR และ **ยังไม่ Merge ไป main**.

Sync ผ่าน WinSCP Local → Remote ที่ `/home/ratsadaa/rd-connect-rebuild-lab/` โดยดู Preview, **Delete Remote Files OFF**, Exclude `.env`, `node_modules`, `.git`, `.github`, ไฟล์ database, logs, backups และข้อมูลจริง

ตัวแปร `RD_PHASE2D_CONFIRM` ใช้เฉพาะตอน Apply; เมื่อสำเร็จแล้วต้องลบและ Save.

## การทดสอบ Push จริง (แยกจาก update:check)

`update:check` **ไม่ส่ง Push** และไม่บอกว่ามือถือได้รับแจ้งเตือนจริง. ก่อนทดสอบส่งต้อง:
1. ใช้เฉพาะบัญชีสมมติและอุปกรณ์ที่ยินยอมเข้าร่วมทดสอบ
2. ตั้ง Allowlist `RD_PUSH_TEST_ACCOUNT_IDS` และ confirmation `RD_PUSH_DISPATCH_CONFIRM` ชั่วคราวตามคู่มือ Phase 2D
3. รัน `push:dispatch` ด้วยตนเอง เมื่อมั่นใจว่า Outbox ไม่มีข้อมูลจริงที่จะได้รับผลกระทบ
4. ตรวจข้อความและสถานะบนอุปกรณ์จริง; ผล `accepted` แปลว่า Push Service รับคำขอ ไม่ใช่คนอ่าน
5. ลบตัวแปรยืนยันหลังทดสอบ และ **ยังไม่เปิด Cron ส่งอัตโนมัติ**

ดูเพิ่ม `docs/PHASE2D_PUSH_DEPLOY_TH.md`.

## กรณีไม่ผ่าน

- `unexpected_lab_target`: หยุดและตรวจ ENV/URL/DB; ห้ามเปลี่ยน target เป็นฐานเดิม
- `stage=HTTPS_OR_SCHEMA`: เช็กว่า Restart หลังอัปเดต Node แล้ว, web route/SSL/Passenger/ฐาน
- `stage=PHASE2D_SCHEMA`: หยุด ตรวจว่าอยู่ 26 ตาราง/38 FK และ marker ไม่ใช่ฐานเก่า; ห้ามกด Apply ซ้ำโดยไม่วินิจฉัย
- `stage=PHASE2D_PUSH`: ตรวจสิทธิ์อ่านตาราง receipt/queue และ DB connection

**สำคัญ:** ถ้าทุกขั้นผ่าน ไม่จำเป็นต้องรัน `phase2d:verify`, `db:verify`, `live:check`, `phase2d:push-check` ซ้ำทันที. หากต้องการวินิจฉัยเฉพาะเรื่อง ค่อยเรียกเครื่องมือรายตัวครับ
