# RD CONNECT — REBUILD CLEAN V1 (MariaDB + Node.js + New Web)

**ชุดเว็บและฐานข้อมูลที่เขียนใหม่จากศูนย์** สำหรับโรงเรียนรัษฎา โดยอิงความต้องการใช้งาน ไม่ได้นำโค้ดหน้าเว็บหรือ API รุ่นเดิมมาเป็นโครงร่าง ไม่ได้ใช้ Cloudflare Worker, D1 หรือ SQLite

> **สถานะ: STAGING / TEST ACCEPTANCE — PRODUCTION NO_GO**
>
> สิ่งที่ส่งเป็นโค้ดและฐานข้อมูลใหม่ที่สามารถติดตั้งเพื่อทดสอบการใช้งานได้ แต่ยังไม่ผ่านการรันบน MariaDB 10.4 ของโรงเรียนจริง ไม่มีข้อมูลนักเรียนจริง และยังไม่ผ่านการทดสอบโหลด/ความปลอดภัย/กู้คืน จึงไม่รับรองว่าเปิดให้ผู้ใช้ทั้งโรงเรียนได้ทันที

## โครงสร้างไฟล์ใหม่

```
package.json
src/core.cjs                 # validation, score, scrypt
src/database.cjs             # mysql2 pool, transaction, errors
src/admin.cjs                # admin, import, advisors, rules
src/service.cjs              # timetable, attendance, conduct, late, portal
src/server.cjs               # new HTTP server, sessions, CSRF, auth, static site
public/index.html            # completely new frontend
public/app.js                # staff / student / guardian UI
public/style.css             # modern responsive green-white UI
public/brand.png             # generic icon (not the official school crest)
public/manifest.webmanifest  # PWA
public/sw.js                 # push display (NO sensitive offline caching)
db/001_schema.sql            # MariaDB new schema, no legacy data
scripts/schema.cjs           # fresh-install/verify guard
scripts/admin.cjs            # bootstrap single admin
scripts/push-dispatch.cjs    # opt-in synthetic LAB only
scripts/release-gate.cjs     # conservative NO_GO
tests/                       # offline unit + structural tests
```

## หลักการรักษาระบบที่มีอยู่

- **อย่า** แตก ZIP ทับ application root ของ RD CONNECT SQLite หรือ `node-hosting` Staging รุ่นก่อน
- **อย่า** ใช้ฐาน `ratsadaa_connect`, `ratsadaa_connect_lab` หรือฐาน SQLite ที่มีข้อมูลจริง
- สร้าง **Node.js App ใหม่** และ **MariaDB เปล่าใหม่** โดยตั้งชื่อแบบลงท้าย `_lab` เช่น `ratsadaa_rdconnect_rebuild_lab` (ชื่อจริงใน DirectAdmin อาจมี prefix เพิ่ม; ใช้ชื่อเต็มที่ปรากฏใน Control Panel)
- ไม่เชื่อมบัญชีผู้ใช้เดิม ไม่ย้ายข้อมูลอัตโนมัติ ไม่เปิด public API ของแอปเดิม
- ไม่มีรหัสผ่าน/บัญชีผู้ใช้จริงใน ZIP

## ขั้นตอน DirectAdmin — ติดตั้งบน LAB เท่านั้น

1. ใน DirectAdmin สร้าง MariaDB **ใหม่ ว่างจริง** ตั้งค่า character set **utf8mb4**, user ใหม่ และสิทธิ์เฉพาะฐานใหม่นี้ (CREATE, ALTER/INDEX, SELECT, INSERT, UPDATE, DELETE และ REFERENCES สำหรับการติดตั้ง; ลดสิทธิ์หลังติดตั้งได้)
2. ตั้ง Application Root ใหม่แยกจากของเดิม เช่น `/home/<account>/rd-connect-rebuild-lab/` และ Application URL ใหม่เป็น HTTPS ของ Staging (ห้ามทับ URL ระบบใช้งาน)
3. อัปโหลด ZIP, Extract ให้มี `package.json`, `src/`, `db/`, `public/`, `scripts/` ใน Application Root เดียวกัน
4. ตั้ง Node.js 24.x และ Startup File `src/server.cjs` (ถ้า DirectAdmin ต้องใช้ `app.js` ให้ใช้ `app.js` ที่ให้ไว้ในแพ็กเกจ)
5. ใช้ **Run NPM Install** ติดตั้ง `mysql2`, `qrcode`, `web-push` ตาม `package.json` โดยใช้เครือข่ายของโฮสต์โรงเรียน
6. เพิ่ม Environment Variables ตาม `.env.example` (ไม่มี secret จริงใน ZIP):

```
NODE_ENV=production
RD_DB_HOST=localhost
RD_DB_PORT=3306
RD_DB_NAME=ratsadaa_rdconnect_rebuild_lab
RD_DB_USER=<user ของฐาน LAB ใหม่>
RD_DB_PASSWORD=<secret ผ่าน DirectAdmin เท่านั้น>
RD_PUBLIC_ORIGIN=https://staging.example.ac.th
RD_APP_MOUNT=/
RD_APP_SECRET=<สุ่มข้อความยาวอย่างน้อย 48 ตัว>
RD_SCHEMA_CONFIRM=CREATE_NEW_EMPTY_RD_CONNECT_LAB_ONLY
```

`RD_PUBLIC_ORIGIN` ต้องเป็น HTTPS origin ของ Application URL ใหม่เท่านั้น; `RD_APP_MOUNT` เป็น `/` สำหรับ subdomain แยก หรือใช้ mount path ที่ตั้งจริง เช่น `/web/rd-connect-new` (ไม่มี `/` ปิดท้าย); ทั้งสองต้องตรงกับ reverse proxy

7. เข้า **Setup Node.js App → Run JS Script** รันตามลำดับ:

   - `npm test` (หรือเลือก script `test`) : ต้อง `fail 0`
   - `db:check` : ต้อง `RD_REBUILD_SCHEMA_PREFLIGHT_PASS` พร้อมจำนวน schema 21 ตาราง, 29 FK
   - หากผ่านและมี backup ของฐาน LAB ว่างแล้ว จึงรัน `db:install` **ครั้งเดียวเท่านั้น**
   - `db:verify` : ต้อง `RD_REBUILD_SCHEMA_VERIFY_PASS`

8. สำหรับการสร้างผู้ดูแลคนแรก **เฉพาะฐาน LAB ใหม่** เพิ่ม Environment Variables ชั่วคราว:

```
RD_ADMIN_CONFIRM=BOOTSTRAP_ONE_ADMIN_ON_NEW_LAB
RD_ADMIN_USERNAME=admin
RD_ADMIN_NAME=ผู้ดูแลทดสอบ
RD_ADMIN_PASSWORD=<รหัสผ่านใหม่ที่ยาวอย่างน้อย 12 ตัว>
```

   รัน `admin:create` ครั้งเดียว ต้อง `RD_REBUILD_ADMIN_CREATED` จากนั้น **ลบ `RD_ADMIN_PASSWORD`, `RD_ADMIN_CONFIRM`, `RD_SCHEMA_CONFIRM` จาก Environment Variables** ให้หมด และ Restart Node.js App

9. เปิด URL ทดสอบของแอปใหม่; หน้า Login ต้องแสดง; ตรวจ `/api/health` ต้องเป็น `production_ready:false` เพื่อยืนยันยังไม่ผ่าน release gate
10. สร้างบัญชีครู/นักเรียน/ผู้ปกครอง **ข้อมูลสมมติ** นำเข้า CSV ตัวอย่าง และทดสอบครบทุกบทบาท

### การใช้ MariaDB Installer อย่างปลอดภัย

- Installer สั่ง `CREATE TABLE` **บนฐานใหม่ที่ไม่มีตารางหรือ View เท่านั้น**; ปฏิเสธฐานที่ไม่ว่างหรือไม่ลงท้าย `_lab`
- บังคับ `utf8mb4` และคำยืนยันเฉพาะ; ไม่สั่ง `CREATE DATABASE`, `DROP DATABASE`, `TRUNCATE` หรือ `DELETE` ในตัวติดตั้ง
- **MariaDB DDL ไม่สามารถ Rollback ได้ตามปกติ** หาก `db:install` หยุดกลางทาง ห้ามรันซ้ำหรือ Reset โดยไม่ตรวจ schema และ backup ก่อน
- ตาราง 21 รายการและ Foreign Keys 29 รายการเป็น Schema **ใหม่ทั้งหมด** ไม่ใช่ 63/119 เดิม; มี 48 ห้องเรียนที่ seed เป็น metadata เท่านั้น ไม่มีนักเรียนจริง

## ฟีเจอร์ที่มีโครงสร้างและ UI ให้ทดสอบ

| กลุ่ม | ระบบใหม่ใน V1 | เงื่อนไข/หมายเหตุ |
|---|---|---|
| Login | ครู/กิจการ/แอดมิน/นักเรียน/ผู้ปกครอง | Hash scrypt, Cookie HttpOnly, CSRF, remember 30 วัน; ยังต้อง penetration test |
| ห้องเรียน | 48 ห้อง, ครูที่ปรึกษาหลายคน | แอดมินกำหนดในหน้าเว็บ/CSV |
| นำเข้า | ครู, นักเรียน, ผู้ปกครอง, ลิงก์นักเรียน, ที่ปรึกษา | CSV เป็น batch 150 แถว, transaction ต่อ batch; ยังต้องทดสอบ 1,751 records จริงแบบนิรนาม |
| เช็คชื่อ | รายวัน/รายคาบ | role guard, ย้อนหลังไม่เกิน 14 วัน; ยังต้องทดสอบ race และ edge cases |
| ตารางสอน | เพิ่ม/แก้ไข/ยกเลิก, ตรวจคาบชน | row lock; ยังไม่ผ่านการทดสอบ concurrent writes บน MariaDB โรงเรียน |
| คะแนน | พฤติกรรม, ความดี, ปรับพฤติกรรมแยกบัญชี | warnings 2/1/0, ความผิดรุนแรงเฉพาะกิจการ/แอดมิน |
| หนีเรียน | รายคาบ -10 และยกเลิกเมื่อแก้สถานะ | ต้องทดสอบการแก้รายวัน/รายคาบไขว้ย้อนหลังเพิ่มเติม |
| QR มาสาย | QR ถาวรพร้อมพิมพ์, ลงชื่อหลัง 08:00 | Auto approve เฉพาะนักเรียน login; ยังต้องตรวจปฏิทินวันหยุด |
| ผู้ปกครอง | ดูเฉพาะลูกที่ผูกบัญชี | ประวัติรายวัน รายคาบ คะแนน และมาสาย |
| Push | Subscription / Outbox / dispatch LAB | ยังไม่เปิด Cron ส่งจริง; ทดสอบ VAPID/คลิก/Retry เพิ่มก่อน release |
| UI | responsive/PWA สีเขียว-ขาว | ไอคอนทั่วไป ไม่ใช่ตราโรงเรียนจริง |

## รายการที่ยังไม่ผ่านเกณฑ์ Production

- ทดสอบ MariaDB 10.4 จริง: schema installer, FK, query, transations และ recovery หลัง install failure
- UAT ทุกบทบาทบนมือถือและ desktop รวมหน้า Student Affairs, head-of-level, timetable, imports
- Concurrency จริงสอง Session: ครูห้องเดียวกัน, ต่างห้อง, update/archive, check-in พร้อมกัน, retry/deadlock
- สอบทานกฎคะแนน, กฎการยกเลิกหนีเรียนเมื่อแก้รายวันย้อนหลัง, วันหยุด/ภาคเรียน และข้อยกเว้นรายห้อง
- การส่ง Push VAPID ของผู้ปกครอง/นักเรียน/ครูจริง รวมกรณีแพ็กเก็ตซ้ำและบริการหยุดกลางทาง
- ชุดนำเข้าบัญชี 1,751 คนจากไฟล์นิรนาม, การย้ายข้อมูล SQLite จริง และ reconciliation รายตาราง
- การสำรอง MariaDB อัตโนมัติแบบเข้ารหัสและ **restore drill**; cron queue receipts/monitoring และ incident response
- การตรวจ vulnerability, brute-force/login abuse, web headers/CSP, audit retention และการทดสอบข้อมูลส่วนบุคคลของนักเรียน
- ฟังก์ชันเพิ่มเติมจากระบบเดิมบางรายการ เช่น school-term snapshots, grade-head workflow, สถิติขั้นสูง, รายการพฤติกรรม bulk, notification preferences รายเหตุการณ์ ยังอยู่ในรายการพัฒนาต่อ

**คำสั่ง `release:gate` ต้องรายงาน `production:NO_GO` และจบด้วย exit 2 จนกว่าจะมีหลักฐานทดสอบครบ** ไม่ใช่ข้อผิดพลาดของตัวติดตั้ง

## ชุดทดสอบที่ทำได้ในเครื่องสร้างแพ็กเกจ

`node --test tests/*.test.cjs` — เป็น offline tests (29/29 ในสภาพแวดล้อมสร้างแพ็กเกจ) ที่ไม่อ่านฐานข้อมูล ไม่เปิด server และไม่สร้างข้อมูลจริง โดยทดสอบวันที่, สิทธิ์บางบทบาท, CSRF, route normalization, ความถูกต้องของ Schema และการปฏิเสธข้อมูลผิดรูปแบบ

> ห้ามส่งค่า `RD_DB_PASSWORD`, `RD_APP_SECRET`, รหัสผ่านผู้ดูแล หรือข้อมูลนักเรียนจริงเข้ามาในแชต ตรวจสอบ log แล้วส่งเฉพาะผลลัพธ์ที่ไม่เป็นข้อมูลส่วนตัว
