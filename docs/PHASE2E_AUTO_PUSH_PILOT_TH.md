# RD CONNECT MariaDB — Phase 2E Push อัตโนมัติ (LAB Pilot เท่านั้น)

**สถานะ ณ ตอนสร้าง PR:** Code/Offline CI only. Production **NO_GO**, ไม่มีการเปิด Cron อัตโนมัติ, ไม่ส่งข้อมูลผู้ใช้จริง และ **ไม่ต้อง Migration** เพิ่มจากฐาน Phase 2D (26 ตาราง / 38 Foreign Keys)

## 1. มีอะไรใหม่

- เตรียมคำสั่ง `push:auto:run` ให้ใช้ผ่าน DirectAdmin Run JS Script หรือ Cron ในอนาคต แต่ **ปิดไว้โดยค่าเริ่มต้น**
- ส่งเฉพาะเหตุการณ์ `attendance_daily`, `attendance_reminder`, `truancy`, `late`, `behavior`, `score`
- `test_push` จะถูกตัดออกจากตัวส่งอัตโนมัติ และยังใช้ `push:test-send` ทดสอบแบบเดิมได้
- จำกัด **เฉพาะฐาน** `ratsadaa_rebuild_lab` และ **บัญชีทดลองที่ได้รับอนุญาตไม่เกิน 10 บัญชี**; ไม่มีโหมดส่งทั่วโรงเรียน
- การส่งอัตโนมัติทำได้เฉพาะ **07:00–20:00 น. เวลาไทย**, เลือกเฉพาะรายการที่สร้างใน **120 นาทีล่าสุด**, สูงสุด **4 คิวต่อรอบ**
- ใช้ Named Lock ร่วมกับตัวส่ง Phase 2D ป้องกันส่งสองโปรเซสพร้อมกัน
- ก่อนส่งรายอุปกรณ์ตรวจบัญชียังใช้งานอยู่, Push Subscription ยัง active, Preference ยังเปิด, สิทธิ์บทบาทสอดคล้องกับเหตุการณ์, ความเชื่อมโยงกับนักเรียน/ผู้ปกครองหรือครูที่ปรึกษายังมีอยู่
- ใช้ Receipt เดิม (accepted/retry/invalid/failed/skipped), Retry 429/5xx และปิดปลายทาง 404/410 ตาม Phase 2D
- เพิ่มหน้าสรุป **Push อัตโนมัติ (Phase 2E LAB)** ให้ Admin เห็นสถานะ/ช่วงเวลาที่อนุญาต/สรุปคิวแบบไม่เปิดเผยชื่อผู้รับหรือ Key

**ข้อจำกัด:** `accepted` คือผู้ให้บริการ Push รับคำขอ ไม่ใช่หลักฐานว่ามือถือแจ้งสำเร็จ การเชื่อมโยงสิทธิ์กับนักเรียน/ห้องเฉพาะเหตุการณ์ในอดีตยังต้องทดสอบเพิ่มก่อนขยายไปทั้งโรงเรียน; ขณะนี้ใช้รายชื่อบัญชีสมมติอย่างเคร่งครัด

## 2. การอัปเดตแบบสั้น (ไม่มี Migration)

1. เลือกสาขา `feature/phase2e-auto-push-pilot` ใน GitHub Desktop เมื่อ CI ผ่าน แล้ว Fetch/Pull.
2. WinSCP Sync ไฟล์ไป **เฉพาะ LAB** โดย **Delete OFF**, ไม่ทับ `.env`, `node_modules`, DB, backup หรือไฟล์ config ที่มี Secret.
3. Restart Node.js App เฉพาะ `rd-connect-rebuild-lab` และ Run JS Script → `update:check` **ครั้งเดียว**.
4. ลงชื่อเข้า Admin → เมนู **การแจ้งเตือน** จะเห็นส่วน Phase 2E สถานะ **ปิดอยู่** ตามค่าเริ่มต้น.

**อย่ารัน** `db:install`, `phase2d:apply`, `phase2:apply` หรือคำสั่ง Migration ใดซ้ำ

## 3. ขั้นทดสอบ Pilot เท่านั้น

ทำขั้นนี้เมื่อได้ตรวจสอบแล้วว่า **ทุกบัญชีใน allowlist เป็นบัญชีสมมติ มีเจ้าของอุปกรณ์ยินยอม และไม่ใช่ข้อมูลนักเรียนจริง**.
ตั้งชั่วคราวใน DirectAdmin Environment variables ของ LAB เท่านั้น:

```ini
RD_PUSH_AUTO_PILOT_ENABLED=1
RD_PUSH_AUTO_CONFIRM=ALLOW_PHASE2E_LAB_SYNTHETIC_AUTO_PUSH_ONLY
RD_PUSH_AUTO_TEST_ACCOUNT_IDS=<บัญชีสมมติที่ตรวจสอบแล้ว เช่น 12,13>
```

- ใช้ **VAPID ของ LAB ที่เคยส่ง Push ถึงมือถือทดลองผ่านแล้ว**: `RD_VAPID_PUBLIC`, `RD_VAPID_PRIVATE`, `RD_VAPID_SUBJECT`
- ไม่ส่ง Private Key ในแชต ไม่ใส่ไฟล์ GitHub ไม่สร้างคีย์ใหม่ถ้าไม่จำเป็น
- Save Environment variables, Restart LAB แล้วให้ Admin ดูสถานะ Phase 2E
- ใน DirectAdmin เลือก Run JS Script → **`push:auto:preview`** เพื่อตรวจสรุปคิวและบัญชีทดสอบแบบอ่านอย่างเดียว (ไม่ส่ง)
- ก่อนทดลองรัน **`push:auto:run`** ต้องสร้างเหตุการณ์ของบัญชีสมมติใน LAB (หรือคิวเหตุการณ์ที่ถูกต้องของบัญชีทดลองที่กำหนด) ภายใน 120 นาทีล่าสุด; ถ้าไม่มีคิวจะรายงาน `jobs:0` ซึ่งไม่ใช่ข้อผิดพลาด
- ทดสอบ `push:auto:run` แบบ **สั่งด้วยตนเอง** ในช่วง 07:00–20:00 น.; ถ้าสั่งนอกช่วงเวลาจะได้ `OUTSIDE_ALLOWED_BKK_HOURS` โดยไม่มีการส่ง
- ตัวส่งจะไม่แตะคิว `test_push` และคิวที่เก่ากว่า 120 นาทีหรือไม่อยู่ใน allowlist
- ถ้าได้ `service_accepted` ให้ตรวจเครื่องทดลองด้วยตนเองว่าแสดงแจ้งเตือนจริง

**ตอนนี้ยังห้ามตั้ง Cron ให้รันเอง** จนกว่าจะยืนยันกับเครื่องและบัญชีสมมติหลายบทบาท ผ่าน Retry, Preference OFF, 404/410, ยกเลิกสิทธิ์ครูที่ปรึกษา, สถานะพ้น 120 นาที และทดสอบ Lock/Concurrent กันเรียบร้อย

## 4. ตัวอย่างการเปิดใช้งาน Cron หลังผ่านการรับรองใน LAB เท่านั้น

*ยังไม่ให้ตั้ง Cron ในรอบนี้*. เมื่อมีหลักฐานทดสอบครบ สามารถนำคำสั่ง `push:auto:run` ไปลง Cron ของ DirectAdmin โดยแยกจาก `push:test-send`, แต่ยังคงจำกัดบัญชีทดลองและยังมี Env confirm + allowlist + time window เป็นตัวป้องกัน. ไม่ต้องส่ง Push ทุกครั้งที่ผู้ใช้กดบันทึก; บันทึกเพียงเข้าคิวใน Transaction เดิม

## 5. แนวทางตรวจสอบกรณีต่าง ๆ

| อาการ | การแปลผล |
|---|---|
| `auto_push_disabled` | Env enable ยังปิด / ยังไม่ Save |
| `auto_push_explicit_confirmation_required` | Confirmation ไม่ครบ — ไม่มีการส่ง |
| `synthetic_auto_recipient_allowlist_required` | ต้องกำหนด ID บัญชีทดลองถูกต้อง ไม่เกิน 10 |
| `OUTSIDE_ALLOWED_BKK_HOURS` | นอก 07:00–20:00 น. เวลาไทย ไม่มีการส่ง |
| `jobs:0` | ไม่มีคิวอนุญาตที่ยังใหม่และพร้อมส่ง |
| `status:BUSY_ANOTHER_DISPATCHER` | มีตัวส่ง Phase 2D/2E กำลังทำงาน — ไม่ส่งซ้อน |
| `service_accepted:1` | Push Service รับคำขอ ไม่ใช่การยืนยันว่าอุปกรณ์แสดง |
| `retry:1` | ให้รอเวลาที่ระบบกำหนดก่อนลองใหม่ด้วย `push:auto:run` ระหว่างทดสอบแบบ manual |
| `skipped` | อุปกรณ์/ผู้รับ/สิทธิ์ไม่ผ่านการตรวจ ณ เวลาส่ง |

## 6. ข้อจำกัดสำหรับการเปิดทั้งโรงเรียน

**ไม่ขยายให้ผู้ใช้จริงทั้ง 1,751 บัญชีโดยเปลี่ยนค่า Environment Variable เพียงค่าเดียว**. ต้องทดสอบคุณภาพ/ความเป็นส่วนตัว/อัตราการแจ้งเตือน/จุดเชื่อมโยงของผู้รับอย่างครบถ้วน แล้วทำ Release Gate และทบทวนการตั้งค่า Cron แยกต่างหาก

ความปลอดภัย: คงค่า Production NO_GO, ไม่เปลี่ยน SQLite เดิม, ไม่ย้ายฐานข้อมูล, ไม่เปิด Cron, ไม่อ้างว่า Web Push Service delivery เท่ากับผู้รับเปิดอ่าน.
