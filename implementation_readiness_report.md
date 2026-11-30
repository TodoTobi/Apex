# Stage 9: Implementation Readiness Test (`implementation_readiness_report.md`)

**Target**: `docs/designs/apex-stabilization-and-routine-overlay.md` (DetailedRange: lines `278..452`)
**Verdict**: **FAIL (Not Implementation-Ready)**

---

## Part A: `egm-implementation-readiness` Findings

1. **[Blocker] Pure-Node test requirement contradicts `DOMParser` & `localStorage` usage without adapters or dependencies** (`Lines 327, 339, 429, 443`)
   - `package.json` has zero DOM test libraries (`jsdom`/`linkedom`), yet Item 24 (`tests/domain.test.mjs`) and the Verification Plan require testing `sanitizer.js` (`DOMParser`) and `storage.js` (`localStorage`) in Node without a browser.
   - **Fix**: Implement `sanitizer.js` with a pure-JS HTML tokenizer/allowlist filter (or test `DOMParser` in WebView/browser only) and add `storage = globalThis.localStorage` injection to `loadState`/`saveState`.

2. **[Blocker] `Routine.schedule.days` numeric encoding is undefined** (`Lines 351, 357, 381, 393`)
   - Nowhere does the plan specify `0..6` (`Date.getDay()`) vs `1..7` (ISO-8601) for `L–D`.
   - **Fix**: Mandate `0..6` (`Date.getDay()`, mapping UI chips `[L, M, X, J, V, S, D]` to `[1, 2, 3, 4, 5, 6, 0]`).

3. **[Blocker] `src-tauri/src/lib.rs` (Item 4) leaves mandatory state, `.setup()`, Win32 APIs, and IPC contracts unspecified** (`Lines 302–310`)
   - Missing `main_is_toolwindow` in `OverlayState` and `single_instance` behavior when `overlay_visible` or compact mode; missing `.setup()` cleanup (removing unconditional `w.center()`, `w.set_skip_taskbar(true)`, `w.show()`, `configure_widget_window`); missing `#[link(name = "dwmapi")]` `DwmSetWindowAttribute` (`DWMWA_SYSTEMBACKDROP_TYPE = 38`, backdrop enum), `present_topmost_overlay` / `restore_fg` Win32 calls, `set_widget_toolwindow(false)` inverse mask, `WebviewUrl::App("overlay.html".into())`, `.manage(Mutex<OverlayState>)`, `.invoke_handler`, and exact command/event schemas.
   - **Fix**: Fully specify `OverlayState`, `.setup()`, Win32 `dwmapi`/`user32` calls, `Builder` wiring, and IPC types/events.

4. **[Blocker] Inline `on*` attributes in `src/index.html` and dynamic JS HTML templates will break under `script-src 'self'`** (`Lines 287, 381, 387, 405`)
   - Item 20 only cites `~40 onclick` attributes, missing static `onscroll`/`oninput`/`onblur`/`onkeydown` (`src/index.html:694, 698, 700, 800, 826`) and dynamic `onclick`/`oninput`/`onkeydown` templates (`renderWidgetChecklist`, `renderSidebar`, `createNewDocument`, `insertChecklistItem`, `handleEditorKeydown`, `renderCommentsUI`).
   - **Fix**: Mandate removing ALL `on*` attributes from static HTML and JS template strings, replacing them with `data-*` + `addEventListener` delegation across `#sidebarList`, `#widgetTasksContainer`, `#commentChipsBar`, `#docEditorBody`, `#docTitle`, `#fullDocumentView`, and modal backdrops.

5. **[Blocker] Overlay SVG geometry, keyframes, and choreography depend on an external file outside the repo and lack exact specifications** (`Lines 318–322, 408–412, 420–424`)
   - Items 6, 21, and 23 rely on `C:\Users\usuario\Downloads\HuelliCam · Buscando veterinario.html` and on `src/app-icon.svg` "descompuesto en trazos" (though `src/app-icon.svg` is a single `<circle>` + single `<path>`).
   - **Fix**: Inline exact SVG paths/stroke segmentation, `@keyframes apex-wait-*` definitions, ECG curve math, UI copy, and active re-trigger reset behavior.

6. **[Major] Browser preview overlay implementation mechanism is undecided (`src/js/modals.js`)** (`Line 393`)
   - **Fix**: Mandate mounting `<iframe src="overlay.html">` via `tauri-bridge.js` browser fallback (no duplicate DOM/CSS in `modals.js`).

7. **[Major] DPI scale mismatch in `window-modes.js` Island positioning and unspecified `isValidWidgetPos` / Island `alwaysOnTop` rules** (`Line 375`)
   - **Fix**: Divide physical `monitor.position` by `monitor.scaleFactor` (or compute in `PhysicalPosition`), define minimum overlap threshold for `isValidWidgetPos`, and force `alwaysOnTop = true` in `'island'` mode.

8. **[Major] Unused `activeProjectId`, unspecified `createNewDocument()` project assignment, and missing `projects.js` / `state.js` contracts** (`Lines 327, 345, 369`)
   - **Fix**: Define `activeProjectId` contract (or remove if unused), `createNewDocument()` default assignment, validation/return contracts for `projects.js` & `routines.js`, and `state.js` pub/sub + persistence ownership.

9. **[Major] Scheduler edge cases and `2 s` IPC watchdog semantics are ambiguous (`src/js/scheduler.js`)** (`Line 357`)
   - **Fix**: Define pure return `{ dueRoutines, updatedRoutines }`, clarify wake-up minute boundary on `> 120_000 ms`, scope the `2 s` timeout strictly to `invokeShowOverlay()` hanging/rejecting (not `routine:dismissed`), and specify `updateRoutine` pre-marking.

10. **[Major] Unspecified `editor.js` paste handling, `sidebar.js` context submenu, and `modals.js` UI/DOM contracts** (`Lines 381, 387, 393`)
    - **Fix**: Specify paste insertion flow, `Mover a proyecto` markup/interaction, routine modal defaults & inline errors, and `#settingsModal` sound/range element IDs & attributes.

11. **[Major] Verification Plan has broken Windows PowerShell syntax, a non-testing CSP check, and missing test specifications** (`Lines 438–449`)
    - **Fix**: Use PowerShell `Get-ChildItem src/js/*.js | ForEach-Object { node --check $_.FullName }`, verify CSP under `npm run tauri dev`, add Rust `#[cfg(test)]` tests, and enumerate required `tests/domain.test.mjs` test cases.

12. **[Nit] Missing incremental Phasing & Checkpoints inside `Detailed Implementation Plan`** (`Lines 278–437`)
    - **Fix**: Group into Phase 0 (Rust Host), Phase 1 (Stabilization), Phase 2 (Routines + Overlay + Tests/Docs) with verify gates.

13. **[Nit] Minor schema/style omissions (`overlay.json`, `apex.css`, `sanitizer.js`, `storage.js`)** (`Lines 299, 315, 327, 339`)
    - **Fix**: Add `"$schema"` + `"identifier"` in `overlay.json`, exact `.apex-scrollbar` CSS rules, explicit SVG attribute allowlist, and `escapeHtml` placement cleanup.

---

## Part B: `egm-codebase-details` Findings

1. **[Blocker] `sync_overlay_prewarm(false)` closing `"overlay"` is blocked by `CloseRequested` handler** (`Lines 307, 309`)
   - In Tauri v2, `WebviewWindow::close()` triggers `CloseRequested`, which `api.prevent_close()` cancels because `is_exiting` is only `true` on `"main"` close.
   - **Fix**: Use `w.destroy()` (bypasses `CloseRequested`) or add an `allow_overlay_destroy: bool` flag in `OverlayState`.

2. **[Major] `src/index.html` retains non-`onclick` inline event attributes that break under `script-src 'self'`** (`Lines 287, 387, 399, 405`)
   - `onscroll` (`L694`), `oninput`/`onblur`/`onkeydown` (`L698`, `L700`) must be explicitly removed in Item 20 and bound via `addEventListener` in Item 17.

3. **[Major] `OverlayState` omits window-mode state required by `tauri_plugin_single_instance`** (`Lines 306, 308, 309`)
   - **Fix**: Add `main_is_toolwindow: bool` (default `true`) to `OverlayState`, updated by `set_widget_toolwindow`, and check `state.overlay_visible || state.main_is_toolwindow` in `single_instance`.

4. **[Major] Rust/Win32 FFI and Tauri v2 wiring details fail the Zero-Decision Rule** (`Lines 304–310`)
   - Missing `Mutex<OverlayState>`, field types for `RoutineOverlayPayload`, `#[link(name = "dwmapi")]` `DwmSetWindowAttribute` (`DWMWA_SYSTEMBACKDROP_TYPE = 38`), `Builder` `.manage`/`.on_window_event`/`.invoke_handler`, and `SetForegroundWindow` (without `SW_RESTORE`/`HWND_NOTOPMOST`) for `prev_fg_hwnd`.

5. **[Major] `overlay.css` and `overlay.js` rely on an external `Downloads/` HTML file not in the repository** (`Lines 321, 411, 423`)
   - **Fix**: Inline exact `@keyframes apex-wait-*`, durations, SVG geometry, and curve logic.

6. **[Major] `src/js/tauri-bridge.js` omits window control and monitor/taskbar exports needed by `main.js` and `window-modes.js`** (`Lines 333–334, 375, 399`)
   - **Fix**: Add `windowControl(action)`, `getCurrentMonitor()`, `getOuterPosition()`, and `setSkipTaskbar()` to Item 8 (`tauri-bridge.js`).

7. **[Major] Pure-Node testing in `tests/domain.test.mjs` lacks `docParser` and `localStorage` adapter specs** (`Lines 327, 339, 429, 443`)
   - **Fix**: Define `docParser` contract / pure-JS tokenizer and `storage` injection parameter on `loadState`/`saveState`.

8. **[Nit] `src-tauri/capabilities/overlay.json` omits required Tauri v2 `"identifier"` and `"$schema"` fields** (`Line 299`).

9. **[Nit] `monitor.position` physical-vs-logical scaling ambiguity in Isla mode** (`Line 375`).

10. **[Nit] Minor omissions in `overlay.html` (Google Fonts `<link>`), `sanitizer.js` (`DOMParser` lowercases `viewBox` -> compare `.toLowerCase()`), `editor.js` (`renderCommentsUI` L1899 unescaped `c.note`), and HTTP CSP verification claim (`L447`)**.

---

## Part C: `egm-style` Findings (Lines 278..452)

1. **[Major] Line 310**: Remove promotional qualifiers (`"libre de"`, `"seguro"`, `"correcto"`, `"limpio"`), note UIPI constraints accurately.
2. **[Major] Line 322**: Replace `"asegura legibilidad"` / `"coreografía monocroma"` with `"mantiene contraste #0A0A0A sobre rgba(255, 255, 255, 0.88) aun sin blur DWM (Windows 10) y reproduce la secuencia de animación monocroma"`.
3. **[Major] Line 340**: Replace `"Elimina vectores XSS"` / `"sin romper"` with `"Filtra etiquetas y atributos fuera de la lista blanca al hidratar doc.content y al pegar HTML, preservando la estructura de checklists y comentarios"`.
4. **[Major] Line 346**: Remove `"gestión completa"` / `"sin perder documentos"` and fix parallelism.
5. **[Major] Line 358**: Replace `"Garantiza disparos puntuales"` (conflicts with `>120_000 ms` sleep-skip) with `"Mantiene idempotencia por minuto mediante lastTriggeredKey, descarta ventanas tras suspensión (> 120_000 ms) y contempla cambios DST y throttling de timers"`.
6. **[Major] Line 364**: Clarify that pure JS FSM unit-tests the `!focused` state guard, not Windows UIPI itself.
7. **[Major] Line 418**: Replace `"sonido ambiental tipo After Effects"` and `"sin colgar el cierre"` with direct technical phrasing.
8. **[Major] Line 424**: Replace `"coreografía visual"` / `"protección de foco"` with `"secuencia de animación, la validación de foco previo al hold y el cierre tras 600 ms de pulsación sostenida"`.
9. **[Major] Line 448**: Replace uncalibrated `"memoria adicional 0 MB"` with `"ausencia del proceso WebView2 secundario (overlay) con 0 rutinas habilitadas"`, specify `< 100 ms` boundary (`routine:trigger` to `overlay-active`), and replace `"rescate con clic"` with `"cierre por clic en Cerrar aviso"`.
10. **[Nit] Lines 280, 300, 328, 370, 382, 388, 400, 411–412, 429, 441, 447**: Tighten filler modifiers, Spanglish (`"eventos de trigger"`), cliché (`"única fuente de verdad"`), and vague criteria (`"registro correcto"`, `"arrastre real"`).
