# RD Care — Tailwind CSS migration

## Scope of phase 1 (2026-11-17)
- Staff Dashboard: existing markup, accessibility labels, data bindings, API requests, navigation and Admin readiness remain intact. Tailwind v4 prefixed utilities are applied to the Dashboard hero, heading, cards and shortcuts.
- No Tailwind reset (Preflight) is shipped. All original attendance, timetable, student/guardian, photo, scoring and administration pages continue using their proven styles.
- Three school themes and Sarabun are retained. The active theme stays controlled by the existing Admin setting and `school-theme.css`.
- No database, authentication, PWA identity, API contract or third-party CDN changes.

## Runtime
The LIVE staff HTML includes `tailwind-ui.css?rd_tw=20261117_dashboard_v1` **after** the existing school-theme stylesheet. The server serves the precompiled, local file `src/rd-care-tailwind-live.css`. Student and guardian entry pages and LAB remain unchanged.

Tailwind CSS files:
- `src/rd-care-tailwind-input.css`: Tailwind v4 build input (prefixed with `tw:`; intentionally imports no Preflight).
- `src/rd-care-tailwind-live.css`: compiled static CSS deployed with the Node application; no Tailwind runtime or CLI on the server.
- `src/rd-care-dashboard-ui.cjs`: Dashboard utility classes on the existing HTML elements.
- `src/legacy-preview.cjs`: LIVE staff stylesheet link and same-origin asset serving.
- `tests/rd-care-tailwind-migration.test.cjs`: API, template, Preflight, and page-isolation contract checks.

### Build on a development machine

```bash
npm run css:build:tailwind
npm test
```

This build uses pinned `tailwindcss@4.1.10` and `@tailwindcss/cli@4.1.10` through `npx`; it does not add packages to production dependencies. Commit both the input and generated CSS when editing Tailwind classes. Avoid unpinned Play CDN or browser-side generation.

### Deploy only phase 1 changed runtime files

1. Pull branch `feature/exact-original-ui-rar-20261104` through GitHub Desktop.
2. Upload `src/legacy-preview.cjs`, `src/rd-care-dashboard-ui.cjs`, and `src/rd-care-tailwind-live.css` to matching paths on the web server.
3. Restart Node.js. Open Dashboard with a fresh browser reload.
4. Check the Admin health panel, Dashboard count cards, quick links, attendance navigation, mobile portrait, green / ocean / burgundy themes, and dark mode.
5. If the Dashboard looks incorrect, use the previously verified code and redeploy those same three files; do not delete database or legacy stylesheets.

**Release note:** Successful automated tests do not replace checking the rendered website on actual devices. Measure UI and network performance after deployment.

## Phase 2 (2026-11-17) — staff daily and period attendance

- The staff daily / period attendance renderer now receives prefixed Tailwind utilities for its page container, room/subject selector cards, per-student rows, group header, note card and save action. The visible status choices and their colors continue to use the existing tested `pill` / `data-status` rules.
- `src/rd-care-tailwind-attendance.cjs` applies a guarded, idempotent **LIVE-only** source adapter after all existing attendance and duplicate-roll safeguards. It fails without modifying the page if a future RAR variant changes its expected anchors.
- **No CSS change or build is required for this phase:** every utility used on attendance is already included in the existing local `src/rd-care-tailwind-live.css` generated for phase 1.
- `src/legacy-preview.cjs` installs this adapter. The tests in `tests/rd-care-tailwind-attendance.test.cjs` render a daily and period register using sample rows, assert saved statuses and buttons, verify syntax, and protect the attendance POST/draft guard.

### Phase 2 production update
1. Pull the same GitHub branch in GitHub Desktop.
2. Upload **only** `src/legacy-preview.cjs` and `src/rd-care-tailwind-attendance.cjs` to the matching server paths, **provided phase 1 has already installed** `src/rd-care-tailwind-live.css` and its associated Dashboard code. If not, also apply the complete phase 1 file set in the previous section.
3. Restart Node.js; test an advisor's daily roster and a teacher's period register on desktop and phone, including loaded late/truancy statuses, notes, 320px layout and unsaved-edit warning.
4. To roll back phase 2 without changing attendance records, restore the previous `src/legacy-preview.cjs` and restart Node.js. No DB operations are required.

## Subsequent phases
1. Move common navigation and shell design tokens to Tailwind; retain role guards.
2. Move reports, student/guardian portal, and Admin menus separately with tests.
3. Remove redundant old CSS only after measuring migration coverage and preserving the original behavior.

Avoid migrating login, QR scan, Push notifications and data-changing forms during an unrelated visual redesign. Do not remove the original CSS all at once.
