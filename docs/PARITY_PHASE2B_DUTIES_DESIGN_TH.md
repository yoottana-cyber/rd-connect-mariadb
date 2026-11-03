# RD CONNECT MariaDB — Phase 2B การออกแบบสิทธิ์ครูหลายหน้าที่ (ยังไม่ Deploy)

ต้นฉบับ: `yoottana-cyber/rd-care` → `feature/school-root-subdomain`
Source commit: `986f01251185b021c38bae6ea29a6ff7daea9509`
Target: `yoottana-cyber/rd-connect-mariadb` / `ratsadaa_rebuild_lab`

## สิ่งที่ตรวจสอบและเตรียมแล้ว
- Schema ที่ใช้งานอยู่: 21 ตาราง, 29 Foreign Keys, 48 ห้อง
- เตรียม `db/002_staff_duties.sql` เป็น **แบบร่าง** เพิ่ม 2 ตาราง / 4 FKs โดยไม่เปลี่ยน `accounts.role` ของครู
- `staff_affairs_assignments`: กำหนดครูที่ได้รับสิทธิ์ฝ่ายกิจการ แยกจากบทบาทครูผู้สอน
- `grade_level_heads`: กำหนดหัวหน้าระดับ ม.1 ถึง ม.6 และรองรับครูคนเดียวเป็นหัวหน้าหลายระดับ
- `duties-preflight.cjs`: เช็ค LAB แบบอ่านอย่างเดียว ไม่แก้ schema หรือบัญชี
- **ห้ามรันไฟล์ SQL เองใน phpMyAdmin**: ยังไม่ได้ต่อ API, UI หรือการยืนยัน schema รุ่นใหม่

## ขั้นต่อไปก่อน Migration จริง
1. เพิ่ม API ฝั่ง Admin สำหรับมอบหมาย/เพิกถอนสิทธิ์ พร้อม Audit และ transaction
2. เพิ่มการตรวจสิทธิ์ราย Request โดยไม่เปลี่ยนบทบาทหลัก; ครูผู้สอนยังบันทึกเฉพาะห้อง/คาบที่ตนมีสิทธิ์
3. หัวหน้าระดับดูข้อมูล **เฉพาะระดับที่ได้รับมอบหมาย** ไม่ได้รับสิทธิ์ฝ่ายกิจการทั้งโรงเรียนอัตโนมัติ
4. ปรับตัวตรวจ schema ให้รองรับ 23 ตาราง / 33 FKs **เฉพาะหลัง Migration ได้รับการยืนยันแล้ว**
5. เขียน Migration command แบบ fail-closed และตรวจ state หลัง DDL: MariaDB DDL auto-commit ไม่ใช่ transaction rollback
6. ทดสอบด้วยฐาน MariaDB แยกที่มีข้อมูลสมมติ พร้อมทดสอบ revoke ระหว่าง session เปิดอยู่
7. สำรองฐาน LAB และตรวจการ Restore ก่อน Deploy การเปลี่ยน DB
8. ทดสอบ `test`, `db:verify`, `live:check` และสิทธิ์รายบทบาทหลังติดตั้ง

**สถานะ PR นี้:** preparation only / ไม่มีการเปลี่ยน API, UI หรือข้อมูลในฐาน LAB / Production NO_GO.

คำสั่ง Preflight (เมื่อโค้ดรวมแล้ว):
```sh
node scripts/duties-preflight.cjs
```
