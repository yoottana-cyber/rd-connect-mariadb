## 4 พฤศจิกายน 2569 — ใช้ UI ต้นฉบับเป็นหน้าเริ่มต้น URL หลักของ MariaDB LAB

**ทำต่อจากสาขาเดิม** \`feature/exact-original-ui-rar-20261104\` โดยไม่สร้างโปรเจกต์ใหม่:

- หน้าเริ่มต้น: \`https://ratsada.ac.th/web/rd-connect-rebuild-lab/\` แสดงหน้า UI เดิม 108 ไฟล์แบบตรงต้นฉบับ พร้อม API compatibility เดิม แทนหน้า placeholder ของ MariaDB rebuild
- ระบบยังใช้ฐาน \`ratsadaa_rebuild_lab\`, Login แบบ HttpOnly Cookie + CSRF, และตัวเลือกสิทธิ์เดิม; **ไม่ได้ย้าย SQLite หรือเปิด Production** ผ่านการเปลี่ยน URL
- ผู้ใช้สามารถใช้ลิงก์ที่ **ไม่ลงท้ายด้วย slash**: ระบบตอบ redirect 308 ไปยัง URL ที่ลงท้าย \`/\` เพื่อให้ CSS, JavaScript, ไอคอน และหน้าเมนูโหลดถูกต้อง
- ไม่ต้องพิมพ์ \`/original-ui/\` อีก; เส้นทางเดิมยังคงรองรับชั่วคราวสำหรับแท็บ/ลิงก์เก่า
- เมื่อ \`RD_LEGACY_UI_PREVIEW=1\` และ \`RD_LEGACY_AUTH_PREVIEW=1\` ซึ่งมีใน DirectAdmin LAB อยู่แล้ว ระบบจะแสดง UI เดิมเป็นค่าเริ่มต้นโดยอัตโนมัติ ไม่มี Environment Variable ใหม่
- เส้นทาง \`/api/*\` ยังใช้ API MariaDB เดิม ไม่วิ่งผ่านตัวให้บริการไฟล์; ตัวเชื่อมฝั่ง Browser ใช้ native fetch เพื่อไม่วนลูปเมื่อเส้นทาง frontend/backend เหมือนกัน
- \`/sw.js\` บน URL หลักคงเป็นเวอร์ชันที่ **ไม่ cache ข้อมูลนักเรียน**; ระหว่างแปลง UI ยังปิดการติดตั้ง PWA/แจ้งเตือนใหม่ในโหมด compatibility
- **ยังต้องพัฒนาต่อ:** Student/Guardian portal, คะแนน, หนีเรียน -10 และ Push parity, admin บางเมนู; ห้ามถือว่าการสลับหน้าเริ่มต้นทำให้ API ครบ

**อัปเดต WinSCP เฉพาะสองไฟล์:** หลัง GitHub Desktop Fetch origin → Pull origin บน branch นี้ ให้อัปโหลด
\`src/server.cjs\` และ \`src/legacy-compat-preview.js\` ไปที่ \`/rd-connect-rebuild-lab/src/\` (เขียนทับเฉพาะ LAB) แล้ว Restart Node.js LAB ใน DirectAdmin และ Ctrl+Shift+R

**ย้อนกลับหน้าเริ่มต้น:** เปลี่ยน \`RD_LEGACY_AUTH_PREVIEW=0\` แล้ว Restart แอป LAB เพื่อให้กลับไปแสดง frontend ใหม่เดิมบน URL หลัก โดยไม่ลบฐานข้อมูลและไม่เปลี่ยนไฟล์; ตัวเลือกนี้ปิด compatibility login ด้วย

# RD CONNECT UI เดิม — แผนทดลองล็อกอินกับ MariaDB (4 พ.ย. 2569)

**สถานะ: LAB ONLY / PRODUCTION NO_GO / READ-ONLY BY DEFAULT / DAILY WRITE OPT-IN**

## เป้าหมายและสิ่งที่เสร็จ

- นำ `legacy-original-web/` จาก `rd-care.rar` 108 ไฟล์จริงมาแสดง ไม่เขียน UI เลียนแบบ
- ตัวเลือก `RD_LEGACY_UI_PREVIEW=1` เปิดหน้าเดิม `/original-ui/` แบบสาธิต UI เฉพาะ LAB
- ตัวเลือก **เพิ่มใหม่** `RD_LEGACY_AUTH_PREVIEW=1` (ต้องเปิดพร้อม flag ข้างต้น) เปิด cookie-auth adapter สำหรับบุคลากรบน LAB เท่านั้น (ค่าเริ่มต้นอ่านอย่างเดียว)
- รองรับฝั่งบุคลากร: `/api/auth/login`, `/api/auth/me`, `/api/auth/logout`, `/api/classrooms`, `/api/dashboard` (ภาพรวมบางตัวเลข/กราฟยังไม่ครบและแสดงป้ายเตือน)
- Legacy browser จะได้เพียง **non-secret UI marker** ไม่ใช่ bearer session token จริง; สิทธิ์ยังตรวจจาก `rd_session` HttpOnly Cookie + CSRF ฝั่ง Node/MariaDB
- เซสชันที่เก็บในเบราว์เซอร์ของหน้า preview ใช้คีย์ขึ้นต้น `rd_preview_` ไม่ทับ `rd_token` ของระบบเดิม; ปิด PWA auto-registration และ push intro ใน LAB preview
- POST/GET endpoints ที่ยังไม่แมปคืน HTTP 501 พร้อมคำอธิบายภาษาไทย ยกเว้นการบันทึกเช็กชื่อรายวันของ LAB ซึ่งต้องเปิด flag แยกต่างหาก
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
- `/api/attendance` (POST) ปิดการบันทึกตามค่าเริ่มต้น; เปิดเฉพาะการเช็กชื่อ **รายวันและวันที่ปัจจุบัน** ผ่าน flag `RD_LEGACY_DAILY_WRITE_LAB=1` และ route `/api/legacy-preview/attendance/daily` ของ LAB โดยตรวจ CSRF, ห้องที่รับผิดชอบ, รายชื่อครบทั้งห้อง และสถานะที่ถูกต้อง; `S.dailyWrite()` บันทึกแบบ transaction และ audit
- คำขออื่นที่ยังไม่รองรับแสดงข้อความภาษาไทยแทนรหัส `legacy_api_not_yet_mapped`
- GitHub CI ทดสอบทั้ง adapter read-only และว่าคำขอที่ถูกบล็อกไม่ถึง API จริง
- **WinSCP (FTP)** ไม่ใช่ SSH Terminal; ไม่ใช้ช่อง Console ของ WinSCP เพื่อรัน `git fetch`. หากต้องอัปเดตจาก Windows ไป LAB ผ่าน WinSCP ให้ดึงโค้ด GitHub Desktop ก่อน และอัปโหลดเฉพาะ `src/server.cjs`, `src/legacy-compat-preview.js` ของรอบนี้ (ไม่ Sync ทั้งโครงการ) หลังจากตรวจ Commit ที่ตรงกัน

## ข้อจำกัดที่ต้องแก้ก่อนใช้งานจริง

- บัญชีนักเรียน/ผู้ปกครองและ API portal ยังไม่แมป; ห้ามให้ประชาชนล็อกอินบนหน้า preview
- Dashboard: ตัวเลข/กราฟบางชนิดจาก rebuild ยังไม่มีข้อมูล parity; ตัวเลข 0 ใน preview ที่ขึ้นป้ายเตือน **ไม่ยืนยันว่าเป็นศูนย์จริง**
- เมนูบันทึกเช็กชื่อรายคาบ คะแนน การจัดการ และ Portal ยังบล็อก HTTP 501; รายวันบันทึกได้เฉพาะเมื่อเปิด flag ทดสอบ
- ระบบไม่ได้ถูกเปลี่ยนหน้าเริ่มต้น; Main app ยังเป็น `public/` รุ่น rebuild เดิม
- ต้องทำ permission + data-contract + error handling + Push parity พร้อม offline/live test ก่อนเปิดใช้งานจริง

## เปิดทดสอบการบันทึกเช็กชื่อรายวันจริงใน MariaDB LAB

**ต้องใช้นักเรียน/ครูทดสอบของ LAB เท่านั้น** ห้ามนำข้อมูลบุคคลจริงมาทดลอง หรือใช้บัญชีของฐาน production

1. ใน GitHub Desktop ใช้สาขา `feature/exact-original-ui-rar-20261104` แล้ว Fetch origin → Pull origin
2. WinSCP (FTP) อัปโหลด **เฉพาะไฟล์ที่เปลี่ยน** จาก `H:\\RD-CARE-MARIADB\\rd-connect-mariadb\\src\\` ไป `/rd-connect-rebuild-lab/src/` ได้แก่
   - `server.cjs`
   - `legacy-compat-preview.js`
   - `legacy-preview.cjs`
   ไม่ต้อง Sync ทั้งโครงการ / ไม่แตะ `rd-connect-fast` และ `node_modules`
3. ตรวจ Node.js LAB ต้องยังมี `RD_LEGACY_UI_PREVIEW=1` และ `RD_LEGACY_AUTH_PREVIEW=1`; เพิ่ม `RD_LEGACY_DAILY_WRITE_LAB=1` **เฉพาะเมื่อพร้อมทดลองบันทึกลงฐาน LAB**
4. Restart แอป `rd-connect-rebuild-lab` ใน DirectAdmin; เปิด `/original-ui/?login=staff` ใหม่
5. หน้าเว็บต้องแสดงป้าย **LAB • เช็กชื่อรายวันบันทึกลงฐานทดสอบได้ • เมนูอื่นยังไม่ครบ**
6. เข้าด้วยบัญชีครูที่ปรึกษาทดสอบที่ได้รับสิทธิ์ห้อง LAB; เลือกวันที่ปัจจุบัน; ตรวจรายชื่อให้ครบและเลือกสถานะ ก่อนกด `ยืนยันและบันทึกทั้งห้อง` แล้วตอบยืนยันเพิ่มเติมเมื่อระบบถาม
7. ระบบจะเรียก `/api/legacy-preview/attendance/daily` เท่านั้น และส่งผล `saved` กลับให้ UI เดิม; ตรวจรายการที่โหลดกลับหลังบันทึก
8. เมื่อเลิกทดลอง เปลี่ยน `RD_LEGACY_DAILY_WRITE_LAB=0` หรือเอาตัวแปรนี้ออก แล้ว Restart LAB เพื่อกลับเป็น read-only ในทันที

**ข้อควรระวัง**: หน้าเก่าแสดงสถานะเริ่มต้น 'มา' หากยังไม่มีรายการบันทึก — ต้องตรวจสอบก่อนยืนยัน เพราะการกดบันทึกทั้งห้องจะเขียนผลจริงในฐานทดสอบ การบันทึก `ขาด`/`สาย` อาจสร้างรายการแจ้งเตือนในฐาน LAB แต่ไม่ควรเปิดตัว dispatch push กับผู้รับจริง

### ขอบเขตความปลอดภัย

- Flag `RD_LEGACY_DAILY_WRITE_LAB` เป็น **off by default**
- การเรียกตรงต้องผ่านการล็อกอิน HttpOnly cookie + CSRF header ก่อน; ตรวจสิทธิ์ครูประจำห้องบนเซิร์ฟเวอร์
- ปฏิเสธห้องข้ามสิทธิ์, วันที่ไม่ใช่วันนี้, รายชื่อไม่ครบ, เลขประจำตัวซ้ำ, สถานะผิด และการบันทึกที่เกิน 120 รายการ
- ไม่แสดงผลว่า Push ถึงมือถือแล้ว และไม่ใช้ข้อมูล SQLite หรือ MariaDB production
- GitHub Actions ครอบคลุมการปฏิเสธคำขอ, request mapping และข้อมูลจำลองเท่านั้น **ยังไม่ใช่การทดสอบเขียนอ่านข้อมูล LAB จริงบนเซิร์ฟเวอร์**

## ระยะถัดไป: เช็กชื่อรายคาบ — เปิดอ่านข้อมูลใน UI เดิม (LAB)

- `/api/my-timetable` ใช้ `/api/timetable` ที่ตรวจสิทธิ์ครูเจ้าของตารางสอน แล้วปรับแค่ชื่อฟิลด์เพื่อให้หน้าเก่าแสดงรายวิชา คาบคู่ และห้องได้
- `/api/my-timetable/week-status?start=YYYY-MM-DD` ใช้ `/api/legacy-preview/period-week-status` (GET) ตรวจวันเริ่มสัปดาห์เป็นจันทร์ และนับข้อมูล `period_attendance` ของครูเจ้าของตารางสอนเท่านั้น ไม่เดาว่าคาบที่ยังไม่บันทึกเป็นขาดเรียน
- `/api/school/period-clock` ใช้ `/api/legacy-preview/period-clock` (GET) อ่านจาก `app_settings` ของ LAB; หากยังไม่มีการกำหนดครบ ระบบใช้ค่าเริ่มต้น 08:30 / 50 นาที (แสดงคำเตือนบนแถบ LAB) ไม่ควรตีความว่าเป็นตารางเวลาทางการของโรงเรียน
- `/api/timetable?date=...` และ `/api/attendance?kind=period` อ่านเฉพาะ **วันที่ปัจจุบัน**, คืนผลรายคาบและสถานะรายวันที่แยกกัน ไม่แก้ผลเช็กชื่อ
- **ห้ามบันทึกรายคาบ:** ในโหมด preview ปุ่ม `saveAttendance` ของรายคาบถูกปิดเฉพาะตอนให้บริการไฟล์ `app.js` จาก LAB โดยต้นฉบับบนดิสก์ยังคงเดิม; POST period/behavior/merit/notifications จาก frontend เดิมยังถูกบล็อก
- เมนูจัดการตารางสอนและรายงานเช็กชื่อรายวิชา **ยังไม่ครบ**; การคลิกอาจแสดงข้อความว่ากำลังเชื่อม API — ไม่ควรใช้ในการทำงานจริง

### อัปเดตใน WinSCP สำหรับการแสดงข้อมูลรายคาบ

1. GitHub Desktop เลือก `feature/exact-original-ui-rar-20261104`, Fetch origin → Pull origin
2. ใน WinSCP อัปโหลดจาก `H:\\RD-CARE-MARIADB\\rd-connect-mariadb\\src\\` ไปยัง `/rd-connect-rebuild-lab/src/` **สี่ไฟล์เท่านั้น**:
   - `server.cjs` (อัปเดต)
   - `legacy-compat-preview.js` (อัปเดต)
   - `legacy-preview.cjs` (อัปเดต)
   - `legacy-period-lab.cjs` (**ไฟล์ใหม่**)
3. ไม่ต้องเพิ่ม Env ใหม่: คง `RD_LEGACY_UI_PREVIEW=1` และ `RD_LEGACY_AUTH_PREVIEW=1`. Flag `RD_LEGACY_DAILY_WRITE_LAB` ยังควบคุมเฉพาะการบันทึกรายวันตามเดิม
4. Restart Node.js **LAB เท่านั้น** จาก DirectAdmin; Ctrl+Shift+R หน้า `/original-ui/?login=staff` แล้วกด **เช็กชื่อรายคาบ**
5. ใช้บัญชีทดสอบครูที่มีตารางสอนในฐาน LAB ถ้าไม่พบตารางสอน ให้ตรวจว่าฐาน LAB มีรายการ `timetables` อยู่จริง ไม่ใช่เติมข้อมูลหรือปรับสิทธิ์โดยคาดเดา
6. ตรวจตารางสอน, ช่องคาบ, จำนวนรายการที่เคยบันทึก, สถานะรายวัน และปุ่มบันทึกรายคาบต้องถูกปิด

**การคืนค่าด่วน**: หากหน้ารายคาบผิดปกติ ให้อัปโหลดไฟล์สี่รายการจาก Git Commit ก่อนหน้าที่ทราบว่าผ่านการทดสอบ หรือปิด `RD_LEGACY_AUTH_PREVIEW=0` แล้ว Restart LAB. ห้ามแก้ live `rd-connect-fast`.

## แก้ปุ่มออกจากระบบของ UI เดิม (LAB)

**สาเหตุ:** UI เดิมเรียก `await pwaTools.disable({silent:true})` ก่อนยิง Logout ซึ่งภายในรอ `navigator.serviceWorker.ready` ได้ไม่สิ้นสุดใน LAB ที่ปิดการลงทะเบียน Service Worker เพื่อกันการแจ้งเตือนจริง

**แก้ไข:** ตัวแสดงผล `src/legacy-preview.cjs` แปลง `logout()` เฉพาะ `app.js` ที่ส่งจาก LAB ให้ข้ามการปิด Push และเรียก `POST /api/auth/logout` ก่อน จากนั้นล้างสถานะเบราว์เซอร์เฉพาะเมื่อเซิร์ฟเวอร์ยืนยันสำเร็จ (หรือ cookie หมดอายุแล้ว 401) หากเครือข่าย/เซิร์ฟเวอร์มีปัญหา จะไม่แสร้งว่า Logout สำเร็จและจะแสดงข้อผิดพลาดภาษาไทย

**อัปเดตเพียงไฟล์เดียว:** GitHub Desktop → Fetch/Pull สาขา `feature/exact-original-ui-rar-20261104`; WinSCP FTP อัปโหลด `src/legacy-preview.cjs` ไปยัง `/rd-connect-rebuild-lab/src/legacy-preview.cjs` แล้ว Restart แอป LAB ใน DirectAdmin และ Ctrl+Shift+R หน้าเว็บเดิม

**ผลทดสอบ:** CI ตรวจว่าข้อมูลเช็กชื่อที่ยังไม่ได้บันทึกจะต้องได้รับการยืนยันก่อนออก, ไม่รอ Service Worker, เรียก Logout ไปเซิร์ฟเวอร์จริง, ไม่ลบสถานะในกรณี HTTP 503 และยืนยันว่าไฟล์ `legacy-original-web/app.js` ต้นฉบับไม่ได้ถูกแก้ไข

**ข้อจำกัด:** ยังต้องตรวจการออกจากระบบใน Browser และการตัด Cookie บน LAB จริงอีกครั้ง; ชุดทดสอบอัตโนมัติเป็น mock และการตรวจ static routing ไม่ใช่การทดสอบ LIVE. 

## ครูเพิ่มและจัดการตารางสอนด้วยตัวเอง — รุ่น UI เดิม (LAB)

สถานะ **LAB ONLY / NO_PRODUCTION_RELEASE**; เปิดเฉพาะฐาน `ratsadaa_rebuild_lab`, ไม่ใช่ SQLite production

- `/api/classrooms/catalog` ในหน้าเว็บเดิม map เป็น `GET /api/legacy-preview/classrooms/catalog`, แสดงห้องเรียนที่เปิดใช้งานทั้งหมดเพื่อให้ครูที่ยังไม่เคยสอนเลือกห้องได้ (ต้องมีเซสชันบัญชีครูหรือฝ่ายกิจการ)
- `POST /api/my-timetable` ของหน้าเดิม map เป็น `POST /api/legacy-preview/my-timetable`; `POST /api/my-timetable/:id/update` และ `.../:id/archive` map ไปเส้นทางทดสอบที่ตรงกัน
- แปลง `period` และ `end_period` จาก UI เดิมเป็น `period_start` และ `period_end` ของ MariaDB
- ไม่รับ `teacher_id` จาก browser: เซิร์ฟเวอร์ใช้เจ้าของจาก HttpOnly cookie, ตรวจ CSRF, ตรวจบทบาท `teacher` หรือ `affairs`, วัน/คาบเดี่ยว/คาบคู่, ห้องเรียนเปิดใช้งาน และตารางสอนคาบซ้อนด้วย `S.scheduleWrite` ที่มี transaction
- ครูแก้ไขหรือลบได้เฉพาะรายการของตน และห้ามแก้ไข/ลบเมื่อมีประวัติการเช็กชื่อแล้ว; ไม่ให้บัญชี admin สร้างรายการโดยแอบอ้างว่าเป็นครู
- **ค่าเริ่มต้นปิดการเขียน:** เปิด `RD_LEGACY_TIMETABLE_WRITE_LAB=1` เพิ่มใน DirectAdmin เฉพาะแอป `rd-connect-rebuild-lab` แล้ว Restart; หากถอด/ตั้งเป็น `0` การเพิ่ม แก้ไข ลบ จากหน้าเดิมจะถูกปฏิเสธ HTTP 403 ทันที
- ปุ่มรายคาบยังอ่านอย่างเดียว (ยังไม่มี behavior+push parity), สวิตช์ `RD_LEGACY_DAILY_WRITE_LAB` ควบคุมเฉพาะเช็กชื่อรายวันตามเดิม

### อัปเดตไฟล์

1. GitHub Desktop: `feature/exact-original-ui-rar-20261104` → Fetch origin → Pull origin
2. WinSCP FTP: จาก `H:\RD-CARE-MARIADB\rd-connect-mariadb\src\` ไป `/rd-connect-rebuild-lab/src/` เขียนทับ **2 ไฟล์** คือ `server.cjs` และ `legacy-compat-preview.js`
3. DirectAdmin: คง `RD_LEGACY_UI_PREVIEW=1`, `RD_LEGACY_AUTH_PREVIEW=1`; เพิ่ม `RD_LEGACY_TIMETABLE_WRITE_LAB=1`; Restart Node.js Application เฉพาะ LAB
4. เปิด `https://ratsada.ac.th/web/rd-connect-rebuild-lab/original-ui/?login=staff`; **ออกจาก admin แล้วเข้าสู่ระบบด้วยบัญชีครู LAB** ไปที่ **ตารางสอนของฉัน** → เพิ่มรายการ → เลือกห้อง วัน วิชา และคาบ → บันทึก → กลับหน้าตารางสอนรายสัปดาห์
5. การทดสอบกับข้อมูลจริงของครู/นักเรียนยังไม่อนุญาตใน LAB; ใช้บัญชีและห้องทดสอบเท่านั้น กฎหักคะแนนหนีเรียน/แจ้งเตือนยังไม่เปิดผ่านหน้า UI เดิม

**ผลทดสอบ:** GitHub Actions ตรวจ flag, role/ownership, CSRF, การแปลงข้อมูล UI, การแก้/ลบ และการตอบปฏิเสธการแอบอ้างผ่าน mock API; ไม่ใช่การยืนยันการเขียน MariaDB จริงจากเบราว์เซอร์
