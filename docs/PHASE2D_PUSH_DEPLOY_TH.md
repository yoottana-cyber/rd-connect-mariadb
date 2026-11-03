# RD CONNECT MariaDB Phase 2D — Push Notification LAB ONLY

**ต้นฉบับสำหรับเทียบฟังก์ชัน:** `rd-care` สาขา `feature/school-root-subdomain` commit `986f01251185b021c38bae6ea29a6ff7daea9509`.

**เป้าหมาย:** โครงการ `rd-connect-mariadb`, ฐาน `ratsadaa_rebuild_lab` (Phase 2B + 2C 25 ตาราง / 36 FK).
**สถานะ:** PR / LAB ONLY / Production **NO_GO**. ห้ามเปิดส่ง Push อัตโนมัติให้บุคลากร/เด็กจริงก่อนผ่านรับรอง.

## สิ่งที่เพิ่ม

- `push_delivery_receipts`: 1 ตาราง 2 FK สำหรับสถานะ Push รายอุปกรณ์ (รวม 26 ตาราง / 38 FK)
- ระบุสถานะ `accepted` = **Push Service รับคำขอ HTTP 2xx** ไม่ใช่การยืนยันว่าได้รับบนมือถือ
- ส่งได้เฉพาะบัญชีสมมติที่ระบุรหัสบัญชีอนุญาตไว้ชัดเจนใน `RD_PUSH_TEST_ACCOUNT_IDS` (ไม่เกิน 10)
- ตัวส่งงานใช้ MariaDB `GET_LOCK` กันการส่งพร้อมกัน 2 งาน; ไม่เปิดอัตโนมัติเมื่อ Restart
- เก็บผลสำเร็จ/HTTP error แต่ไม่เก็บ Endpoints, VAPID หรือชื่อเด็กลง Log
- Retry เฉพาะ 408/425/429/5xx/ข้อผิดพลาดเครือข่าย: สูงสุด 5 ครั้ง, รอ 30/60/120/240 วินาทีและเพดาน 3600 วินาที; หากอุปกรณ์ตอบ 404/410 จะปิดรับอุปกรณ์นั้น
- ตรวจสถานะบัญชี อุปกรณ์ และการยินยอมรับเหตุการณ์ **ก่อนส่งแต่ละรายการ**; เปลี่ยนสิทธิ์แล้วรอบต่อไปไม่ส่ง
- ผู้ใช้ดูอุปกรณ์ตนเอง/ปิดรับเป็นเครื่องได้; Admin ดูยอดรวม 7 วัน (ไม่มี Endpoint หรือ PII)
- PWA click เปิดเฉพาะขอบเขตเว็บของโรงเรียน และใช้ Tag ตามเลขงานเพื่อลดการแสดงแจ้งเตือนซ้ำ

## ข้อจำกัดด้านความถูกต้อง

- Push Web API **ไม่ยืนยันว่าอุปกรณ์แสดง notification หรือมีคนอ่าน** จึงใช้ชื่อสถานะ `accepted` / `service_accepted`.
- ในความผิดพลาดระหว่าง HTTP acceptance กับการบันทึก Receipt อาจเกิดส่งซ้ำได้ (at-least-once); Service Worker Tag ช่วยลดการแสดงซ้ำ แต่ไม่ใช่ exactly-once guarantee.
- คิวเก่าที่มี `state='processing'` โดยไม่มี Receipt ต้องวินิจฉัยแยก ไม่ควรปรับด้วยคำสั่ง SQL แบบสุ่ม
- เฉพาะ endpoint Push Service ที่อนุญาต (Chrome/Firebase, Firefox/Mozilla, Apple, Windows) เพื่อจำกัด SSRF; หากเบราว์เซอร์ใช้ผู้ให้บริการอื่นจะตอบ `unsupported_push_service` แทนการส่งไป URL แปลกปลอม
- ยังไม่รวมระบบรับทราบการอ่านจากฝั่งอุปกรณ์ / delivery receipt จาก OS และยังไม่เปิด Cron จริง

## เตรียมติดตั้งบน LAB

**สำคัญ:** อย่า Synchronize branch นี้แล้ว Restart ก่อนติดตั้ง Migration เพราะ Server จะตรวจ marker `phase2d_push_receipts_v1` และไม่เริ่มทำงานหากไม่ครบ

1. ผ่านการทดสอบ Phase 2B + 2C ทุกขั้นตอนแล้วและสำรองฐาน `ratsadaa_rebuild_lab` และ Application Root ตรวจว่าไฟล์สำรองใช้กู้คืนได้
2. ปิดเว็บ LAB ระหว่าง Migration (อย่าแตะ SQLite เดิม) และตรวจว่า `push:dispatch` กับ `reminder:cron` จากรุ่นเก่า **ยังไม่มี Cron เปิดใช้งาน**
3. เมื่อ PR ผ่าน CI, ทบทวนและ Merge ตามลำดับแล้ว ให้ GitHub Desktop เลือก branch ที่มี commit Phase2D; Fetch/Pull แล้ว WinSCP Sync Local → Remote โดย **ปิด Delete** และ Exclude `.env`, `.git`, `node_modules`, backups
4. Run JS Script `phase2d:preflight` คาดว่าจะได้ `stage=baseline`, 25 ตาราง / 36 FK
5. ตั้ง Env ชั่วคราว `RD_PHASE2D_CONFIRM=APPLY_PHASE2D_TO_RATSADAA_REBUILD_LAB_ONLY`
6. Run JS Script `phase2d:apply` **ครั้งเดียว** คาดว่า `RD_PHASE2D_APPLY_PASS` / 26 ตาราง / 38 FK
7. ลบ Env `RD_PHASE2D_CONFIRM` ทันที
8. Run JS Script `phase2d:verify`, `db:verify`, `test` จากนั้น Restart แล้ว `live:check`; ยืนยันหน้า Admin/ครู/นักเรียน/ผู้ปกครองด้วยข้อมูลสมมติ
9. Run JS Script `phase2d:push-check` เพื่อดูยอดคิวและใบส่งแบบอ่านอย่างเดียว
10. สมัคร Push ด้วยบัญชีสมมติและอุปกรณ์ทดสอบที่โรงเรียนมีสิทธิ์ควบคุม **ก่อน** เปิดส่งจริง

**ห้าม** ใช้ `db:install` หรือ `admin:create` กับฐานที่ติดตั้งแล้ว; หาก apply ล้มเหลว ให้ STOP ตรวจตาราง/FK/marker และสำรอง เพราะ MariaDB DDL ไม่ rollback ตาม Transaction ปกติ

## ทดสอบส่งด้วยบัญชีสมมติ (ครั้งเดียวก่อนเปิด Cron)

ในการทดสอบ Push จริงบน LAB ให้ผู้ดูแลตรวจเลข Account ID จากฐานทดลองเป็นบัญชีสมมติ (ห้ามเดาเลข ID) จากนั้นตั้ง Env ชั่วคราว:

```ini
RD_PUSH_DISPATCH_CONFIRM=ALLOW_RATSADAA_REBUILD_LAB_PUSH_PHASE2D_ONLY
RD_PUSH_TEST_ACCOUNT_IDS=<รหัสบัญชีสมมติจาก LAB เช่น 12,13>
RD_VAPID_PUBLIC=<ค่าเดิมที่ตั้งใน LAB>
RD_VAPID_PRIVATE=<ค่าเดิมที่ตั้งใน LAB>
RD_VAPID_SUBJECT=mailto:<อีเมลติดต่อผู้ดูแล>
```

**ไม่ต้องส่งค่า VAPID_PRIVATE หรือรหัสผ่านมาทางแชต** ให้ตั้งใน DirectAdmin เท่านั้น

ตรวจว่า Outbox เป็นข้อมูลทดลองสำหรับบัญชีที่ระบุเท่านั้น แล้วจึงรัน `push:dispatch` ด้วย Run JS Script **ด้วยตนเอง**. ดูผล `RD_PHASE2D_PUSH_REPORT` โดยแยกจำนวน service_accepted/retry/invalid/failed; ตรวจการแจ้งเตือนบนอุปกรณ์ทดลองจริง และทดสอบ preference OFF, logout/in, ปิดรับอุปกรณ์, 404/410, 429/5xx ใน mock ก่อน

ลบ Env สองตัว `RD_PUSH_DISPATCH_CONFIRM` และ `RD_PUSH_TEST_ACCOUNT_IDS` ทันทีหลังจบทดสอบ หากไม่ได้ใช้ตรวจซ้ำ; **อย่าตั้ง Cron Push อัตโนมัติในช่วงนี้**.

## การยืนยันผลก่อนเผยแพร่

- `npm test` ผ่าน และการตรวจ Schema 26/38 สำเร็จ
- บัญชีที่ไม่อนุญาตไม่ถูกส่ง Push
- หลังปิด preference/อุปกรณ์ไม่มีการส่งใหม่ถึงอุปกรณ์นั้น
- ภายหลัง 404/410 อุปกรณ์ถูกปิดโดยไม่ต้องแก้ฐานเอง
- Retry ยังทำตามเวลาและไม่ทำให้มีคิวซ้ำในช่วงที่ Push Service ตอบช้า
- API ของแต่ละบัญชีไม่เปิดเผย Subscription Endpoint, Crypto Keys หรือข้อมูลเด็กอื่น
- ทดสอบ Chrome Android / Safari iOS ที่รองรับจริง และออกแบบการส่งให้มีข้อมูลเท่าที่จำเป็น

**ไม่เปิด Production** จนกว่าจะผ่านการทดสอบอุปกรณ์, สิทธิ์, concurrency, recovery และการติดตามคิวอย่างครบถ้วน
