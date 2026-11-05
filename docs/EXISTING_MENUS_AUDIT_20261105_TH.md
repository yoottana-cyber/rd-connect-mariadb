# RD CONNECT — ตรวจทุกเมนูเดิมก่อนเพิ่มฟังก์ชันใหม่ (5 พ.ย. 2569)

## สถานะหลัก

**เป็นการตรวจโค้ด frontend + API bridge + Node/MariaDB บน Branch `feature/exact-original-ui-rar-20261104` เท่านั้น** ไม่ได้เข้าสู่ระบบด้วยบัญชีจริงบนเว็บไซต์โรงเรียนและไม่ได้ทดสอบการบันทึกบนฐานข้อมูลจริง ห้ามตีความว่าการมี route = ฟังก์ชันทำงานสมบูรณ์

- **R (Route present)**: พบเส้นทางที่สอดคล้องในโค้ด แต่ยังไม่ได้ยืนยันการใช้งานบนเว็บไซต์จริง
- **P (Partial / known restriction)**: ใช้ได้บางส่วนหรือยังมี endpoint ที่คืน 501 / 409 / missing
- **X (Missing mapping)**: พบเมนูใน frontend แต่ไม่มี handler ที่รองรับคำขอหลัก
- **F (Fixed in this PR)**: เพิ่ม handler และชุดทดสอบออฟไลน์แล้ว; ต้อง deploy และตรวจด้วยบัญชีจริงก่อนเปลี่ยนเป็น Verified
- **V (Verified live)**: ต้องมีผลตรวจจากการเปิดหน้า/คลิก/บันทึกบนเซิร์ฟเวอร์จริงด้วยสิทธิ์และข้อมูลที่ถูกต้อง — **ยังไม่มีรายการใดได้รับสถานะ V จากการตรวจรอบนี้**

## เมนูหลัก ฝั่งบุคลากร

| เมนูที่มีอยู่ | สถานะการตรวจโค้ด | สิ่งที่พบ / ต้องตรวจต่อ |
|---|---|---|
| หน้าหลัก Dashboard | P | GET dashboard mapped แต่บาง metrics ตอบ 0 แบบ partial และวันที่ย้อนหลัง 409 |
| เช็กชื่อรายวัน | P | อ่าน/บันทึกผ่าน MariaDB มีแล้ว แต่หน้าเก่าปิดการดูย้อนหลัง |
| เช็กชื่อรายคาบ | P | API รองรับการเช็กชื่อรายคาบ ปัจจุบันเท่านั้น และครูต้องเป็นเจ้าของตาราง |
| ตารางสอนของฉัน | R | GET และ POST create/update/archive มี backend; ยังต้องคลิกจริงกับบัญชีครู |
| ศูนย์ครูที่ปรึกษา | P | ห้องที่ปรึกษา mapped แต่ API แจ้งเตือน/หนีเรียนบางรายการยังไม่มี |
| มาสาย | X | หน้าเดิมอ้างอิง late/self/requests และ late/self/code ที่ bridge ไม่รองรับครบ |
| จุดสแกน QR มาสาย | X | late/qr/queue, late/qr, late/qr/print และ push/target ยังไม่ครบ |
| คะแนนพฤติกรรม | P | บันทึกเป็นชุดได้ แต่ต้องตรวจรายการกฎและประวัติ/สิทธิ์จริงรายบทบาท |
| ติดตามคะแนนพฤติกรรม (ครู) | R | มี summary ผ่าน MariaDB, ต้องทดสอบรายการคลิกนักเรียนจริง |
| บันทึกการปรับพฤติกรรม | R | มี preview + commit; ต้องยืนยันการใช้งานและประวัติไม่ซ้ำ |
| คะแนนความดี | P | บันทึกผ่าน score bulk; ตรวจหลักเกณฑ์และการเปิด/ปิดกฎ |
| ตรวจสอบขาด / Alerts | X | API alerts และ truancy/advisor ไม่ครบ |
| ฝ่ายกิจการนักเรียน | P | อ่านหัวหน้าระดับ/ครูที่ปรึกษา/คะแนน/มาตรการ/รายงานได้บางส่วน; ข้อความนักเรียนและ API วันหยุด/เตือนอัตโนมัติยังไม่ครบ |
| สถิติจำนวนนักเรียน | **F** | เพิ่ม GET summary ห้อง active กับนักเรียน active/paused จริง ไม่เติมข้อมูลสมมติ |
| จัดการนักเรียน | P | CRUD และ unified import มีส่วนที่ map; transfer-plans/enrollments ในหน้าเดิมไม่ครบ |
| บัญชีนักเรียน | X | frontend ใช้ admin/portal/summary/accounts/room-status ซึ่งยังไม่มี bridge เทียบเท่าครบ |
| บัญชีผู้ปกครอง | X | provisioning/reset/status/delete ยังไม่ครบ |
| ความสัมพันธ์ผู้ปกครอง | X | links/guardian finder/revoke ยังไม่ครบ |
| ครูและระบบ | P | บัญชี/ครูที่ปรึกษา map; notification policy โรงเรียนและนำเข้าบางประเภทยังไม่ครบ |
| ตั้งค่าระบบโรงเรียน | X | GET/POST admin/school-settings แบบฟอร์มรวม + ประวัติยังไม่มี |
| ตรวจสอบตารางสอนและคาบซ้อน | **F** | เพิ่ม GET ดูตารางสอนจาก MariaDB และตรวจคาบซ้อนของครู/ห้อง พร้อมคาบคู่ |
| ทะเบียนและตารางสอนรายภาคเรียน | X | GET/POST admin/term-snapshots พร้อม snapshot history ยังไม่รองรับ |
| ศูนย์แจ้งเตือน | P | ตัวอ่าน notification ของ MariaDB มี แต่ dashboard/Push diagnostics/การติดตามเฉพาะครูยังไม่ครบ |
| ต่ออายุการเข้าสู่ระบบบุคลากร | **F** | เพิ่ม POST keep-alive เฉพาะ remembered sessions ที่ยังไม่หมดอายุ พร้อมตรวจ cookie/CSRF |

## เมนูย่อย ฝ่ายกิจการนักเรียน

| เมนูย่อย | สถานะ | สิ่งที่เหลือ |
|---|---|---|
| ติดตามเช็กชื่อ | P | attendance/people mapped; closed-days/reminder-status/remind/settings ไม่ครบ |
| หัวหน้าระดับ/ที่ปรึกษา | R | GET people + POST heads/advisor mapped ต้องดูข้อจำกัดสิทธิ์/การจัดการหลายคน |
| เกณฑ์พฤติกรรม | R | กฎ/นโยบายมี API map ต้องตรวจ save/delete ในเว็บจริง |
| ติดตามคะแนน | R | summary/history และรายละเอียดนักเรียนแก้ก่อนหน้า ต้องตรวจแต่ละคลิก |
| ติดตามการปรับพฤติกรรม | R | ข้อมูล summary + approved adjustments ต้องตรวจข้อมูลจริง |
| ภาคทัณฑ์/ทัณฑ์บน | R | create/list/review/notify-advisors มี API แล้ว ต้องทดสอบบนบัญชีฝ่ายกิจการ |
| ส่งข้อความนักเรียน | **X** | affairs/messages/sent, affairs/messages/send และ portal/messages ยังไม่มี backend ครบ |
| รายงานฝ่ายกิจการ | R | summary/trends, XLSX/PDF เพิ่มก่อนหน้า ต้องตรวจบนเว็บไซต์กับสิทธิ์กิจการ |

## เมนูย่อย ครูและระบบ

| เมนูย่อย | สถานะ | สิ่งที่เหลือ |
|---|---|---|
| ภาพรวม | R | ใช้รายการครู/ห้องที่โหลดจาก API |
| บัญชีบุคลากร | P | CRUD บุคลากรมี route; นำเข้าบุคลากรอาจยังไม่มี |
| ครูและตารางสอน | P | ครูที่ปรึกษาและตารางสอนบาง route ใช้ได้ ตรวจหลายที่ปรึกษา |
| นำเข้าข้อมูล | P | unified import มี API แต่ portal roster/file-jobs ไม่ครบ |
| ตั้งค่าการแจ้งเตือน | **X** | admin/notification-preferences สำหรับควบคุม schoolwide Push ไม่ครบ |

## นักเรียนและผู้ปกครอง

| หน้า / ฟังก์ชัน | สถานะ | สิ่งที่เหลือ |
|---|---|---|
| เข้าสู่ระบบและดูข้อมูลตนเอง | R | cookie session และ portal/children/records/truancy มี handler |
| ต่ออายุการเข้าสู่ระบบ | **F** | เพิ่ม POST portal/auth/keep-alive สำหรับ remembered sessions ที่ยังไม่หมดอายุ |
| ข้อความของนักเรียน | **X** | portal/messages และการทำเครื่องหมายอ่าน ยังไม่มี API ที่ครบ |
| สแกน QR มาสายจากบัญชีนักเรียน | X | portal/late/qr ยังไม่ครบ |
| สมัคร/ตรวจ Push รายอุปกรณ์ | X | portal/push และ portal/student-push APIs ยังไม่ map ครบ |
| ประวัติข้อมูลนักเรียน/ผู้ปกครอง | P | history บางส่วนมี, ต้องยืนยัน response shape และสิทธิ์ของแต่ละบุตร |

## การจัดลำดับแก้ไขหลังรอบนี้

1. **กลุ่มข้อมูลสำคัญในชีวิตประจำวัน:** ตรวจเช็กชื่อรายวัน/รายคาบย้อนหลัง, หนีเรียน/alerts, QR มาสาย พร้อมสิทธิ์ผู้ปกครอง
2. **กลุ่มบริหารบัญชี:** บัญชีนักเรียน ผู้ปกครอง ความสัมพันธ์ จัดการสิทธิ์ ลบ/พักบัญชี
3. **กลุ่มฝ่ายกิจการ:** เตือนอัตโนมัติ วันหยุด ข้อความนักเรียน
4. **กลุ่มผู้ดูแลระบบ:** school-settings + audit history, notification preferences + Push dispatcher
5. **กลุ่มภาคเรียน:** term snapshots และประวัติห้องย้อนหลัง

การมีชื่อ API ใน frontend หรือมี backend handler ไม่ใช่หลักฐานว่าเมนูใช้งานได้จริง รอบทดสอบเว็บต้องคลิกเมนู กรอง/ค้นหา บันทึกเมื่อมีสิทธิ์ ดูผลจาก MariaDB และยืนยันว่าข้อมูลไม่ซ้ำหรือสูญหาย

## สิ่งที่แก้ใน PR รอบนี้

- `src/legacy-menu-repairs-live.cjs` (ใหม่): GET student statistics / timetable audit แบบอ่านข้อมูลจริง
- `src/server.cjs`: route และ remembered-session keep-alive พร้อม CSRF/role/cookie
- `src/legacy-compat-preview.js`: forward 4 endpoint ใหม่ โดยไม่ส่ง bearer token เดิม
- `tests/legacy-menu-repairs-live.test.cjs`: ครอบคลุม authorization, empty rooms, overlapping double periods และ cookie renewal
- ไม่รัน SQL / ไม่เพิ่มตาราง / ไม่แตะประวัติข้อมูลนักเรียน

**หมายเหตุ:** การตรวจครั้งนี้เป็น code audit + offline tests ไม่ใช่ live acceptance; รายการ X ยังไม่ถือว่าได้รับการแก้ไขทั้งหมด
