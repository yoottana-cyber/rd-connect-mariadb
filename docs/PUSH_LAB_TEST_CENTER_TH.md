# RD CONNECT MariaDB — ชุดใหญ่ทดสอบ Push Phase 2D (LAB ONLY)

อ้างอิง `feature/school-root-subdomain` ของ `yoottana-cyber/rd-care` โดยพัฒนาบนสาขา `feature/phase2d-push-lab-test-center` ใน Repository `rd-connect-mariadb`. ต่อจากฐาน LAB `ratsadaa_rebuild_lab` ที่ผ่าน `update:check` **26 ตาราง / 38 Foreign Keys, HTTPS 11/11**.

## ออกแบบให้คุณใช้งานง่ายขึ้น

ไม่ต้องรัน `phase2d:apply` หรือ Migration อีก: รอบนี้ **ไม่เพิ่มตาราง**. หน้าการแจ้งเตือนของผู้ใช้ที่มีสิทธิ์ทดสอบจะมี:
- ตรวจสถานะ Browser Push และขออนุญาตเปิด Push บนเครื่อง
- รายการอุปกรณ์ที่ลงทะเบียนสำหรับบัญชีตัวเอง และปิดรับรายเครื่อง
- ปุ่ม **สร้างคิว Push ทดลองถึงบัญชีนี้** (ยัง **ไม่ส่ง** ขณะกดปุ่ม)
- ปุ่มรีเฟรชสถานะและรายงาน Push Service รับคำขอหรือไม่; ไม่อ้างว่ามือถือรับแล้ว
- ลดการสร้างคิวซ้ำ: คนเดียวกัน 1 รายการต่อ 10 นาที, ใช้ `SELECT ... FOR UPDATE` กันทับซ้อน
- ปุ่มทดสอบจะ **ไม่แสดง** ถ้าไม่ได้เปิดโหมดทดสอบด้วย Env + allowlist
- คนที่ไม่ใช่บัญชีทดสอบจะเห็นเมนูแจ้งเตือนปกติ **ไม่สามารถสร้างคิวทดสอบ**

## ตั้งค่าโหมดทดสอบครั้งเดียว (DirectAdmin > Setup Node.js App > Environment variables)

เพิ่ม **เฉพาะ LAB** (บัญชีต้องเป็นบัญชีสมมติ ไม่ใช้เลขประจำตัวนักเรียนจริง):

```ini
RD_PUSH_LAB_TEST_CONFIRM=ALLOW_REBUILD_LAB_SELF_PUSH_TEST_ONLY
RD_PUSH_TEST_ACCOUNT_IDS=2
```

`2` เป็นเพียงตัวอย่าง **ห้ามเดา ID**. ตรวจ Account ID ของครูทดลองที่มีอยู่จริงในฐาน `ratsadaa_rebuild_lab` ก่อนใส่ค่า. ตั้งได้สูงสุด 10 ID คั่นด้วยจุลภาค และตรวจว่าไม่ใช่ผู้ใช้งานจริง

การส่งจริงด้วย Run JS Script ต้องใช้ตัวแปรเพิ่ม:

```ini
RD_PUSH_DISPATCH_CONFIRM=ALLOW_RATSADAA_REBUILD_LAB_PUSH_PHASE2D_ONLY
RD_VAPID_PUBLIC=<ค่าบนเครื่องเซิร์ฟเวอร์>
RD_VAPID_PRIVATE=<ค่าบนเครื่องเซิร์ฟเวอร์>
RD_VAPID_SUBJECT=mailto:<อีเมลติดต่อผู้ดูแล>
```

- ค่าของ VAPID ให้ใช้เฉพาะของ LAB; **อย่าส่ง VAPID_PRIVATE หรือรหัสผ่านมาทางแชต**
- โปรด Save Environment variables และ Restart เฉพาะ LAB เมื่อแก้ Env บริการเว็บ
- ถ้า Chrome ใช้คอมพิวเตอร์/Android ผ่าน HTTPS จะขอ Permission ได้; iPhone Safari รองรับ Web Push สำหรับเว็บแอปที่เพิ่มลง Home Screen และเปิดจากไอคอนเว็บแอป

## ทดสอบตั้งแต่ต้นจนจบ

1. GitHub Desktop เลือกสาขา **`feature/phase2d-push-lab-test-center`** หลัง CI ผ่านและทบทวนโค้ด, Fetch/Pull แล้ว WinSCP Sync ไป **เฉพาะ LAB**, ไม่ลบไฟล์หรือทับ `.env`, `node_modules`, DB/backups
2. Restart LAB แล้วรัน **`update:check` ครั้งเดียว**: PASS / 26 ตาราง / 38 FK / HTTPS 11/11
3. ใช้บัญชีครูสมมติใน allowlist Login → **การแจ้งเตือน** → **เปิด Push บนอุปกรณ์นี้**; ตรวจว่ามีอุปกรณ์ 1 เครื่อง
4. ถ้าโหมดทดสอบเปิดและมีอุปกรณ์ ให้กด **สร้างคิว Push ทดลองถึงบัญชีนี้**. หน้าเว็บต้องระบุว่า **เข้าคิวแล้ว ยังไม่ส่ง**. กดซ้ำภายใน 10 นาทีต้องไม่เพิ่มรายการใหม่
5. ก่อนส่งตรวจว่า `RD_PUSH_TEST_ACCOUNT_IDS` คือ ID สมมติถูกต้อง และ **คิวประเภทอื่นที่มีอยู่ไม่ควรถูกส่งออกโดยการทดสอบนี้**
6. เปิด DirectAdmin Run JS Script → เลือก **`push:test-send` เพียงครั้งเดียว**. คำสั่งนี้ส่งเฉพาะ event `test_push` ของบัญชีใน allowlist; ไม่ดึง `attendance_daily`, `truancy` หรือรายการคิวจริงอื่นมาใช้
7. รีเฟรช **การแจ้งเตือน** ในบัญชีทดลองและตรวจว่า `Push Service รับคำขอ` (accepted) หรือแจ้งว่า Retry/Failed; ตรวจบนมือถือจริงว่าแสดงหรือไม่
8. ทดสอบปิดอุปกรณ์และสลับ Preference; ปุ่มทดสอบจะสร้างคิวใหม่ไม่ได้จนพ้น 10 นาที และไม่มีการส่งอีกหากอุปกรณ์ถูกปิดรับ
9. หลังจบทดสอบ ลบ `RD_PUSH_LAB_TEST_CONFIRM`, `RD_PUSH_DISPATCH_CONFIRM`, `RD_PUSH_TEST_ACCOUNT_IDS` ชั่วคราว แล้วกด Save. **อย่าเปิด Cron `push:dispatch` และ `reminder:cron` อัตโนมัติ**

## กรณีไม่ผ่าน

- `active_push_devices:0`: ยังไม่เคยสมัคร Push, browser block, VAPID Public Key ไม่ถูกต้อง, หรืออุปกรณ์ไม่ได้เปิดเว็บผ่าน PWA/HTTPS
- ปุ่มทดสอบไม่ขึ้น: บัญชีที่ล็อกอินไม่ได้อยู่ใน allowlist หรือยังไม่ได้ Save `RD_PUSH_LAB_TEST_CONFIRM`
- `push_test_requires_device`: ต้องลงทะเบียน Push ด้วยบัญชีเดียวกันบนอุปกรณ์ทดลองก่อน
- `cooldown_10_minutes`: มีคิว Push ทดสอบอยู่แล้ว เพื่อลดการแจ้งซ้ำ
- `explicit_synthetic_lab_test_required` หรือ `push_explicit_confirmation_required`: ตัวแปรความปลอดภัยไม่ครบและ **ไม่มีการส่ง**
- `RD_LAB_PUSH_TEST_SEND ... status=DONE`: ตัวส่งทำงานเสร็จ *ไม่ได้ยืนยันว่าอุปกรณ์แสดงผล*. ให้ดู `service_accepted` + สังเกตเครื่องทดสอบ
- สำหรับ 429/503 ระบบจะบันทึก Retry และต้องสั่ง `push:test-send` อีกครั้ง **หลังถึงเวลาส่งซ้ำ** (ยังไม่เปิด Cron)
- ถ้าใช้คนละบัญชีบนอุปกรณ์เดิม ระบบอาจป้องกันการย้าย Subscription ของบัญชีหนึ่งไปอีกบัญชีหนึ่งโดยตรง; ให้ปิดการสมัครของบัญชีเดิมให้ถูกต้องก่อน

## ประเด็นความปลอดภัย

การสร้างคิวไม่รับ `recipient_id` จาก Browser เลย; Backend ใช้ ID ผู้ที่ล็อกอินเท่านั้นและตรวจ CSRF. หน้า Lock Screen แสดงข้อความทั่วไปไม่เปิดเผยชื่อเด็ก. ไม่เปิดให้บุคคลทั่วไป trigger Push. ทดสอบโดยสมัครใจเฉพาะอุปกรณ์และบัญชีสมมติ

**ยังเป็น LAB ONLY / Production NO_GO** จนตรวจการส่งกับอุปกรณ์จริง สำรองข้อมูล สิทธิ์ และความทนทานครบถ้วน.
