# RD Care — ติดตั้งเฉพาะสองตารางปรับพฤติกรรมที่ขาด

เว็บไซต์ RD Care แจ้งว่า missing_tables: adjustment_rules, adjustment_awards.
ตารางหลักคะแนนและความดีอีกสามตารางมีอยู่แล้ว

## ขั้นตอน
1. สำรองฐานข้อมูลก่อน และตรวจว่า phpMyAdmin ใช้ฐาน ratsadaa_rebuild_lab ซึ่งเป็นฐาน Node.js ของ RD Care
2. หลัง Pull ให้เปิด db/012_install_only_missing_adjustment_tables_20261112.sql
3. คัดลอกคำสั่งไปยังแท็บ SQL ใน phpMyAdmin ตรวจชื่อฐานข้อมูลและกด Execute
4. ผล Postcheck ควรมี adjustment_rules กับ adjustment_awards (InnoDB) และมี 2 FK ที่เชื่อม score_entries.id กับ adjustment_rules.id
5. กลับไปที่ฝ่ายกิจการนักเรียน → เกณฑ์พฤติกรรม → ปรับพฤติกรรม แล้ว Refresh หากมีสิทธิ์ Admin/ฝ่ายกิจการและเปิดสิทธิ์บันทึกอยู่ จะสามารถเพิ่มเกณฑ์ได้

ไฟล์นี้มีเฉพาะ CREATE TABLE IF NOT EXISTS สำหรับสองตารางที่ขาด ไม่มี DROP/DELETE/UPDATE/INSERT/ALTER และไม่แตะประวัติคะแนนนักเรียน ไม่สร้างกฎตัวอย่าง

หากเจอ errno 150 Foreign key incorrectly formed ให้หยุดและตรวจตาราง score_entries ว่าเป็น InnoDB และ id BIGINT UNSIGNED และตรวจชื่อฐานที่ใช้จริง ห้ามปิด FOREIGN_KEY_CHECKS

ข้อจำกัด: GitHub Pull ไม่สามารถสร้างตารางใน MariaDB ให้ได้ ต้อง Execute SQL ครั้งเดียวโดยผู้ดูแลฐานข้อมูล และ GitHub Actions ไม่ได้เข้าถึง MariaDB โรงเรียนจริง
