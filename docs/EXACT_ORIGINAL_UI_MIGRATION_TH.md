# RD CONNECT: ใช้ UI ต้นฉบับจาก rd-care.rar (LAB only)

## สิ่งที่เสร็จแล้ว
- สาขา `feature/exact-original-ui-rar-20261104` แยกจาก `main`
- มีตัวแสดง UI ต้นฉบับ `/original-ui/` แบบปิดเป็นค่าเริ่มต้น (เปิดได้เฉพาะเมื่อ `RD_LEGACY_UI_PREVIEW=1`)
- มี script นำเข้าไฟล์ **ต้นฉบับจริง** `scripts/import-exact-original-ui.ps1` และ automated checksum test
- ไม่แก้ `public/` รุ่น MariaDB เดิม, ไม่แก้ DB, ไม่ Deploy และไม่แตะ `rd-connect-fast`

## ไฟล์ UI ต้นฉบับ
ต้นฉบับมาจาก `rd-care.rar` ที่ผู้ใช้อัปโหลดให้ใน ChatGPT (4 พฤศจิกายน 2569) มี `original-web/` รวม 108 ไฟล์
- SHA-256 ของ `original-web/app.js`: `89e3ec965adae78213ee2bc1e791aab7f253474fb6250073ff557ab21f46236e`
- ห้ามใช้ source `rd-care/main` หรือ branch อื่นแทนเพียงเพราะหน้าตาคล้ายกัน; ไม่ใช่ต้นฉบับเดียวกัน
- ไฟล์ ZIP ที่จัดไว้ชื่อ `RD_CONNECT_EXACT_ORIGINAL_UI_SOURCE_2026-11-04.zip` มี `original-web/` กับ `manifest.sha256` และไฟล์ตรวจสอบ

## ทำครั้งเดียวบนคอม Windows ที่ใช้ GitHub
ดาวน์โหลด ZIP ต้นฉบับจาก ChatGPT ไปไว้ใน Downloads แล้วใช้ repository `yoottana-cyber/rd-connect-mariadb` บนคอม
```powershell
git clone https://github.com/yoottana-cyber/rd-connect-mariadb.git
cd rd-connect-mariadb
git fetch origin
git switch feature/exact-original-ui-rar-20261104
powershell -ExecutionPolicy Bypass -File .\scripts\import-exact-original-ui.ps1 -ZipPath "$env:USERPROFILE\Downloads\RD_CONNECT_EXACT_ORIGINAL_UI_SOURCE_2026-11-04.zip"
```
Script จะตรวจ SHA-256, จำนวน 108 ไฟล์, และพื้นที่ Git ก่อน commit+push **เฉพาะสาขานี้** โดยไม่ขอให้ส่ง GitHub token ในแชต

หากมี local clone แล้ว ไม่ต้อง `git clone` ซ้ำ เพียง `git fetch origin`, `git switch`, และรัน script

## ต่อไป (หลัง GitHub รับไฟล์ต้นฉบับแล้ว)
1. `npm test` ต้องผ่านพร้อม checksum ต้นฉบับครบทุกไฟล์
2. LAB เท่านั้น: `RD_LEGACY_UI_PREVIEW=1` จึงเปิดหน้า reference `/original-ui/`; เมื่อไม่ได้เปิดจะ 404
3. ทำ API/session compatibility สำหรับ Node.js + MariaDB (เดิม Bearer token/Worker/SQLite; ใหม่ Cookie/CSRF) แยกแต่ละบทบาท
4. ตรวจทุกเมนู ครู/กิจการ/นักเรียน/ผู้ปกครอง บนจอ desktop/mobile และทดสอบสิทธิ์/แจ้งเตือนด้วย synthetic data
5. เปลี่ยนหน้า default เฉพาะ LAB เมื่อผ่าน parity gate; ข้อมูลจริงและระบบเก่าไม่ถูกแตะ

> **คำเตือน:** static preview ไม่ใช่ระบบพร้อมใช้งาน; เมนูที่เรียก API เดิมอาจยังทำงานไม่ได้ และห้ามนำไปแทน production `rd-connect-fast`.
