# RD Care — Modern School Management Dashboard V2 (2026-11-30)

Branch: `feature/exact-original-ui-rar-20261104`

## Why V2 exists
The first modern release was primarily a visual overlay on a legacy two-column application. This version changes the served **dashboard HTML structure** and the **staff application shell**, in addition to typography, contrast and controls. It deliberately does not alter attendance, behavior scoring, Push, permissions, MariaDB, student registration or API contracts.

## What changed

- `src/rd-care-dashboard-ui.cjs`: the greeting and school summary are direct full-width dashboard grid children; analysis / shortcuts and the real follow-up / date panel become distinct dashboard work areas. Keeps API counts, adviser work, labels, date input, handlers, warnings and actionable shortcuts.
- `src/rd-care-modern-school-v2.css`: full-height deep navy sidebar, sticky topbar, larger KPI cards, responsive dashboard and readable spacing, mobile layouts, Sarabun, existing school theme choices, dark mode, print and reduced motion. Includes matching styling for login, student and guardian portals.
- `src/rd-care-modern-school-v2.js`: desktop page title and keyboard-friendly search dialog. Search results come **only from the already-authorized staff sidebar buttons**; selecting an item delegates to its existing click handler. No new APIs, permission grants, records or storage changes.
- `src/legacy-preview.cjs`: serves exact new local V2 assets in LIVE. Loads V2 CSS after V1 CSS and V2 interaction after V1; emergency staff `?rd_safe=1` skips both visual layers.
- `tests/rd-care-modern-school-v2.test.cjs`: new checks for actual dashboard structure, real layout contracts, script syntax, LIVE assets, loading order and emergency fallback.

## Deployment — no database migration

1. In GitHub Desktop, select `feature/exact-original-ui-rar-20261104` and Pull origin. Verify the V2 files are present.
2. Run `npm.cmd test` on the correct local checkout. The new V2 file has 3 tests in addition to the previous suite; do not rely on a predicted total alone.
3. Save a copy of the deployed runtime and database backup. Upload the complete matching V1 + V2 UI files **together**, preserving their names and paths. Do not upload only the two V2 assets if the earlier V1 release is not yet on the server:
   - `src/legacy-preview.cjs`
   - `src/rd-care-dashboard-ui.cjs`
   - `src/rd-care-modern-school.css`
   - `src/rd-care-modern-icons-data.js`
   - `src/rd-care-modern-school-ui.js`
   - `src/rd-care-modern-school-v2.css`
   - `src/rd-care-modern-school-v2.js`
   - `src/rd-care-modern-lucide-LICENSE.txt` (redistribution attribution)
4. Restart the running Node.js process, then force reload the site if an older PWA or browser session still holds assets. Open the page source or Network panel to confirm `modern-school-v2.css?rd_design=20261130_v2_login2` and `modern-school-v2.js?rd_design=20261130_v2` both return HTTP 200.
5. Check a real staff login on desktop: the sidebar must be deep navy, the topbar must show the selected page, the dashboard hero and KPI row must span the board, Ctrl+K opens a searchable menu dialog, original menu links still work. Check teacher/adviser and admin accounts separately to ensure unauthorized menus are never exposed.
6. Check a real phone and iPad: menu sheet, 2-column KPI cards (where width permits), card wrapping, portal login, student and guardian portal, Push permission flow, and modal / attendance form controls.

## Acceptance and rollback

Automated syntax and deterministic dashboard-render simulation were performed through repository source inspection. These checks **do not** prove real device rendering, workflow passing, or production Push behavior.

The GitHub Actions runs on this branch have been failing in roughly 3–4 seconds with no test steps or readable job logs returned through the connected GitHub API. Because the test job is not verified, the downstream full-runtime ZIP job is skipped. Investigate the workflow run UI and hosted-runner availability/billing or permissions; do not label a red workflow as a passing suite.

For urgent presentation problems, use staff URL `?rd_safe=1` to skip the modern visual overlays. For a full rollback, restore the prior runtime files and restart Node.js. Neither fallback changes user access rights or rolls back database changes.

**Release completion criteria:** offline tests passing locally, V2 HTTP assets confirmed, and desktop + Android/iPhone/iPad manual checks accepted. GitHub source commits alone do not automatically deploy to the school server.

## Staff sign-in V2 repair (same branch)

A real desktop screenshot exposed a long narrow staff login card and unreadable dark text on the previous green branding panel. The original theme CSS and Modern V1 were overriding each other's colors. The V2 stylesheet now scopes a high-contrast dark navy/teal brand panel and clean white form pane to the actual staff `#loginForm`. Desktop uses two columns, tablets and phones use a compact single column, and existing dark-mode styling is supported. The login form, remember-device checkbox, student/guardian links, install action, theme switch and authentication API remain unchanged.

Only `src/rd-care-modern-school-v2.css` and `src/legacy-preview.cjs` are required to apply this repair when the full V2 release is **already** deployed. When installing V2 for the first time, use the complete V1+V2 asset list above. Confirm the served HTML now references `modern-school-v2.css?rd_design=20261130_v2_login2`. New offline tests: `tests/rd-care-modern-login-v2.test.cjs`. Browser/PWA device verification is still needed.
