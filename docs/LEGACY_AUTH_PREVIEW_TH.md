# RD CONNECT UI เดิม — แผนทดลองล็อกอินกับ MariaDB (4 พ.ย. 2569)

**สถานะ: LAB ONLY / PRODUCTION NO_GO / READ-ONLY PREVIEW**

## เป้าหมายและสิ่งที่เสร็จ

- นำ `legacy-original-web/` จาก `rd-care.rar` 108 ไฟล์จริงมาแสดง ไม่เขียน UI เลียนแบบ
- ตัวเลือก `RD_LEGACY_UI_PREVIEW=1` เปิดหน้าเดิม `/original-ui/` แบบสาธิต UI เฉพาะ LAB
- ตัวเลือก **เพิ่มใหม่** `RD_LEGACY_AUTH_PREVIEW=1` (ต้องเปิดพร้อม flag ข้างต้น) เปิด read-only cookie-auth adapter สำหรับบุคลากรบน LAB เท่านั้น
- รองรับฝั่งบุคลากร: `/api/auth/login`, `/api/auth/me`, `/api/auth/logout`, `/api/classrooms`, `/api/dashboard` (ภาพรวมบางตัวเลข/กราฟยังไม่ครบและแสดงป้ายเตือน)
- Legacy browser จะได้เพียง **non-secret UI marker** ไม่ใช่ bearer session token จริง; สิทธิ์ยังตรวจจาก `rd_session` HttpOnly Cookie + CSRF ฝั่ง Node/MariaDB
- เซสชันที่เก็บในเบราว์เซอร์ของหน้า preview ใช้คีย์ขึ้นต้น `rd_preview_` ไม่ทับ `rd_token` ของระบบเดิม; ปิด PWA auto-registration และ push intro ใน LAB preview
- POST/GET endpoints ที่ยังไม่แมปทั้งหมดคืน HTTP 501 `legacy_api_not_yet_mapped` และไม่เขียนตารางของโรงเรียน
- ไฟล์ source ต้นฉบับ `legacy-original-web/*` **ไม่ถูกแก้ไข** ตัวปรับแปลงทำเฉพาะตอนให้บริการ preview เมื่อ flag เปิด

## ตรวจบน GitHub / ห้อง LAB

1. เข้า <https://github.com/yoottana-cyber/rd-connect-mariadb/pull/9> ตรวจ CI ว่าผ่านล่าสุดก่อนดำเนินการ
2. ใช้ GitHub Desktop บน Windows: อยู่สาขา `feature/exact-original-ui-rar-20261104`, เลือก Fetch origin → Pull origin ตามปกติ
3. บน **เซิร์ฟเวอร์ LAB เท่านั้น** และเมื่อ `git status --short` ว่าง:

```bash
cd /home/ratsadaa/rd-connect-rebuild-lab
git fetch origin
git switch feature/exact-original-ui-rar-20261104
git pull --ff-only origin feature/exact-original-ui-rar-20261104
npm test
npm run ui:parity-audit
```

4. ใน Node.js App ของ LAB เปิด Environment Variables:

```text
RD_LEGACY_UI_PREVIEW=1
RD_LEGACY_AUTH_PREVIEW=1
```

Restart **เฉพาะ Node.js Application ของ LAB**; ไม่แตะ `rd-connect-fast` หรือ production
5. เปิด `https://ratsada.ac.th/web/rd-connect-rebuild-lab/original-ui/?login=staff` และใช้ **บัญชี LAB สำหรับทดสอบเท่านั้น**; ไม่ใช้รหัสผ่านจริง/ข้อมูลนักเรียนจริงใน preview
6. ตรวจหน้า Login, sidebar, Dashboard, mobile และสังเกตป้าย `LAB • UI ต้นฉบับ • อ่านข้อมูลเท่านั้น • ฟังก์ชันยังไม่ครบ`

## ปิดการทดลองทันที

เปลี่ยน `RD_LEGACY_AUTH_PREVIEW=0` หรือเอา flag นี้ออกแล้ว Restart Node.js App LAB (UI reference ยังเปิดได้ถ้า `RD_LEGACY_UI_PREVIEW=1`)

## อัปเดต: หน้า Dashboard และเช็กชื่อรายวัน (อ่านอย่างเดียว)

- `/api/dashboard/advisor-rooms`: อ่านสถานะห้องที่ปรึกษาที่ได้รับมอบหมายจริง โดยเซิร์ฟเวอร์เช็กสิทธิ์ครู/ฝ่ายกิจการ/ผู้ดูแลระบบ และบังคับ `teacher_id` จากคุกกี้ ไม่รับจากผู้ใช้
- `/api/classrooms`: ปรับข้อมูลห้องให้ตรงกับการกรองครูที่ปรึกษาของหน้าเดิม; ไม่มอบสิทธิ์ห้องที่ไม่มีการมอบหมาย
- `/api/students`, `/api/attendance` (GET, `kind=daily`): อนุญาตอ่านรายชื่อนักเรียนและข้อมูลที่มีการบันทึกจริงเฉพาะ **วันที่ปัจจุบัน** จาก MariaDB ผ่าน API ที่ตรวจสิทธิ์เดิม หากยังไม่มีบันทึกจะไม่ปลอมว่าได้เช็กชื่อแล้ว
- `/api/attendance` (POST) **ยังบล็อก 501** เพื่อไม่ให้การกดบันทึกจาก UI เดิมเปลี่ยนฐานข้อมูลที่ยังไม่มีการตรวจ parity
- คำขออื่นที่ยังไม่รองรับแสดงข้อความภาษาไทยแทนรหัส `legacy_api_not_yet_mapped`
- GitHub CI ทดสอบทั้ง adapter read-only และว่าคำขอที่ถูกบล็อกไม่ถึง API จริง
- **WinSCP (FTP)** ไม่ใช่ SSH Terminal; ไม่ใช้ช่อง Console ของ WinSCP เพื่อรัน `git fetch`. หากต้องอัปเดตจาก Windows ไป LAB ผ่าน WinSCP ให้ดึงโค้ด GitHub Desktop ก่อน และอัปโหลดเฉพาะ `src/server.cjs`, `src/legacy-compat-preview.js` ของรอบนี้ (ไม่ Sync ทั้งโครงการ) หลังจากตรวจ Commit ที่ตรงกัน

## ข้อจำกัดที่ต้องแก้ก่อนใช้งานจริง

- บัญชีนักเรียน/ผู้ปกครองและ API portal ยังไม่แมป; ห้ามให้ประชาชนล็อกอินบนหน้า preview
- Dashboard: ตัวเลข/กราฟบางชนิดจาก rebuild ยังไม่มีข้อมูล parity; ตัวเลข 0 ใน preview ที่ขึ้นป้ายเตือน **ไม่ยืนยันว่าเป็นศูนย์จริง**
- เมนูบันทึกเช็กชื่อ รายคาบ คะแนน และการจัดการทั้งหมดถูกบล็อก HTTP 501 บน legacy preview
- ระบบไม่ได้ถูกเปลี่ยนหน้าเริ่มต้น; Main app ยังเป็น `public/` รุ่น rebuild เดิม
- ต้องทำ permission + data-contract + error handling + Push parity พร้อม offline/live test ก่อนเปิดใช้งานจริง
