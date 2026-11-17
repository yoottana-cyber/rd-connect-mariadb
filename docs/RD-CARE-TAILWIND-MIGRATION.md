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

## Phase 3 — staff shell and attendance visual refresh

- Added a visually distinct emerald Sidebar, a clearer top Header, stronger Sarabun hierarchy, more readable student cards, and at least 44px-tall attendance status controls. The existing Tailwind v4 `tw:` utilities remain enabled alongside a scoped design-token layer.
- The new styles use `.rd-shell.rd-tw-polished` and are contained in the same, locally served `src/rd-care-tailwind-live.css`. The source is mirrored in `src/rd-care-tailwind-input.css` so subsequent builds retain the design. The page does **not** load any third-party Tailwind script.
- The school-wide color setting still controls green, ocean, burgundy and dark mode. No `data-status` colors or attendance button handlers were replaced.
- `src/rd-care-tailwind-shell.cjs` adds the opt-in class to the LIVE staff shell without editing archived RAR source, navigation labels, PWA or Admin role checks. Student/guardian pages keep their original UI pending a separate role-specific migration.
- `tests/rd-care-tailwind-design-v2.test.cjs` checks source/output CSS parity, selected navigation contrast, functional HTML hooks and LIVE-only application.

### Phase 3 deployment
1. Pull the existing branch in GitHub Desktop.
2. Upload **exactly these runtime files** to `/rd-care/src/`: `legacy-preview.cjs`, `rd-care-tailwind-shell.cjs`, and `rd-care-tailwind-live.css`. Phase 1 and 2 prerequisites must already be present.
3. Restart Node.js, hard-refresh, and test active Sidebar item, header, Dashboard, teacher daily/period attendance, 320px width, selected late/absent/truancy badges, and the Admin health check panel.
4. Roll back this visual refresh by restoring the prior `legacy-preview.cjs` and `rd-care-tailwind-live.css` and restarting Node.js. No database rollback or migration is needed.

## Phase 4 — reference-inspired design for all RD Care menus

The five user-provided screenshots (dashboard, accounts/classrooms, student table,
behavior recording and student score listing) are used as the **visual layout
reference**. Their burgundy/red palette, example records, application text and
features are **not copied**. RD Care retains its original emerald default theme,
Sarabun font and the Admin-selectable ocean/burgundy themes.

Included visual refinements:
- More compact, category-grouped left staff navigation with emphasized selected
  state and existing collapsed/mobile behavior
- Clean top header, consistent page headings, emerald gradient heroes and
  status/metric cards
- White report panels with colored top borders, readable green-tinted data
  tables, preserved scrolling and all original rows/columns
- Clearer settings, filters, forms and student attendance cards/buttons
- Matching visual hierarchy for student/guardian portal cards and login
- Responsive width 320px+, high-contrast selected navigation, dark-mode and
  print adjustments

This is an **additive, scoped CSS redesign** on top of the existing precompiled
Tailwind v4 pilot, not a claim that every legacy selector has already been
rewritten into Tailwind utilities. The application still has the same
permissions, status colors, keyboard controls, API calls and database schema.

Runtime changes:
- `src/rd-care-reference-layout-v3.css` — one local CSS file with reference
  layout tokens and selectors scoped to the existing `.rd-shell.rd-tw-polished`,
  `.rd-portal-mobile` and `.login-wrap` containers
- `src/legacy-preview.cjs` — a LIVE-only local `reference-layout.css` URL
  loaded **after** `school-theme.css` and the staff Tailwind stylesheet.
  LAB does not load it, and `?rd_safe=1` excludes the staff overlay.
- `tests/rd-care-reference-layout-v3.test.cjs` — verifies loading order,
  staff/student/guardian coverage, contrast, status preservation and rollback

### Deployment (phase 4)
1. Pull `feature/exact-original-ui-rar-20261104` in GitHub Desktop.
2. Ensure previous phases have already been deployed. Upload only
   `src/legacy-preview.cjs` (overwrite) and
   `src/rd-care-reference-layout-v3.css` (new) to `/rd-care/src/`.
3. Restart Node.js, hard-refresh the browser, and verify Dashboard, daily and
   period attendance, Admin settings, reports, staff tables, the student and
   guardian portal, and the three school themes on phone and desktop.
4. If a staff page has unexpected styling, use `?rd_safe=1` temporarily to
   compare with the safe presentation while preserving all real data.
5. Roll back the optional visual layer by restoring the previous
   `src/legacy-preview.cjs`, then restart Node.js. There are no DB changes.

The reference screenshots contain a behavior-scoring application with a
different data model. We intentionally preserve RD Care's workflows rather than
forcing screenshot-only menus, report data or score calculations into it.

## Phase 5 — unified RD Care design system V4 (2026-11-17)

This phase refines **the already deployed reference layout stylesheet**, instead
of layering a sixth or seventh appearance file on top of the school UI.

### Design decisions
- `src/rd-care-reference-layout-v3.css` remains the single optional reference
  overlay file so the server's existing asset URL and WinSCP workflow stay
  stable; its content is now the V4 tokenized design system.
- Consistent Sarabun typography, 4/8/12/16/20/24px spacing increments,
  9/12/16/20px border radii, shared panel shadows and keyboard-focus rings.
- Compact staff sidebar and sticky desktop masthead, unified dashboard metric
  cards, quick actions, report panels, attendance rows, filters and forms.
- High-volume school tables have 14px default data text, clear headings, hover
  and keyboard focus, horizontally scrollable wrapper, and sticky header
  inside existing scroll containers. **No columns are hidden.**
- Consistent empty/loading/toast styling, mobile 44px touch targets, and
  matching portal cards without modifying student/guardian navigation.
- Keeps the emerald default and Admin-selectable ocean/burgundy and dark
  palettes. Green, ocean and burgundy hero gradients were made darker at their
  lightest stops for 4.5:1 contrast with white body text.
- No new JavaScript event handlers, authentication logic, API calls, status
  semantics, schema migrations, Tailwind CDN or global Preflight.

### Updating the LIVE website

1. Pull `feature/exact-original-ui-rar-20261104` in GitHub Desktop.
2. **Only two runtime files need uploading**, assuming previous Tailwind and
   reference phase files are already in the live folder:
   - `src/rd-care-reference-layout-v3.css` (overwrite)
   - `src/legacy-preview.cjs` (overwrite; refreshes CSS cache key to
     `reference-layout.css?rd_visual=20261117_reference_v4`)
3. Restart Node.js and hard-refresh on desktop and phone.
4. Inspect Admin Dashboard, attendance (saved/unsaved), school settings,
   staff/student/guardian tables, behavior and reports, three theme palettes,
   dark mode, QR late scan, print/export and narrow-screen 320px overflow.
5. If a page's appearance causes trouble, restore those two files from the
   prior verified commit and restart Node.js. An optional staff-only
   `?rd_safe=1` route can also be used to compare the safe presentation.
   No data rollback is required.

### Maintenance rule

Do not keep appending independent competing theme CSS files. Extend the
existing V4 token definitions and scoped components, test the final CSS
asset order, then progressively migrate the old modules to the same tokens.

This is a **visual layer and token consolidation**, not a claim that all old
CSS has already been deleted or rewritten with Tailwind. The relevant runtime
code remains unchanged. Automated tests do not replace browser screenshot
review on real devices.

## Subsequent phases
1. Review each role and screen on the deployed site against the reference images, then refine the remaining menu-specific gaps without changing workflow semantics.
2. Consolidate legacy CSS into prefixed Tailwind modules only after screenshot comparisons and real performance measurements.

Avoid migrating login, QR scan, Push notifications and data-changing forms during an unrelated visual redesign. Do not remove the original CSS all at once.
