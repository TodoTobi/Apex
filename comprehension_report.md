# Stage 6: Comprehension Test (`comprehension_report.md`)

**Target**: `docs/designs/apex-stabilization-and-routine-overlay.md` (FeatureRange `1..277` & DetailedRange `278..452`)

---

**What this proposes**
This document proposes a two-phase update to Apex Desktop, a Tauri v2 application for Windows. Phase 1 stabilizes the existing workspace by splitting the 1,962-line `src/index.html` monolith into bundler-free native ES Modules organized in four layers (`Presentation -> Application -> Domain -> Infrastructure`), implementing full CRUD for the `Proyectos` tab, restoring visible drag scrollbars (`.apex-scrollbar`), fixing editor selection, comment click handling, multi-monitor Mini/Isla positioning, Rust window and single-instance bugs, keyboard shortcuts, and duplicate DOM IDs, and enforcing whitelist HTML sanitization (`DOMParser`) with a `script-src 'self'` CSP. Phase 2 adds a `Tareas` sidebar tab for scheduling one-time (`once`) or recurring (`weekly`) routines that, when triggered while Apex is running, present a conditionally pre-warmed fullscreen monochrome translucent overlay (`overlay`) with synthesized Web Audio API sound and a guarded ~600 ms hold-to-dismiss (`Space`/`Enter`) interaction.

**How the existing system works, per this document**
Per this document, Apex Desktop currently runs as a local notes and checklists app in three window modes (`Estudio` 1180×780, `Mini` 390×470, and `Isla` 145×38 inside a 210×80 canvas), backed by a monolithic `src/index.html` file, `localStorage` under `apex_workspace_v4`, and a Rust/Tauri v2 host (`src-tauri/src/lib.rs`) with `"csp": null`. Several behaviors are currently broken or missing: the `Proyectos` tab only displays two static groups (`Objetivos Clave`, `Arquitectura`) with no UI or logic to create, rename, delete, or move documents (`createNewDocument()` hardcodes `proj-1`); `.no-scrollbar` hides scrollbars (`width: 0px`) across all four scrollable containers; editing operations (`insertChecklistItem`, `addTaskFromWidget`, `createNewDocument`) run `document.execCommand('selectAll')`; persisted `.comment-highlight` elements lose click handlers and `onclick="toggleCheck(this)"` attributes are injected via unsanitized `innerHTML`; duplicate `#winBtnMinimize`/`#winBtnMaximize` IDs and unhooked `Ctrl+B`/`Ctrl+N` shortcuts exist; Mini mode ignores `alwaysOnTop` and `widgetPosition` (centering on transition, forcing `isWidgetMode = true`, potentially registering `onMoved` twice, and failing on negative multi-monitor coordinates), while Isla omits monitor origin offsets; and Rust applies `WS_EX_TOOLWINDOW` on startup even in Estudio mode and lets `tauri_plugin_single_instance` recentre or steal focus unconditionally. Currently, the app has no scheduled routine reminders or fullscreen overlay window.

---

### Findings

1. **Severity**: Major
   **Affected Scope**: Undefined actions for `Ctrl+B` and `Ctrl+N` shortcuts — Lines 28, 39, 169, 399, 447 (`The Problem`, `Goals`, `Technical Plan §4`, `main.js`, `Verification Plan`)
   **Discrepancy Description & Rationale**: The document specifies that `Ctrl+B` and `Ctrl+N` currently appear in tooltips without listeners (line 28) and must be bound in `main.js` (`Ctrl+B` outside `#docEditorBody`, `Ctrl+N` when no modals are open, line 169), but never defines *what actions* `Ctrl+B` and `Ctrl+N` trigger (e.g., toggling the sidebar, creating a new document, or creating a new routine). A fresh reader cannot implement or verify the intended shortcut behavior from this document alone.

2. **Severity**: Major
   **Affected Scope**: Ambiguous `weekly` day numbering and past-`once` startup cleanup in Routine Scheduling — Lines 154–155, 175–176, 351, 357 (`Technical Plan §3`, `Technical Plan §5`, `routines.js`, `scheduler.js`)
   **Discrepancy Description & Rationale**:
   - Line 154 defines `schedule: { kind: "weekly", days: number[] }` without stating the numbering convention (`0–6` Sunday–Saturday matching JS `Date.getDay()`, `1–7` Monday–Sunday matching the UI's `L–D`, or `0–6` Monday–Sunday).
   - Line 155 requires "fecha no pasada al crear `once`" without clarifying whether creating a `once` routine for *today* with an already-elapsed `HH:MM` is valid or rejected.
   - Line 175 only auto-disables expired `once` routines when `nowWall - lastTickWall > 120_000` (sleep/standby). It does not explain what happens to `once` routines that expired while Apex was closed: on startup `lastTickWall` starts near `nowWall`, so unless startup cleanup is specified, expired `once` routines would stay `enabled: true` indefinitely and keep the `overlay` WebView2 pre-warmed.

3. **Severity**: Major
   **Affected Scope**: Pre-warm teardown gap after auto-disabled `once` routines or `Probar` preview — Lines 44, 138, 142, 175, 229, 307–308, 399 (`Goals`, `Technical Plan §2`, `Alternatives`, `src-tauri/src/lib.rs`, `main.js`)
   **Discrepancy Description & Rationale**: Line 138/307 states `sync_overlay_prewarm(false)` only destroys `"overlay"` if `!overlay_visible`. Line 142 states `hide_routine_overlay` hides `"overlay"` while "conservando el WebView2 caliente si quedan rutinas activas", yet Alternative E (line 229) explicitly avoids duplicating routine state in Rust. If the last enabled routine is a `once` routine that auto-disables upon firing (while `overlay_visible == true`), or if `Probar` is clicked when 0 routines are enabled (line 44), `sync_overlay_prewarm(false)` cannot destroy `"overlay"` while it is visible, and neither `hide_routine_overlay` nor `main.js`'s `routine:dismissed` handler (line 399) specifies re-invoking `syncOverlayPrewarm(hasEnabledRoutines(state))` after dismissal to free the 35–60 MB WebView2 working set.

4. **Severity**: Major
   **Affected Scope**: Contradiction in `overlay.json` capabilities and ambiguous `Cerrar aviso` / `Silenciar sonido` behavior — Lines 46, 77, 147, 186, 253, 299–300, 417, 448 (`Goals`, `CUJ 3`, `Technical Plan §2 & §6`, `NFR`, `overlay.json`, `overlay-audio.js`, `Verification Plan`)
   **Discrepancy Description & Rationale**:
   - **Capabilities contradiction**: Lines 147 and 299–300 state `src-tauri/capabilities/overlay.json` contains only `"core:event:allow-listen"` and `"core:event:allow-unlisten"`, whereas line 253 states `overlay.json` is restricted to those two permissions *plus* custom commands (`overlay_ready`, `hide_routine_overlay`). It is ambiguous whether custom command permissions must be declared in `overlay.json`.
   - **Button semantics**: Lines 46, 77, 186, and 448 do not state whether clicking `Cerrar aviso` dismisses the overlay immediately on a single click or requires holding, nor whether `Cerrar aviso` is active at all times or only when `!document.hasFocus()` (UIPI fallback). Similarly, `Silenciar sonido` (`setOverlayMuted`, line 417) does not clarify whether muting affects only the active overlay or also updates `settings.overlaySoundEnabled`.

5. **Severity**: Major
   **Affected Scope**: Pure-Node unit testability of `DOMParser`-based `sanitizer.js` and `localStorage`-based `storage.js` — Lines 159–161, 327, 339, 429 (`Technical Plan §4`, `storage.js`, `sanitizer.js`, `tests/domain.test.mjs`)
   **Discrepancy Description & Rationale**: Line 160 defines `sanitizer.js` as pure Domain ("sin imports de DOM") and line 429 specifies testing both `sanitizer.js` and `storage.js` in pure Node without a browser (`node --test tests/domain.test.mjs`). However, Node.js provides neither `DOMParser` nor `localStorage`. Line 339 adds a `docParser` parameter to `sanitizeDocumentHtml(html, docParser)` without explaining what `docParser` implementation or interface is supplied in Node (and whether real HTML sanitization is tested vs a mock), while line 327 defines `loadState(defaults)` without a storage-backend parameter for Node tests.

6. **Severity**: Major
   **Affected Scope**: `scheduler.js` queue advancement and `2 s` IPC watchdog semantics — Lines 176, 357 (`Technical Plan §5`, `scheduler.js`)
   **Discrepancy Description & Rationale**: Lines 176 and 357 mention `pendingOverlayQueue` and a "watchdog de `2 s` ante error IPC" without explaining what triggers queue advancement (e.g., whether `routine:dismissed` pops the next entry), what the 2-second watchdog specifically times out (e.g., `invokeShowOverlay` hanging vs `overlay_ready`), or whether a routine timed out by the watchdog keeps its `lastTriggeredKey` / `once` deactivation or is retried.

7. **Severity**: Major
   **Affected Scope**: Undefined term `"EGM"` / `"Contratos EGM"` and inaccessible local `HuelliCam` reference — Lines 14, 181, 267, 321, 432, 435, 452 (`Overview`, `Technical Plan §6`, `Additional Resources`, `overlay.css`, `Specs & Contratos EGM`)
   **Discrepancy Description & Rationale**:
   - Lines 432, 435, and 452 reference "Contratos EGM" and "Drafted with EGM" without defining what "EGM" stands for, what a "contrato EGM" consists of in `README.md` files, or linking to any explanation.
   - Lines 14, 181, and 321 rely on `HuelliCam · Buscando veterinario.html` (e.g., porting `apex-wait-*` keyframes), whose link on line 267 points to a personal local path (`file:///C:/Users/usuario/Downloads/HuelliCam%20%C2%B7%20Buscando%20veterinario.html`) inaccessible to a new team member. Exact keyframe timings, stroke decomposition details, and ECG curve geometry are not self-contained in the document.

8. **Severity**: Nit
   **Affected Scope**: Unexpanded acronym `UIPI`, unexplained legacy/existing UI identifiers (`_legacyApplyWidgetModeUI`, `#widgetTasksContainer`, `Archivo`/`Archivados`), unspecified `selectNodeContents(el)` targets, and unspecified SVG attribute whitelist — Lines 22, 46, 77, 97, 161, 164, 167–168, 170, 186, 375, 387 (`The Problem`, `Goals`, `CUJ 3`, `Technical Plan §1 & §4`, `window-modes.js`, `editor.js`)
   **Discrepancy Description & Rationale**:
   - `UIPI` (User Interface Privilege Isolation) is used repeatedly without expansion on first use, though its focus-blocking effect is clear from context.
   - `_legacyApplyWidgetModeUI` (lines 164, 375) is marked for deletion without briefly stating what it currently does.
   - `#widgetTasksContainer` (lines 22, 170, 405) and `Archivo`/`Archivados` (lines 97, 153, 167) are referenced without explaining what `#widgetTasksContainer` displays in Mini mode compared to the new `Tareas` tab.
   - `selectNodeContents(el)` (lines 168, 387) does not state which element `el` is selected for `insertChecklistItem`, `addTaskFromWidget`, and `createNewDocument`.
   - Line 161 says "atributos de trazo SVG" instead of listing the exact whitelisted SVG attributes alongside the explicit tag whitelist.

9. **Severity**: Nit
   **Affected Scope**: Self-referential draft path in Overview and unexplained `Isla` canvas sizing — Lines 11, 18 (`Overview`, `The Problem`)
   **Discrepancy Description & Rationale**:
   - Line 11 states this document replaces "el borrador previo `docs/designs/apex-stabilization-and-routine-overlay.md`", which is the same path as the current document rather than a separate prior draft.
   - Line 18 specifies `Isla` as `145×38` inside a `210×80` canvas without noting why the window canvas is larger than the visible UI (e.g., shadow/padding margins).
