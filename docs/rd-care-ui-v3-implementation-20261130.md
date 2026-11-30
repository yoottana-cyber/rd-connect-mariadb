# RD Care — Modern School Dashboard V3

Implementation: 30 November 2026 | Branch: feature/exact-original-ui-rar-20261104

## Reference and design
The user's first reference screenshot is the primary layout: white sidebar, bright blue selected menu, white topbar, blue-gray canvas, compact real-data KPIs, analytics cards and a right widget column.

## GitHub implementation
- src/rd-care-app-shell-v3.css — scoped blue/white shell and collapsed desktop/sidebar/tablet layouts.
- src/rd-care-dashboard-v3.css — genuine attendance trends, student/class/daily/period KPI cards, follow-up queue and school calendar; no invented news, finance, HR or AI data.
- src/rd-care-components-v3.css — shared cards/forms/tables, keyboard search dialog and compact blue/white staff sign-in.
- src/rd-care-mobile-v3.css — iPhone/Android/iPad viewport fixes, one original Safari-safe bottom navigation and searchable mobile menu.
- src/rd-care-ui-v3.js — staff Ctrl+K, live page name and official local Lucide icon rendering.
- src/rd-care-app-shell-v3.cjs — idempotent adapter applied only to the served staff app, retaining original app.js, existing role guards and click handlers.
- src/legacy-preview.cjs — serves allowlisted V3 assets and excludes old V1/V2 visual skins and Ctrl+K handlers in V3 mode.
- tests/rd-care-app-shell-v3.test.cjs, rd-care-dashboard-v3.test.cjs, rd-care-mobile-v3.test.cjs and rd-care-v3-runtime.test.cjs — four smoke/regression groups.

## Enable V3 safely
V3 is opt-in by design; merely pulling the commit does not switch the live visual layout. Set RD_CARE_UI_VERSION=v3 in the **actual Node.js process environment** of the live school website, then restart Node.js. A standalone .env file is not necessarily loaded by this app. Do not change existing production mode or authentication flags unnecessarily.

Confirm the HTML includes data-rd-ui="v3" and links to app-shell-v3.css, dashboard-v3.css, components-v3.css, mobile-v3.css and ui-v3.js with the version suffix rd_design=20261130_v3_01. Their HTTP status should be 200. A PWA can require a reload to fetch the latest assets.

## Required local tests before production acceptance
Run from the checked-out branch:
    node --test tests/rd-care-app-shell-v3.test.cjs tests/rd-care-dashboard-v3.test.cjs tests/rd-care-mobile-v3.test.cjs tests/rd-care-v3-runtime.test.cjs
    npm.cmd run test:mobile
    npm.cmd test
    node --check src/legacy-preview.cjs
    node --check src/rd-care-app-shell-v3.cjs

Back up the current runtime and database, and deploy a complete matching set of src files; do not mix a newer bridge with missing CSS/JS assets.

Manual test screen widths: 320, 360, 375, 390, 430, 768, 820, 1024, 1280, 1440, 1920px, on iPhone Safari/PWA, Android Chrome, iPad Safari/PWA and desktop browsers. Confirm documentElement.scrollWidth <= innerWidth+1 for dashboard, daily check-in, period check-in, reports and modals. Verify the bottom menu does not cover content and the topbar/hero never leave the viewport.

Validate teacher, Student Affairs and Admin role menus; calendar/date filters; attendance draft guard; QR late; Push permissions; school colors and dark theme; keyboard Ctrl+K/Escape; correct KPI values from API. Existing student/guardian portal actions remain unchanged by the V3 staff bridge.

## Rollback
Set RD_CARE_UI_VERSION=v2 (or unset) and restart Node.js to restore the prior V1+V2 presentation. Staff ?rd_safe=1 is a visual troubleshooting fallback and does not bypass permissions. No DB migration or Push changes are part of this release.

Current status: GitHub changes and deterministic source/patch checks completed; real device verification and all npm tests have not yet been confirmed. GitHub Actions has been failing at workflow startup on this branch; do not label a red run as passing.
