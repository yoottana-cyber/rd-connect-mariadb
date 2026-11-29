# RD Care — Modern School Management Dashboard (2026-11-30)

## Runtime changes
- `src/rd-care-modern-school.css`: new presentation layer, login/role selection, staff sidebar, topbar, dashboard cards/charts, tables, modal/toast, mobile/student/guardian.
- `src/rd-care-modern-icons-data.js`: 33 original Lucide SVG path definitions, local-only.
- `src/rd-care-modern-school-ui.js`: bounded, DOM-only icon enhancement; role-safe Ctrl+K menu search; real-time mobile menu filtering and RD Care brand.
- `src/rd-care-modern-lucide-LICENSE.txt`: ISC license and attributions.
- `src/legacy-preview.cjs`: serve the three exact local files, load stylesheet last in LIVE, load icon data before the UI enhancement script.
- `tests/rd-care-modern-school-ui.test.cjs`: offline contracts.

## Scope and safety
This release is visual only. It must not alter MariaDB schema, teacher/adviser grants, attendance/behavior APIs, Push subscriptions or records. It uses the existing real analytics responses instead of mocked charts. Non-role-visible menu items are never added.

Staff topbar displays authenticated display_name and a circular initials avatar. At present `/api/me` has no profile-image URL; implementing staff photo uploads needs a separate secure server/storage feature. The redesign does not invent profile pictures.

## Deploy
1. Pull `feature/exact-original-ui-rar-20261104`.
2. Run `npm.cmd test` on the pulled repository (was 1441 before adding three UI checks).
3. Back up server runtime and MariaDB; upload the matching changed `src/` files together, including `legacy-preview.cjs`, and restart Node.js.
4. On desktop, check logins, teacher/adviser/admin role-scoped navigation, Ctrl+K search, attendance entry, reports/print, modal editing, dashboard charts and toast feedback.
5. On phone/tablet, check role choice, student/guardian PWA login, bottom navigation and mobile sheet, live menu search, Push consent/enrollment, and horizontal table scrolling.
6. If visual/UI enhancement misbehaves, open the **staff** URL with `?rd_safe=1` for an emergency old-presentation fallback; original API and DB remain intact. This flag is not a rollback of server changes and does not bypass user permissions.

## Notes
- No CDN or third-party font/icon script is required for the icons.
- Existing Sarabun font assets are reused.
- Animations respect `prefers-reduced-motion`.
- Full-device screenshot/manual smoke verification is still required after deployment; JS syntax and static contracts do not validate every visual breakpoint.
