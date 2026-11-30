# RD Care — Face Camera Pilot V1 (V3 admins by default, staff opt-in)

## What is implemented
A new **experimental** "ทดลองกล้องสแกนใบหน้า" staff menu under "การเช็กชื่อและครูที่ปรึกษา", directly below daily attendance in V3 only. Administrators can see this menu by default in V3. Student Affairs personnel and other accounts with the existing student-affairs duty marker can see it only when explicitly enabled. The existing staff login/session gate and the original schoolwide **read-only** student search API are reused. No database schema change, new write route, biometric matching model, or notifications.

1. Staff explicitly acknowledges that the demonstration is authorized, then taps **เปิดกล้อง**. The browser asks for camera permission, and the video stays **on the current device**.
2. Where available, the browser-native FaceDetector API draws a box around detected face positions. It does **not** recognize a student or determine identity. On unsupported browsers, a live camera preview and manual lookup are still available.
3. Staff types a student name or school number. Results are from the existing permission-checked `/api/legacy-preview/student-search?query=...` read-only endpoint. The selected student's existing, separately authorized photo may be displayed.
4. **จำลองการยืนยัน (ไม่บันทึกจริง)** only adds a temporary visual row in the open page. There is **no POST** and no writing to MariaDB, late records, daily attendance, Push, or other school data.
5. Leaving the staff page, hiding the browser tab, or tapping stop closes the camera. No video, image frames, face vectors/templates or snapshots are saved to the server, storage, or a session database.

## Administrator access and rollout control
The administrator pilot now appears automatically when the existing runtime is LIVE and V3; it is placed immediately below "เช็กชื่อรายวัน" in the staff sidebar:

```env
RD_OPERATION_MODE=live
RD_CARE_UI_VERSION=v3
```

No new environment variable is required for administrators. Other staff do not receive the pilot by default. Use the optional flag:

```env
RD_FACE_PILOT_ENABLED=1
```

to also enable the pilot for staff with Student Affairs authority (it never grants an ordinary teacher new privileges), or set `RD_FACE_PILOT_ENABLED=0` to disable it for everyone, including administrators.

Do **not** delete `RD_LEGACY_UI_PREVIEW=1` or `RD_LEGACY_AUTH_PREVIEW=1` if they are required by the existing live frontend. Back up runtime, Pull the GitHub branch and deploy the matching `src/` files, including `src/legacy-preview.cjs`, `src/rd-care-face-pilot-adapter.cjs`, `src/rd-care-face-pilot.js`, `src/rd-care-face-pilot.css`, and `src/rd-care-navigation-categories.cjs`; then restart Node.js.

When the flag is absent, only administrators see the pilot. With `1`, authorized Student Affairs accounts may also use it. With `0` (or an unrecognized value), the menu adapter is not invoked, pilot CSS/JS routes return 404 and the website behaves as before. To roll back without changing the main V3 UI, set `RD_FACE_PILOT_ENABLED=0` and restart Node.js.

## Acceptance tests
```powershell
node --test tests/rd-care-face-pilot.test.cjs tests/rd-care-face-pilot-runtime.test.cjs
npm.cmd test
```

On a modern Chrome/Edge device over HTTPS, open the staff pilot, tap Open Camera, and verify the permission request, local preview, detection box **if the browser supports FaceDetector**, stop button and camera LED. Repeat on iPhone/iPad Safari and Android Chrome to test the camera preview and fallback; **FaceDetector is not universal**, so the face box must not be assumed to work on every browser.

Verify staff role restrictions, no menu in a student/guardian portal or V2, selection results from active students, empty search and missing photos, close camera on navigation/tab hiding, and no POST request or storage write after pressing the simulation button.

## Privacy and deployment limitations
**This is a camera + manual verification demonstration, NOT automated biometric identification or a production arrival register.** Do not use it to determine official attendance, late penalties, guardians' Push messages, or identification disputes. No face templates or student enrollment is implemented.

Before considering facial recognition in production, the school must complete a lawful-basis/privacy assessment for sensitive biometric information and minors (including parental/guardian involvement where legally required), publish notices and retention rules, provide a meaningful non-biometric alternative, document access controls, monitor error/bias and spoofing risk, and approve separate data models and auditable backend workflows. A staff checkbox in this pilot is only an operating acknowledgment—not a replacement for legal consent.

Existing school photos should **not** be treated as automatic permission for facial template enrollment. A separate opt-in enrollment and liveness/authentication design would be required for true automatic face identification.

## Verify the correct screen, rather than the daily-attendance page
The menu "เช็กชื่อรายวัน" is the standard daily attendance register; it is **not** the Face Camera Pilot. After uploading the complete matching runtime, admins should see a *separate* "ทดลองกล้องสแกนใบหน้า" menu item immediately under daily attendance. To load it via a direct link after the normal staff login, open:

`https://ratsada.ac.th/web/rd-care/?login=staff&tab=facePilot`

If the browser navigates back to the Dashboard, verify the actual role returned by `/api/auth/me`, the `RD_CARE_UI_VERSION=v3` setting, and whether `RD_FACE_PILOT_ENABLED` is explicitly set to `0`. The LIVE route `/original-ui/app.js` must contain `RD_CARE_FACE_CAMERA_PILOT_V1`, or the latest adapter has not been deployed. The file `/original-ui/face-pilot.js` should respond successfully when the pilot is enabled.

Administrators already have authorization to access all rooms for daily attendance. The V3 daily attendance title and room dropdown now explain this schoolwide scope; ordinary teachers' classroom restrictions and the saved draft guard have not been changed.

## Camera overlay: staff-confirmed names (Pilot V2)

The pilot now shows a label **inside the camera preview**, but this is deliberately **not automatic face recognition**:

1. Open camera and allow the browser's camera permission. The native browser `FaceDetector` must be available for a face bounding box.
2. Ask one appropriately authorized participant to stand in front of the camera. The status should say one face was detected.
3. Staff search the existing student directory, select the correct student, personally verify their identity, then press **ยืนยันและแสดงชื่อบนกล้อง (ทดลอง)**.
4. For about 4.5 seconds the face box shows **เจ้าหน้าที่ยืนยัน: [name]** and **ตรวจด้วยเจ้าหน้าที่ · ทดลองเท่านั้น**.
5. The overlay is immediately invalidated on no face, multiple faces, a different student selection, camera close or expiry. This is a short demo label only, not continuous tracking, proof of identity, or attendance.
6. On browsers without the experimental `window.FaceDetector` API, the confirmation may display a short **เจ้าหน้าที่เลือก** caption *on the video* explicitly stating face detection is not available. It must not draw a fake face box.

**Important:** Native browser `FaceDetector` is not broadly supported on Chrome/Safari without experimental features or underlying device support. A genuine cross-browser face-detection stage should use a separately installed, locally hosted MediaPipe Face Detector model (WASM/JS). The current version does not bundle this model. A face detector by itself never yields a student's name. Production-grade automatic name recognition would additionally require separately authorized biometric enrollment and identification, validation across lighting/multiple people, spoof checks, secure retention/deletion and a usable non-biometric alternative.

**No changes** to MariaDB, daily attendance, late records, notifications or the student's photo schema. No facial measurements or frames are persisted or transferred to the server. The temporary label comes only from the school student record manually selected by the staff member.

To test the new overlay, deploy `src/rd-care-face-pilot.js`, `src/rd-care-face-pilot.css` and `src/legacy-preview.cjs` together; restart Node.js and reload the page. Asset query key: `rd_face=pilot_02_name_overlay`.


## Safari / iPhone / iPad: self-hosted MediaPipe Face Detector (Pilot V3)

**Screenshot diagnosis:** Safari can open the camera but usually has no native
\`window.FaceDetector\`. The pilot previously displayed "เบราว์เซอร์นี้ไม่มีระบบตรวจจับใบหน้าในตัว"
and could not draw a real face rectangle. This upgrade uses **MediaPipe Tasks Vision 1.2.3**
with Google's BlazeFace Short Range FP16 detector, prepared once on the operator PC and
then served from the RD Care origin. **No CDN is used in the browser**, and no face
recognition/matching or attendance write is added. Face detection is not identity.

### One-time preparation on the operator Windows PC

\`\`\`powershell
# First: GitHub Desktop > Pull origin on the existing branch
npm.cmd test
npm.cmd run face:setup
\`\`\`

The setup downloads exactly six pinned, allowlisted files over HTTPS, checks the
official model SHA-256 and published WASM SHA-256 values, checks WASM and TFLite file
signatures, and stages them safely. The model and runtime are approximately 30 MB total.
This download requires internet **once on the operator PC**, not when RD Care is opened.

If the setup fails, **do not upload an incomplete model folder**. Investigate
network access or the checksum mismatch. Do not disable integrity checks to force it.

A successful setup creates:

\`\`\`text
src/rd-care-face-assets/
  manifest.json
  vision_bundle.mjs
  vision_wasm_internal.js
  vision_wasm_internal.wasm
  vision_wasm_module_internal.js
  vision_wasm_module_internal.wasm
  blaze_face_short_range.tflite
\`\`\`

**Important deployment difference:** these are **binary/generated** model assets and
are intentionally excluded from GitHub. The git Pull alone **does not** deploy them.
Upload the **entire** \`src/rd-care-face-assets/\` folder alongside the updated
\`src/legacy-preview.cjs\`, \`src/rd-care-face-pilot.js\` and
\`src/rd-care-face-pilot-mediapipe.mjs\`, then restart Node.js. Keep
\`RD_CARE_UI_VERSION=v3\`. Do not edit or upload \`.env\`.

The normal full-runtime release bundle includes the generated directory from
\`src/\` **if setup was run before building the bundle**; otherwise it cannot
contain the model. On the real Node.js server, never install from CDN at runtime.

### How the iPhone test should behave

1. Open Face Pilot on the installed PWA or HTTPS browser. Explicitly allow the
   camera. Point it towards a **consenting test participant's face** (not the ceiling).
2. The system tries the existing native FaceDetector where supported. On Safari it
   loads the local MediaPipe/WASM model (CPU delegate); the page shows
   "กำลังเริ่มระบบตรวจจับใบหน้าบนอุปกรณ์…" while loading.
3. Once initialized, the camera can show a **real blue face rectangle** and a
   status message "พบตำแหน่งใบหน้า 1 คน". If several people are detected, it
   warns and the manually selected student label is cleared.
4. If you select a student in the school's authorized read-only directory and
   tap **ยืนยันและแสดงชื่อบนกล้อง (ทดลอง)**, a temporary, explicitly
   staff-confirmed name can appear. **The software does not infer identity
   from the face.** It never writes attendance, late or Push.
5. Closing the page, moving to another screen, backgrounding Safari or
   tapping Stop disposes the camera and the WASM detector.

If the frame does not appear after the model was installed:
- Check the actual site route
  \`/web/rd-care/original-ui/face-pilot-mediapipe.mjs\` and the
  \`/original-ui/face-vision/\` files for HTTP 200 (substitute your actual app mount).
- A missing model file returns HTTP 404 with the code \`face_model_not_installed\`.
- Check the page's LIVE staff Content-Security-Policy for the narrow
  \`'wasm-unsafe-eval'\` permission; neither general \`'unsafe-eval'\` nor an
  external network exception is needed.
- Verify camera permission and try with adequate frontal light. On older iPhones
  first initialization and CPU detection may be slower than on a desktop.
- If the camera shows a manual-only warning, staff can still use the existing
  manual search and confirmation with **no false face detection**.

### Privacy and legal boundaries

Only JS, WASM and the publicly redistributable model are served from the RD Care
origin. Camera frames are processed in the client browser, and no app-side
frames/embeddings/matches are submitted or stored. The existing private student
lookup remains behind its cookie/role authorization. The model is **detection only**;
it cannot identify a student and has no anti-spoof/liveness decision.

MediaPipe is Apache-2.0 licensed; review the vendor's release notices and legal
requirements before distribution. In particular, true facial identity recognition
of minors would require independent consent/lawful-basis review and a non-biometric
alternative. The pilot's operator checkbox is not biometric consent.

Rollback this optional feature by setting \`RD_FACE_PILOT_ENABLED=0\` and restarting
Node.js. No classroom or student data requires rollback.


## Diagnosing “กล้องเปิดอยู่ แต่ระบบตรวจจับใบหน้าไม่พร้อม”

This status means video permission works but the detector did not initialize;
it does **not** establish whether the model is missing, a file is damaged,
or Safari rejected/failed to initialize WebAssembly.

The locally generated model directory is intentionally in \`.gitignore\`,
so **GitHub Desktop Pull alone cannot install model files**.

1. In the project root run \`npm.cmd run face:setup\`. The command must finish
   with \`READY: .../src/rd-care-face-assets\`. If any checksum fails, do not
   bypass verification or upload the incomplete folder.
2. Upload **all contents** of \`src/rd-care-face-assets/\` and the matching
   updated \`src/rd-care-face-pilot.js\`, \`src/rd-care-face-pilot-mediapipe.mjs\`,
   \`src/rd-care-face-readiness.cjs\`, and \`src/legacy-preview.cjs\` together.
   Restart Node.js and reload the Face Pilot.
3. After this diagnostic patch is deployed, open
   \`https://ratsada.ac.th/web/rd-care/original-ui/face-pilot-ready.json\`
   (replace the mount if the live Node.js mount differs).
   A healthy response has \`"ready":true\`, \`"missing":[]\`, \`"invalid":[]\`.
   If it lists missing or invalid files, correct the server deployment before
   investigating browser permissions. No student data appears in this endpoint.
4. If \`ready:true\` but Safari still fails, the new error will explicitly say
   that local assets exist but JavaScript/WASM could not initialize. Check iOS
   version, browser Console, HTTP 200 and MIME for model and WASM, and V3's
   narrow \`wasm-unsafe-eval\` CSP. Do not change global CSP or allow \`unsafe-eval\`.

If the JSON URL is unavailable, check whether the newest Node.js runtime has
actually been deployed and restarted; this endpoint was introduced after the
initial MediaPipe code.

The detector remains face-location-only, not student recognition. It has no
attendance, late, Push or database write endpoints.


## Safari reports: “ไฟล์โมเดลครบ แต่ Safari เริ่มระบบไม่ได้” (Pilot V5)

A healthy \`face-pilot-ready.json\` checks the **server-side model files and their manifest SHA-256**.
It does **not** prove the client can import ES modules, download the WASM over HTTP,
compile it under the browser's effective Content-Security-Policy, or initialize the MediaPipe graph.

New diagnosis/recovery in V5:

1. Try MediaPipe's **standard** WASM loader; if it fails, automatically try the
   **ES Module** WASM loader using the already-installed alternate files. This
   still uses only the RD Care origin, CPU processing on the current device,
   and does not change attendance data or biometric identity matching.
2. If both fail, a **รายละเอียดสำหรับแก้ไขระบบตรวจจับใบหน้า** section appears
   just below the camera status on the Face Pilot page. Tap the section to see:
   loader phase (\`module_import\`, \`wasm_resolve_standard\`, \`detector_init_standard\`,
   \`wasm_resolve_module\`, \`detector_init_module\`), error class, and the
   browser's short error message. URL/query strings are masked in the UI.
3. Send a screenshot of that section (not a photo of a pupil). The error type helps
   distinguish CSP compilation refusal, non-JavaScript MIME/HTML fallback,
   a failed script/model request, or an initialization error.
4. **Do not** enable \`'unsafe-eval'\` across the website. The existing V3
   restricted \`'wasm-unsafe-eval'\` policy remains in place.

To deploy this diagnostic fix after Pull and \`npm.cmd test\`, upload the updated
\`src/rd-care-face-pilot.js\`, \`src/rd-care-face-pilot-mediapipe.mjs\`,
\`src/rd-care-face-pilot.css\`, and \`src/legacy-preview.cjs\`. Restart Node.js
and fully close/reopen the iPhone PWA to clear its previous page. The HTML
references \`pilot_05_safari_loader\` and the dynamic adapter uses \`mp03\`
to avoid old module caches.

If \`face-pilot-ready.json\` was previously \`ready: true\`, **do not download
or re-upload the same model files again** until an actual error says an HTTP
request failed or the server-side model version is wrong.

Potential outcomes:
- \`CSP_BLOCK\`: effective CSP rejected WebAssembly or dynamic script;
  compare the *actual response header* on the Face Pilot document, including
  any proxy or security-plugin policy.
- \`MODULE_OR_MIME\`: module URL returned HTML/JSON or wrong \`Content-Type\`;
  inspect the exact file route under the school app mount.
- \`ASSET_REQUEST\`: the browser cannot fetch a local script/WASM/model URL;
  a server disk readiness probe alone does not verify HTTP delivery.
- \`WASM_INIT\` or \`INITIALIZATION\`: use the staged message/loader attempt
  details to identify runtime or device compatibility.

This is still **Face Detection only**. It does not identify pupils or write
student attendance.


## Pilot V6 — smooth detection boxes and staff-confirmed class/roll

This upgrade implements the approved **Phase 1 + Phase 2 (manual verification)**, not
automatic biometric recognition.

- FaceDetector / locally hosted MediaPipe keep their prior read-only and on-device
  detection behavior. Browser draws translucent blue rectangles for *unidentified*
  people. Temporary rectangle positions are interpolated visually at up to ~30 FPS
  (detector still runs at its prior interval, typically about 360 ms on MediaPipe).
- The canvas uses the device pixel ratio up to 2x for crispness and reuses its pixel
  buffer instead of reallocating on every animation frame. The redraw loop stops
  when camera stops, the staff leaves the page, Safari backgrounding occurs, or
  the detector fails. Reduced-motion settings use direct, unanimated boxes.
- Face count appears beside LIVE state: "พบใบหน้า 1 คน", "พบใบหน้า 2 คน", etc.
  When detections become stale, the overlay is cleared.
- Authorized student search already returns \`full_name\`, \`classroom_label\`,
  \`student_no\` and \`roll_no\` from the school database. After staff checks and
  confirms a **single visible person**, the *temporary* overlay may show
  "เจ้าหน้าที่ยืนยัน: [name]", "ชั้น [classroom] · เลขที่ [roll]", and
  "ตรวจด้วยเจ้าหน้าที่ · ทดลองเท่านั้น". Missing roll numbers are **not
  guessed**.
- Any missing face, multiple faces, changed selection, stale detector frame,
  expired 4.5-second confirmation, or discontinuity in the single visible
  face rectangle clears the staff name immediately. Rectangle continuity is
  **not** facial identity tracking and does not use templates/embeddings.
- The on-screen list is still an **in-memory simulation**, not official
  attendance, late status, Push notification, or evidence of student identity.
  A manually selected student is not proof that the person in the live camera
  is that student. Do not use these labels for an automated attendance decision.

### Deployment

GitHub Desktop > Pull origin; run \`npm.cmd test\`. Deploy these edited files:
\`src/rd-care-face-pilot.js\`, \`src/rd-care-face-pilot.css\`, and
\`src/legacy-preview.cjs\`, then restart Node.js and reload the PWA fully.
The versioned staff CSS/JS query now reads \`pilot_06_smooth_track\`.

The previously installed MediaPipe model files and WASM in
\`src/rd-care-face-assets/\` do not change in this upgrade. **Do not rerun
\`face:setup\` or re-upload the 30 MB model if the previous detector is working.**

### iPad / iPhone acceptance

Test one face moving gently left and right (box follows smoothly), then two
faces (two blue boxes, NO personal name), then re-enter one face (still no name
until staff reconfirms). Select a test student from school records, verify
the name/class/roll against the roster, press the explicit trial confirmation,
and check that the name disappears after 4.5 seconds. Check changing subject
and backgrounds, camera stop/navigation, dark mode, and landscape/portrait.
Test reduced-motion mode and older iPhones for CPU load and battery use.
