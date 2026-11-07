# RD CONNECT — ตรวจไฟล์ที่นำลงจากเว็บจริง 8 รายการ (7 พฤศจิกายน 2569)

**ที่มา:** ไฟล์ที่ผู้ใช้นำจาก `/rd-connect-rebuild-lab/src/` มาเก็บใน `RD-LIVE-8-FILES.zip` แล้วส่งให้ตรวจ  
**GitHub ที่เทียบ:** `yoottana-cyber/rd-connect-mariadb` สาขา `feature/exact-original-ui-rar-20261104`

## ผลตรวจ (ไม่แก้ Runtime)

ใช้การตรวจโครงสร้าง ZIP, SHA-256, Git blob SHA-1, `node --check` ของไฟล์ทั้งแปด และตรวจ source ฝั่ง GitHub. ไฟล์ทั้งหมดผ่าน JavaScript syntax check. **การผ่าน syntax ไม่ได้ยืนยันว่าโมดูลทำงานกับ MariaDB หรือใช้ในเว็บจริงสำเร็จ.**

| ไฟล์ใน ZIP | ผลเทียบ/บทบาท | ข้อเสนอ |
|---|---|---|
| `core.cjs` | Git blob SHA-1 `b19a45e65aa9abe343b1c48ef05ab8ee94d5358a` ตรงกับ GitHub สาขาปัจจุบันแบบ byte-for-byte | ไม่ต้อง merge หรือ overwrite |
| `database.cjs` | Git blob SHA-1 `c64575bf8c8d00441c166a96fa82d35b4ccb09a0` ตรงกับ GitHub สาขาปัจจุบันแบบ byte-for-byte | ไม่ต้อง merge หรือ overwrite |
| `attendance-monitor.cjs` | แยก reminder settings เป็น `school_reminder_*`; อ่าน/เขียน `attendance_reminder_runs` และ `school_non_attendance_days`. โค้ดปัจจุบันมี `legacy-attendance-reminders.cjs` และใช้ `school_attrem_*` / การทำงานคนละรูปแบบ | **ไม่ merge ทันที**; ตรวจความเทียบเท่าของการเตือนและ schema ก่อน |
| `staff-duties.cjs` | รองรับ `staff_affairs_assignments`, `grade_level_heads`, `affairs_duty`, `head_grades`. ระบบปัจจุบันเก็บหัวหน้าระดับใน `app_settings school_grade_head_*`; active account middleware ยังไม่ได้โหลด `affairs_duty/head_grades` จากตารางที่โมดูลคาด | **ไม่เปิด route/สิทธิ์ทันที**; ต้องออกแบบการย้ายสิทธิ์และตรวจ schema |
| `push-auto-pilot.cjs` | จำกัดฐาน `ratsadaa_rebuild_lab`, synthetic allowlist และต้องผ่าน schema count `26 tables / 38 FKs`. มีสวิตช์ที่ปิดโดยปริยาย | เก็บเป็นหลักฐาน LAB; **ห้ามเปิดส่งควบคู่ Live** |
| `push-delivery.cjs` | ตัวส่ง Push รุ่น LAB ใช้ `notification_outbox` และ `push_delivery_receipts` เดียวกับตัวส่ง `legacy-push-delivery-live.cjs` แต่มี state/claim/retry flow อีกชุด | **ไม่เชื่อมเข้าตัวส่งปัจจุบัน**; เสี่ยงประมวลผลคิวเดียวกันซ้ำ/แข่งขัน |
| `push-immediate.cjs` | Trigger ไปยัง `push-auto-pilot.cjs` ซึ่งยังจำกัด synthetic lab; เซิร์ฟเวอร์ปัจจุบันมี `startLivePushWorker` อยู่แล้ว | เก็บเป็นหลักฐาน; ไม่เปิด trigger คู่กัน |
| `push-test-lab.cjs` | คำขอทดสอบ synthetic LAB เท่านั้น. โค้ดปัจจุบันมี `legacy-push-devices-live.cjs` พร้อม push test และ diagnostics | ไม่ merge โหมดทดสอบ LAB เข้า Live |

**หกไฟล์ที่ไม่มีใน GitHub สาขานี้** ต้องเก็บ ZIP ไว้เพื่ออ้างอิง ไม่จำเป็นต้องนำกลับเข้ารันเพียงเพราะพบในโฟลเดอร์บนเซิร์ฟเวอร์. ทั้งนี้ `server.cjs` ในสาขา GitHub ที่ตรวจ **ไม่ได้ import ชื่อทั้งหกโมดูลโดยตรง**; ยังไม่ได้ตรวจไฟล์ `server.cjs` ที่รันจริงจากตัวเซิร์ฟเวอร์เป็น byte-for-byte จึงไม่สรุปว่าการมีไฟล์บนเซิร์ฟเวอร์ไม่ก่อผลใด ๆ.

## จุดที่ต้องระวัง

- ตาราง `staff_affairs_assignments`, `grade_level_heads`, `attendance_reminder_runs` และ `school_non_attendance_days` ไม่ได้อยู่ใน **`db/001_schema.sql`** ที่ตรวจ แต่ยังไม่ทราบว่ามีใน migration เพิ่มเติมหรือบนฐานจริงหรือไม่. ห้ามสร้าง/ลบตารางโดยเดา.
- `staff-duties.cjs` ตรวจ `u.affairs_duty` และ `u.head_grades`; ถ้าจะใช้จริงต้องโหลดสิทธิ์จากแหล่งข้อมูลที่เชื่อถือได้หลังยืนยัน session และแยกการเห็นรายงานรวมจากสิทธิ์แก้ไขทะเบียน.
- รูปแบบค่าการเตือนและการอ้างอิงแถวที่ส่งแล้วต่างจาก `legacy-attendance-reminders.cjs`. รวมโดยคัดลอกไฟล์เฉย ๆ ไม่ทำให้ระบบเดิมรู้จักการตั้งค่าเก่า.
- `push-auto-pilot.cjs` ยังเขียนว่า `production:'NO_GO'` และใช้ allowlist; ไม่ใช่ตัวส่ง Live แทน `legacy-push-delivery-live.cjs`.
- ไฟล์สองรายการที่ GitHub Desktop แสดงว่า modified อาจเกิดจากสถานะ local checkout หรือ line-ending แม้เนื้อหา ZIP จะตรงกับ remote GitHub. ตรวจ diff กับ local HEAD เพิ่มก่อนจัดการ working tree.

## ผลการตัดสินใจรอบนี้

**ไม่คัดลอก 6 โมดูลที่ยังไม่อยู่บน GitHub เข้า Runtime โดยอัตโนมัติ และไม่เขียนทับ core/database**. ไม่มีการเปิด/เปลี่ยน environment flags, schema, Push dispatcher หรือ Deploy. เก็บ `RD-LIVE-8-FILES.zip` แยกจาก working tree เป็น backup ของ source จากเว็บจริง.

การทำงานต่อควรแยกเป็น (1) ตรวจ `/api/push/diagnostics` ด้วยบัญชี Admin และ `school_push_dispatch_last_run`, (2) ตรวจ schema เฉพาะตารางเพิ่มเติมแบบ read-only, (3) ออกแบบ role หลายหน้าที่ภายใต้โมเดลบัญชี Live ปัจจุบัน, (4) ทดสอบ menu parity บน UI เดิม แล้วค่อย patch โค้ดปัจจุบันเฉพาะสิ่งที่ขาด.

## GitHub Desktop / WinSCP

1. ZIP สำรองแล้ว คงแยกนอกโฟลเดอร์ repo. **อย่า Commit 8 changed files เป็นแพตช์ production** และอย่า Discard ก่อนแน่ใจว่าเก็บ snapshot แล้ว.
2. ทำงานพัฒนาจากสาขา `feature/exact-original-ui-rar-20261104` ล่าสุด; ทำให้ local working tree สะอาดและตรวจ `npm test` ก่อน deploy.
3. สำหรับ WinSCP ให้ใช้ Direction **Local -> Remote**, Mode **Synchronize files**, **Delete files = Off**, **Preview changes = On**. อย่า Sync `.env`, `db/`, `node_modules/` หรือโฟลเดอร์ archive ทับเว็บจริง.
4. ไม่ใช้การ Upload จากฝั่ง Remote -> Local มาใส่ working tree ที่จะ deploy โดยตรง; เก็บ production snapshot แยกเพื่อเทียบเสมอ.
