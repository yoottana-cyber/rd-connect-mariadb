# RD CONNECT REBUILD — MariaDB Diagnostic V1 (อ่านอย่างเดียว)

สำหรับกรณี `db:check` แสดง `RD_REBUILD_SCHEMA_STOPPED (db_or_sql_error)` และยังไม่ทราบสาเหตุ

- สคริปต์นี้ไม่สั่งสร้าง/ลบ/แก้ข้อมูล ไม่เปิด Public API ไม่แสดงรหัสผ่าน Username Host หรือรายละเอียดบัญชีในรายงาน
- ตรวจ Environment Variables, ลองเชื่อมต่อ MariaDB ใหม่, ตรวจว่าชื่อฐานที่เลือกตรง, สอบถาม `information_schema` จำนวนตาราง/FK และ charset
- ต้องใช้ Dependency `mysql2` และ `src/database.cjs` จาก ZIP REBUILD CLEAN V1 เดิม
- แพ็กเกจนี้มี 2 ไฟล์ใหม่เท่านั้น ไม่เขียนทับไฟล์เดิม

## ติดตั้งผ่าน DirectAdmin

1. เข้า File Manager เปิด `/home/ratsadaa/rd-connect-rebuild-lab/` (แอปใหม่เท่านั้น) แล้วอัปโหลด ZIP นี้
2. Extract ให้ได้ `scripts/rd-db-diagnose.cjs` และ `tests/rd-db-diagnose.test.cjs` อยู่ในโฟลเดอร์เดิม
3. เปิด `package.json` แล้วเพิ่มใน `"scripts"` โดยรักษาเครื่องหมายคอมมาให้ถูกต้อง:

```json
"db:diagnose": "node scripts/rd-db-diagnose.cjs",
"db:diagnose-offline": "node --test tests/rd-db-diagnose.test.cjs"
```

4. ใช้ Setup Node.js App → Run JS Script เลือก `db:diagnose-offline` ก่อน ต้องผ่าน 10/10
5. เลือก `db:diagnose` แล้วกด Run; ส่งเฉพาะ `RD_REBUILD_DB_DIAG_REPORT=` และ `returncode` กลับมา ไม่ต้องส่ง Environment Variables หรือรหัสผ่าน

## การตีความ
- `READY_FOR_DB_CHECK`: ฐาน LAB ใหม่ว่างจริงและอ่านได้ ให้ลอง `db:check` อีกครั้ง (คำสั่งนี้มีการล็อก session 5 วินาที)
- `DB_AUTH_DENIED`: ตรวจชื่อ Database Username *เต็ม* รหัสผ่าน และ Host ตาม DirectAdmin
- `DATABASE_NOT_FOUND`: ตรวจชื่อ Database *เต็ม* ตาม DirectAdmin → MySQL Management
- `DATABASE_PRIVILEGES_DENIED`: ให้ผู้ใช้ฐานใหม่สิทธิ์เฉพาะฐาน LAB ใหม่
- `DATABASE_NOT_EMPTY`: หยุด ห้ามใช้ `db:install` หรือสั่งลบตารางเอง
- `DATABASE_CHARSET_NOT_UTF8MB4`: ตรวจ Charset ของฐานใหม่
- `MISSING_DATABASE_ENV_VARIABLE`: มีตัวแปรสำหรับฐานไม่ครบ
- `UNCLASSIFIED_DATABASE_ERROR`: ต้องดู server log แบบปิดข้อมูลลับก่อน

ยังไม่ต้องรัน `db:install`, `admin:create` หรือเปลี่ยน Startup File จาก `maintenance.cjs` ไปเป็น `app.js` จนกว่า `db:check` ผ่าน

สถานะ: LAB ONLY / PRODUCTION NO_GO
