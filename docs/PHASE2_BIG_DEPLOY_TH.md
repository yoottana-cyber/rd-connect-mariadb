# RD CONNECT MariaDB Phase 2B + 2C — LAB ONLY

**ต้นแบบ:** `yoottana-cyber/rd-care` สาขา `feature/school-root-subdomain`, commit `986f01251185b021c38bae6ea29a6ff7daea9509`

**เป้าหมาย:** `yoottana-cyber/rd-connect-mariadb` (Node.js 24 + MariaDB), **เฉพาะ**ฐาน `ratsadaa_rebuild_lab`. ไม่เกี่ยวข้องกับฐาน `ratsadaa_connect_lab` หรือ RD CONNECT SQLite เดิม

## สิ่งที่ทำ

- เพิ่มสิทธิ์ครูฝ่ายกิจการโดยไม่เปลี่ยนบทบาทหลัก ครูยังมีตารางสอนและสิทธิ์ครูที่ปรึกษาเหมือนเดิม
- เพิ่มหัวหน้าระดับ ม.1–ม.6 (1 คนต่อระดับ และ 1 คนดูหลายระดับได้) โดยให้ดูเฉพาะรายงานยอดรวมระดับที่ได้รับมอบหมาย ไม่ใช่สิทธิ์จัดการข้อมูลเด็กทั้งโรงเรียน
- เพิ่มหน้าจัดการหน้าที่ครูใน Admin พร้อม Audit Log, บันทึกใน Transaction และเช็กสิทธิ์ทุกครั้งที่เรียก API
- เพิ่มหน้าติดตามการเช็คชื่อทั้งโรงเรียนสำหรับ Admin/ฝ่ายกิจการ, และส่ง **เข้าคิว** แจ้งเตือนครูที่ปรึกษาที่เช็คชื่อไม่ครบ
- กดแจ้งเตือนได้เฉพาะข้อมูล **วันที่ปัจจุบัน**; ห้องละหนึ่งครั้งต่อวันต่อประเภทการเตือน; ไม่ส่งข้อมูลส่วนตัวของนักเรียนในข้อความ
- เพิ่มการตั้งค่าเวลาตรวจอัตโนมัติ, เลือกวันในสัปดาห์ และวันหยุดพิเศษ โดย **ค่าตั้งต้นปิด** (จำเป็นต้องตั้ง DirectAdmin Cron แยกต่างหาก และไม่ตั้งค่าอัตโนมัติจากการ Deploy)
- เพิ่มมุมมองรายงานสำหรับครูหัวหน้าระดับและปุ่มแจ้งเตือนสำหรับฝ่ายกิจการผ่าน UI
- เพิ่มบันทึกสถานะการแจ้งเตือนแยกจาก `notification_outbox`: การ “เข้าคิว” **ไม่ใช่** ยืนยันว่า Push ถึงอุปกรณ์

## MariaDB Migration

เพิ่ม 4 ตาราง รวม 7 FK (รวมทั้งระบบเป็น **25 ตาราง, 36 FK**) ในไฟล์ `db/002_phase2_staff_monitor.sql`

1. `staff_affairs_assignments`
2. `grade_level_heads`
3. `attendance_reminder_runs`
4. `school_non_attendance_days`

**สำคัญ:** DDL ของ MariaDB ทำ implicit commit: การสร้างตารางไม่สามารถ Rollback ด้วย `ROLLBACK` ปกติได้ จึงต้อง **สำรองฐาน, ตรวจ restore และหยุดการใช้งาน LAB** ก่อนรันคำสั่ง

## การ Deploy (หลัง PR ผ่าน CI และ Merge/ยืนยันไฟล์แล้วเท่านั้น)

1. DirectAdmin Export `ratsadaa_rebuild_lab` และสำรอง Application Root; ตรวจไฟล์ Backup ว่าใช้กู้คืนได้
2. ปิดเว็บทดสอบ LAB ระหว่างปรับ Schema (อย่าแตะ SQLite เดิม)
3. **ก่อน Sync** ตรวจว่าในเครื่อง GitHub Desktop มี commit Phase2B/C ที่อนุมัติแล้ว และไฟล์ `src/staff-duties.cjs`, `src/attendance-monitor.cjs`, `scripts/phase2-migrate.cjs`, `public/school-operations.js`
4. WinSCP **Local → Remote**, ปิด Delete และ Exclude `.env`, `.git`, `node_modules`, `*.sqlite`, backups และไฟล์ข้อมูลจริง; ตรวจ Preview ทุกไฟล์
5. ใน DirectAdmin Run JS Script: `phase2:preflight` ต้องแสดง `RD_PHASE2_PREFLIGHT_PASS` และ `stage=baseline` (21 ตาราง, 29 FK)
6. ตั้ง Env ชั่วคราว **`RD_PHASE2_CONFIRM=APPLY_PHASE2_TO_RATSADAA_REBUILD_LAB_ONLY`**
7. Run JS Script `phase2:apply` **เพียงครั้งเดียว**; ต้องแสดง `RD_PHASE2_APPLY_PASS` / 25 ตาราง / 36 FK
8. ลบ Env **`RD_PHASE2_CONFIRM`** ทันที
9. Run JS Script `phase2:verify` → `db:verify` → `test` → Restart app → `live:check`
10. ตรวจ `/api/health`, Login Admin, มอบหมายครูผู้สอน 1 คนให้เป็นฝ่ายกิจการ (ใช้บัญชีสมมติ), ทำหัวหน้าระดับ, ตรวจสิทธิ์ครู, นักเรียน, ผู้ปกครอง, และเพิกถอนสิทธิ์แล้วรีเฟรชโดยไม่ต้องล็อกอินใหม่
11. ทดสอบการกด “แจ้งเตือน” ด้วยข้อมูลจำลอง และตรวจว่าปุ่มกดครั้งที่สองไม่เพิ่มคิวซ้ำ
12. ตั้ง Cron เฉพาะหลังการทดสอบ Push และฐาน LAB จริงผ่าน; แยก `reminder:cron` สำหรับ **เข้าคิว** จาก `push:dispatch` สำหรับ **นำส่ง**

**หากขั้นตอน 7 ล้มเหลวหรือข้อความไม่ตรง ให้หยุดทันที ห้ามกด Apply ซ้ำ** จนตรวจตาราง/FK ที่สร้างแล้ว เพราะ DDL ไม่ใช่ Transaction Rollback แบบ DML

## ข้อจำกัด / งานที่ยังเหลือ

- ผล `npm test` เป็น mock/offline ไม่ยืนยัน MariaDB จริง และการ Push ที่ถึงมือถือจริง
- `live:check` เป็นแบบอ่านอย่างเดียว ไม่รับรองทุก CRUD/role
- ปุ่มแจ้งเตือนสร้างรายการใน Outbox เท่านั้น ไม่เปิด dispatch เอง
- **ยังไม่ควรเปิด Cron อัตโนมัติ** จนตรวจผู้รับ, Device subscription, receipt, retries และการหลีกเลี่ยงซ้ำบน LAB จริง
- ยังไม่ครบเท่าระบบเดิม: XLSX import preview/resume, score criteria แยกครบทุกประเภท, ประวัติการย้ายห้อง, สถานะตรวจหนีเรียน, กราฟ/รายงาน, Push และภาคทัณฑ์/ทัณฑ์บน
- คงสถานะ `Production NO_GO`

## คำสั่ง

```text
npm test
npm run phase2:preflight
npm run phase2:apply   # ONLY after manual backup and explicit temporary confirmation
npm run phase2:verify
npm run db:verify
npm run live:check
```

ใน DirectAdmin Run JS Script ให้เลือกชื่อหลัง `npm run` เช่น `phase2:preflight`
