# RD CONNECT REBUILD — Real LAB smoke check V1

ชุดนี้ตรวจ **เว็บและ MariaDB ที่ติดตั้งบนเซิร์ฟเวอร์โรงเรียนจริง** โดยไม่เปิดเผยข้อมูลรายบุคคลและ **ไม่มีคำสั่งเขียนฐานข้อมูล**

**ขอบเขต:** ทดสอบเฉพาะ `ratsadaa_rebuild_lab` และ `https://ratsada.ac.th/web/rd-connect-rebuild-lab/` เท่านั้น; ไม่ทดสอบฐานข้อมูลระบบเดิม; ยังไม่ใช่การรับรอง Production (`NO_GO`).

## ติดตั้งผ่าน DirectAdmin (ไม่ต้องใช้ Terminal)

1. เปิด File Manager → `/home/ratsadaa/rd-connect-rebuild-lab/`
2. อัปโหลด ZIP และ Extract ให้ได้ไฟล์ `scripts/rd-live-check.cjs` และ `tests/rd-live-check.test.cjs` อยู่ในโฟลเดอร์เดียวกับ `scripts/schema.cjs` และไฟล์ใน `tests/` เดิม
3. เปิด `package.json` แล้วเพิ่ม **ภายใน** object `scripts` สองรายการต่อไปนี้ โดยระวัง comma ของ JSON:

```json
"live:check-offline": "node --test tests/rd-live-check.test.cjs",
"live:check": "node scripts/rd-live-check.cjs"
```

4. Setup Node.js App → Run JS Script → `live:check-offline` (ควรผ่าน 5/5)
5. Run JS Script → `live:check` แล้วส่งบรรทัด `RD_REBUILD_LIVE_CHECK_REPORT=` และ returncode กลับมา **ไม่ต้องส่งรหัสผ่าน/Environment Variables**

## ตรวจอะไรบ้าง

- ยืนยันว่า target เป็นฐาน `ratsadaa_rebuild_lab` และเว็บ Rebuild LAB จริง
- เชื่อมต่อ MariaDB จริง และตรวจ `utf8mb4`, Admin มีอยู่, 48 ห้อง, checksum + ตาราง 21/FK 29
- นับบัญชี/นักเรียน/ลิงก์แบบตัวเลขรวมเท่านั้น **ไม่อ่านชื่อ, เลขประจำตัว หรือรหัสผ่าน**
- ยิง HTTP request แบบไม่มี Cookie ผ่าน HTTPS: HEAD หน้าเว็บ, GET Health, GET `/api/me`, GET `/api/admin/accounts`, และทดสอบ Origin ต่างไซต์ต้องถูกปฏิเสธ
- ไม่ล็อกอิน ไม่สร้าง session ไม่แก้ไขข้อมูล ไม่มีคำสั่ง INSERT / UPDATE / DELETE / DDL หรือ Transaction ที่เขียนข้อมูล

**ข้อจำกัด:** การทดสอบจากเซิร์ฟเวอร์เรียกโดเมนตัวเองอาจถูกปิดกั้นด้วยเครือข่าย (hairpin/WAF) ทำให้ส่วน HTTPS ไม่ผ่าน ทั้งที่ผู้ใช้เปิดจากเบราว์เซอร์ได้; รายงานจะแยกข้อผิดพลาดเหล่านี้

หลัง PASS ทั้งหมด ยังต้องทดสอบ UAT สิทธิ์บัญชีครู/นักเรียน/ผู้ปกครอง, การเขียนข้อมูลจริง, การแจ้งเตือน, backup/restore และ concurrency ก่อนใช้งานทั้งโรงเรียน โดยใช้บัญชีที่ได้รับอนุญาตและแผนสำรองข้อมูล ห้ามนำเข้าข้อมูลนักเรียนทั้งโรงเรียนเพียงเพราะ smoke check ผ่าน
