# RD CONNECT Rebuild — Boundary and Acceptance Notes

- Clean new system. Only functional requirements reused; no legacy Cloudflare Worker, D1, SQLite, old Node migration adapter, or old UI are imported.
- Data boundaries: MariaDB database name ending `_lab`, distinct application root, distinct HTTPS staging origin.
- New school account structure: `accounts`, `students`, `student_account_links`, `guardian_student_links`, `classrooms`, `classroom_advisors`.
- Attendance: independent daily/per-period tables, one attendance row per student/day or student/timetable/day; history retained.
- Score: independent `conduct`, `merit`, `adjustment` ledgers. Warning free minor=2, moderate=1, serious/very serious=0. Auto truancy -10.
- Security: session token stored SHA-256 in DB, HttpOnly/Secure/SameSite Cookie, derived CSRF, explicit role checks, strict same-origin response, SQL bound params, no PII in error payloads.
- Concurrency: parent row locks for timetable writes, student/lesson locks for attendance; need live simultaneous writer test and review before school rollout.
- Notifications: outbox; web-push dispatch controlled by extra explicit synthetic LAB environment confirmation; never assumed enabled.
- Rollback: SQL DDL is not transactional. Fresh installer refuses nonempty schema and wrong DB. Release gated NO_GO.
- Open requirements: 100% old feature parity, full imports and real data migration, verified backups and restore, performance and security acceptance.
