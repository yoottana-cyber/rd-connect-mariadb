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

## Subsequent phases
1. Move navigation/header/dashboard design tokens to Tailwind; keep function and role guards unchanged.
2. Move attendance **presentation only**, verify unsaved edits and status contrast in classroom tables.
3. Move reports, student/guardian portal, and Admin menus in separate changes with tests.
4. Remove redundant old CSS only after migration coverage is measured and the original UI behavior is preserved.

Avoid migrating login, QR scan, Push notifications and data-changing forms during an unrelated visual redesign. Do not remove the original CSS all at once.
