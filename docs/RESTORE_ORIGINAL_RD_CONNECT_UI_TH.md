# RD CONNECT MariaDB — ใช้หน้าตาของ RD CONNECT รุ่นเดิม (Node.js + SQLite)

## ต้นฉบับที่ใช้จริง

ต้นฉบับ Repository `yoottana-cyber/rd-care`, สาขา `feature/school-root-subdomain`:

- `web/login.css` — หน้าเลือกบทบาทและหน้าเข้าสู่ระบบสีเขียว พร้อมตราโรงเรียนรัษฎา
- `web/reference-ui.css` — แถบเมนูและการค้นหาเมนู
- `web/smart-school-ui.css` — เมนูสีกรมท่า Dashboard Smart Apps และการ์ดสถิติ
- `web/mobile-app.css` — แถบเมนูมือถือและ Bottom Sheet
- `web/portal-mobile.css` — หน้าแอปมือถือของนักเรียนและผู้ปกครอง
- `web/rd-design-system.css` — สี ฟอนต์ พื้นหลัง รูปทรง ตาราง และ UI ระยะห่าง
- `web/icons/rd-connect.svg` — ไอคอนเวกเตอร์ RD CONNECT

**ไม่ได้เขียนหน้าตาใหม่จากการคาดเดา**: คัดลอกไฟล์ CSS ต้นฉบับมาไว้ใน `public/rd-original-*.css` โดยตรง แล้วปรับโครง DOM และ class ของ `public/app.js` ให้ตรงกับ CSS เดิม ในขณะที่ API, MariaDB, สิทธิ์ผู้ใช้งาน, Cookies, CSRF, Push และตัวส่งอัตโนมัติยังเป็นชุด MariaDB

**โลโก้โรงเรียน** อ้างอิง URL เดิมที่เว็บไซต์รุ่น SQLite ใช้: `https://www.ratsada.ac.th/images/symbol.png`. เพิ่ม CSP allowlist เพียงโฮสต์ภาพนี้โดยเฉพาะ ไม่เปิด API ข้ามโดเมน

## ส่วนที่ย้ายแล้ว

1. หน้าเริ่มต้นเลือกผู้เข้าใช้งาน 3 บทบาท: ครู/บุคลากร นักเรียน ผู้ปกครอง
2. หน้าล็อกอินพื้นหลังเขียวอ่อน กรอบตราโรงเรียนขนาดใหญ่ และหัวแถบสีเขียว
3. หน้าเจ้าหน้าที่/ครู/แอดมิน: แถบเมนูด้านซ้ายสีกรมท่า จัดกลุ่ม ค้นหาชื่อเมนูและย่อ/ขยายได้
4. หน้า Dashboard: แถบยินดีต้อนรับแบบเดิม Smart Apps หลากสี การ์ดสถิติ
5. มือถือครู: เมนูล่าง + แผงเมนูเพิ่มเติม
6. นักเรียน/ผู้ปกครอง: สลับเป็นโครง `rd-portal-mobile` พร้อมการ์ดและ Bottom Navigation ของรุ่นเดิม
7. หน้าฟอร์มที่มีอยู่ใน MariaDB ยังคงเรียก API เดิม; จัดการรูปแบบด้วย `rd-original-adapter.css`

## สิ่งที่ยังไม่สามารถรับรองว่าเหมือนต้นฉบับ 100%

หน้าตาที่มีในรุ่นเดิม **แต่ MariaDB ยังไม่มี API หรือข้อมูลที่เทียบเท่า** จะไม่ถูกสร้างเป็นเมนูหลอก. ตัวอย่างเช่น กราฟสถิติย้อนหลังหลายช่วงเวลา ข้อความของฝ่ายกิจการ และแผงติดตามบางรายการ. Dashboard มาใช้สถิติวันที่มีจริงจาก MariaDB; ป้าย `LAB` ช่วยไม่ให้เข้าใจผิดว่าเป็นระบบใช้งานจริง. ต้องทดสอบภาพหน้าจอเทียบกันจากเซิร์ฟเวอร์โรงเรียนอีกครั้งจึงจะรับรองเรื่อง Pixel Parity ได้

## อัปเดตแบบง่าย — ไม่แตะฐานข้อมูล

1. GitHub Desktop เลือก `rd-connect-mariadb` สาขา `feature/restore-original-rd-connect-ui` หลัง CI ผ่าน
2. WinSCP Sync ไปเฉพาะ LAB `/home/ratsadaa/rd-connect-rebuild-lab/`, **ปิด Delete Remote**; ไม่ทับ `.env`, `node_modules`, ข้อมูลจริง และ Backup
3. Restart เฉพาะ Node.js LAB (ไฟล์ `src/server.cjs` เพิ่ม Static Allowlist และ CSP)
4. เปิด `https://ratsada.ac.th/web/rd-connect-rebuild-lab/` ใน Incognito เพื่อดูหน้าเลือกบทบาทและเข้าใช้งานตามสิทธิ์เดิม
5. ดู Dashboard Desktop + Mobile และลองบันทึกการเช็คชื่อ/ประวัติเฉพาะ **บัญชีทดลองที่ได้รับอนุญาต** เท่านั้น

**ไม่ต้องรัน `db:install`, `phase2d:apply`, `phase2:apply` และไม่ต้องสร้าง VAPID ใหม่**. GitHub Actions ตรวจโค้ดให้อยู่แล้ว; ไม่จำเป็นต้องรัน `update:check` ซ้ำเพียงเพราะเปลี่ยน CSS

**สถานะ:** LAB ONLY / Production NO_GO; ไม่ย้ายข้อมูล SQLite, ไม่ Merge ไป main, ไม่แก้ไขเว็บจริงจนกว่าจะมีการนำขึ้นทดสอบด้วยตนเอง
