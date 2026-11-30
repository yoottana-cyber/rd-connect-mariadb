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
