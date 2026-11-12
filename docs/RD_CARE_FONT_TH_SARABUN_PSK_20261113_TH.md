# RD Care โรงเรียนรัษฎา — เปลี่ยนฟอนต์ทั้งระบบเป็น TH Sarabun PSK

วันที่ 13 พฤศจิกายน 2569
Branch: `feature/exact-original-ui-rar-20261104`

## การเปลี่ยนแปลง
- ใช้ **TH Sarabun PSK** ทั้งหน้า Login, Admin, ครู, ฝ่ายกิจการ, นักเรียน, ผู้ปกครอง, ตาราง, ปุ่ม, ฟอร์ม, หน้ามือถือ และรูปแบบพิมพ์จากหน้าเว็บ
- ติดตั้งไฟล์ฟอนต์จริงไว้บนเซิร์ฟเวอร์โรงเรียน ไม่ต้องติดตั้งแยกในคอมพิวเตอร์หรือมือถือ และไม่ต้องโหลด Google Fonts สำหรับฟอนต์ใหม่นี้
- มีไฟล์ TTF ตามน้ำหนัก **Regular / Bold / Italic / Bold Italic** พร้อมตัวเลือก fallback หากโหลดฟอนต์จากเซิร์ฟเวอร์ไม่ได้
- กฎฟอนต์ใหม่ถูกโหลดเป็น CSS ชั้นสุดท้ายหลังไฟล์ UI เดิม และใช้ได้ทั้งหน้าเว็บเดิมใน `legacy-original-web/` ที่เปิดจริงผ่าน Runtime และเว็บสำรองจาก `public/`
- ไม่เปลี่ยนระบบล็อกอิน สิทธิ์ เมนู การบันทึกข้อมูล หน้าเว็บต้นฉบับ หรือโครงสร้าง MariaDB
- กำหนดให้ icon font สำคัญไม่ถูกสลับเป็นฟอนต์ข้อความ และรักษาขนาดปุ่ม/ตารางโดยรวมให้ใช้งานบนมือถือได้
- ลิงก์ CSS ใช้ query `v=psk20261113a` ป้องกันการค้างของไฟล์จาก Browser Cache หลัง Deploy

## แหล่งฟอนต์และใบอนุญาต
ใช้ไฟล์ TH Sarabun PSK สี่รูปแบบจากที่เผยแพร่ใน GitHub:
https://github.com/SarabunConsortium/TH-Sarabun-PSK

ระบุใบอนุญาต `SIL Open Font License 1.1` พร้อมกับไฟล์ฟอนต์ที่
- `legacy-original-web/fonts/OFL-LICENSE.txt`
- `public/fonts/OFL-LICENSE.txt`

ชื่อครอบครัว CSS ที่กำหนดให้เรียกใช้งานแบบออฟไลน์ได้คือ `RD Care TH Sarabun PSK` แต่ตัวไฟล์ไม่มีการดัดแปลง (Git blob SHA ตรงกับต้นฉบับ) และชื่อฟอนต์ที่ถูกสร้างใหม่นี้เป็นเพียง alias ในกฎ CSS ของโครงการ

## วิธีอัปเดต (ไม่มี SQL)
1. GitHub Desktop → Fetch origin → Pull origin บนสาขาเดิม
2. สำรองไฟล์ Runtime ที่ใช้อยู่
3. WinSCP → Synchronize Local → Remote; Preview ON; Delete OFF
4. ตรวจให้แน่ใจว่ามี `legacy-original-web/rd-care-thsarabun.css`, โฟลเดอร์ `legacy-original-web/fonts/`, `public/rd-care-thsarabun.css` และ `public/fonts/` ถูกอัปโหลดครบทั้งหมด **รวมไฟล์ .ttf**
5. Restart Node.js ผ่านระบบจัดการโฮสต์
6. เปิดแบบ Incognito หรือกด Hard Refresh และตรวจฟอนต์หน้า Login → Dashboard → ตาราง/ฟอร์ม → บัญชีนักเรียน/ผู้ปกครอง ทั้ง Desktop และมือถือ
7. หากข้อความยังใช้ฟอนต์เดิม ให้ตรวจว่า `/rd-care-thsarabun.css` และ `/fonts/THSarabunPSK-regular.ttf` ตอบ HTTP 200 พร้อม Content-Type `text/css` และ `font/ttf` และ Refresh หลังอัปโหลดครบ

## Rollback
คืนไฟล์ `src/legacy-preview.cjs`, `src/server.cjs`, `public/index.html` และ `public/font.css` จาก Runtime ก่อนอัปเดต แล้ว Restart Node.js; ไม่ต้องเปลี่ยน DB หรือข้อมูลนักเรียน

## ขอบเขตการทดสอบ
GitHub Actions ตรวจการมีอยู่ของฟอนต์จริงและ SHA, ไฟล์ใบอนุญาต, การตอบ HTTP ของ CSS/TTF, CSP, และความถูกต้องของทางเข้าเว็บทั้งสองแบบ อย่างไรก็ตาม **ยังต้องตรวจด้วยสายตาบนอุปกรณ์จริงหลังอัปเดต** เพื่อยืนยันรูปแบบตัวอักษรและการตัดข้อความบนเมนูยาว
