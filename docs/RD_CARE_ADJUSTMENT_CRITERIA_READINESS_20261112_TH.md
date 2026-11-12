# RD Care — วิเคราะห์สาเหตุการบันทึกเกณฑ์ปรับพฤติกรรม (12 พฤศจิกายน 2569)

เว็บไซต์มีฟอร์มเพิ่มเกณฑ์แล้ว แต่ข้อความสีแดง “ยังไม่สามารถบันทึกการปรับพฤติกรรมได้” เกิดจากการแสดงข้อความเดียวกันสำหรับข้อผิดพลาดต่างกัน ได้แก่ `adjustment_schema_not_installed` และ `lab_adjust_write_disabled`. จากภาพเพียงอย่างเดียว **ยังไม่ทราบว่าขาดตารางจริงหรือไม่**.

## รอบแก้ไขนี้
- API อ่านรายการเกณฑ์ปรับพฤติกรรมตอบ `available:false`, `missing_tables` (ชื่อที่ขาดจริง) เมื่อโครงสร้างไม่ครบ โดยตรวจ INFORMATION_SCHEMA แบบอ่านอย่างเดียว.
- API เกณฑ์ความผิดและความดีเพิ่ม `merit_available` เพื่อแยกกรณีตารางคะแนนความดีไม่พร้อม.
- หน้าเว็บแสดงคำเตือนและปิดปุ่มเพิ่ม/แก้ไขเฉพาะหมวดที่ Schema ไม่พร้อม แทนที่จะให้กดแล้วเจอข้อความรวม.
- ข้อผิดพลาดเกี่ยวกับ Schema กับ Flag การเขียนใน LAB แสดงเป็นคนละข้อความ.
- ไม่มีการแก้ DB จริง ไม่สร้างตารางและไม่เขียนข้อมูลนักเรียนอัตโนมัติ.

## ตรวจฐานข้อมูลจริง
ใช้คำสั่งอ่านอย่างเดียวใน phpMyAdmin บนฐานข้อมูล RD Care ที่ Node.js ต่ออยู่:
```sql
SELECT TABLE_NAME, ENGINE
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
 AND TABLE_NAME IN (
  'merit_rules','score_bulk_requests','merit_awards',
  'adjustment_rules','adjustment_awards'
 )
ORDER BY TABLE_NAME;
```
ควรมีตาราง InnoDB 5 รายการ. ถ้าขาด อ้างอิงไฟล์ `db/003_score_bulk_lab.sql` และ `db/004_adjustment_lab.sql`, ต้องสำรองข้อมูล ตรวจชื่อฐาน และตรวจว่าส่วนไหนมีอยู่แล้วก่อนติดตั้ง; ห้ามรัน SQL ทั้งไฟล์ซ้ำหรือเปลี่ยนฐานโดยไม่ตรวจ.

ถ้าตารางครบและยังผิดพลาด ให้ดู Network → Response ของ `POST /api/legacy-preview/adjust/rules/original-form` แล้วตรวจ HTTP Status และ `error` code โดยไม่สร้างรายการจริงเพิ่มเพื่อทดสอบ.

## การอัปเดต
Pull จาก `feature/exact-original-ui-rar-20261104`, Synchronize ตามขั้นตอนเดิม (Preview ON / Delete OFF), Restart Node.js. ไม่ต้องรัน SQL เพื่ออัปเดตโค้ดชุดนี้ แต่หากฐานข้อมูลขาดตารางจะต้องติดตั้ง Schema แยกก่อนบันทึกได้.
