# Consolidated EGM Review Report — `docs/designs/apex-stabilization-and-routine-overlay.md`

**Preset Executed**: Consolidated report with all review rubrics (Stages 5–9 Uninterrupted Full Flow)
**Semantic Split**: `FeatureRange: 1..277` | `DetailedRange: 278..452`
**Stage 9 Implementation Readiness Verdict**: **FAIL (Not Implementation-Ready)** — resolve the Blockers and Majors below before starting implementation.

---

## Executive Summary

Across 5 stages (9 Goldfish reviewer passes), the design passed core intent alignment (`Hold-to-Dismiss`, 4-layer split, Rust/Tauri v2 host, monochrome translucent overlay, Web Audio API synth) but surfaced **9 deduplicated Blocker items**, **14 Major items**, and **8 Nit items**. The highest-risk issues are:
1. Missing `## Risks & Mitigations` section and unrestricted `class` allowlisting under `tailwind.js` + `style-src 'unsafe-inline'` (enabling CSS UI redressing).
2. `show_routine_overlay` presenting `"overlay"` before `overlay_ready`, `sync_overlay_prewarm(false)` calling `close()` while `CloseRequested` cancels it, and overall lifecycle fragility of conditional pre-warming vs. on-demand creation.
3. Incomplete removal of inline `on*` handlers (`onscroll`, `oninput`, `onblur`, `onkeydown`, and dynamic JS templates) that break silently under `script-src 'self'`.
4. Undecided `Routine.schedule.days` numeric encoding (`0..6` vs `1..7`), incomplete Rust/Win32/IPC wiring in `src-tauri/src/lib.rs`, and a pure-Node `node:test` contradiction for `DOMParser` / `localStorage`.
5. Non-portable external reference (`file:///C:/Users/usuario/Downloads/HuelliCam...html`) missing self-contained SVG paths, `@keyframes`, and ECG geometry.

---

## Consolidated Action Items

### 🔴 Blockers (Must resolve before implementation)

- **B1 — Add `## Risks & Mitigations` & Fix `QuotaExceededError` + Tailwind `class` Allowlist**
  - *Scope*: FeatureRange (`1..277`, absent section; `L134, L159, L161, L274, L339`)
  - *Action*: Add `## Risks & Mitigations` (H2) covering failure modes, security, scalability, and runtime limits (`EcoQoS`, single-monitor occlusion, exclusive-fullscreen games). Surface a visible error/export prompt on `QuotaExceededError` instead of silent memory fallback (`L159`). Restrict `sanitizer.js` `class` attribute values to an explicit Apex allowlist (e.g., `checklist-row`, `comment-highlight`, `line-through`, `text-neutral-400`, etc.) so pasted HTML cannot inject `fixed inset-0 z-50` classes under `tailwind.js` + `'unsafe-inline'`.

- **B2 — Fix `overlay` Lifecycle, Pre-Warm/Teardown Trap, and Blind Presentation Before `overlay_ready`**
  - *Scope*: Both ranges (`L44, L72, L137–144, L175–176, L208–212, L249–250, L306–309, L357, L399, L423`)
  - *Action*:
    1. Evaluate simplifying to **on-demand creation & destruction** (`WebviewWindowBuilder` on trigger/`Probar`, `destroy()` on dismiss) since `"main"` keeps `CoreWebView2Environment` warm, OR if retaining conditional pre-warm:
    2. Never call `present_topmost_overlay(hwnd)` before `overlay_ready` + first paint ACK (store `pending_payload` and monitor geometry while `visible(false)`, show on ACK with a Rust startup timeout fallback).
    3. Fix `sync_overlay_prewarm(false)` calling `close()` (which `CloseRequested` `prevent_close()` blocks) by using `w.destroy()` or an `allow_overlay_destroy` flag, and re-invoke `syncOverlayPrewarm(hasEnabledRoutines)` on `routine:dismissed` (covering `Probar` and auto-disabled `once` routines).
    4. Handle `WindowEvent::Destroyed` on `"overlay"` to reset `overlay_visible = false` and emit `routine:dismissed` so `pendingOverlayQueue` cannot deadlock.

- **B3 — Remove ALL Static and Dynamic `on*` Inline Handlers Under `script-src 'self'`**
  - *Scope*: Both ranges (`L134, L166, L168, L287, L381, L387, L399, L405`)
  - *Action*: Explicitly enumerate removing non-`onclick` static handlers (`onscroll` `src/index.html:694`, `oninput`/`onblur`/`onkeydown` `L698 & L700`, modal backdrop `onclick` `L800 & L826`) AND dynamic template `onclick`/`oninput`/`onkeydown` strings (`renderWidgetChecklist`, `renderSidebar`, `createNewDocument`, `insertChecklistItem`, `handleEditorKeydown`, `renderCommentsUI`), binding delegated `addEventListener` handlers across `#sidebarList`, `#widgetTasksContainer`, `#commentChipsBar`, `#docEditorBody`, `#docTitle`, `#fullDocumentView`, and modal backdrops.

- **B4 — Resolve `tests/domain.test.mjs` Pure-Node Contradiction (`DOMParser` & `localStorage`)**
  - *Scope*: Both ranges (`L159–161, L327, L339, L429, L443`)
  - *Action*: Specify either a zero-dependency pure-JS HTML tokenizer/allowlist filter in `sanitizer.js` (or explicitly move real `DOMParser` sanitization verification into a WebView/browser check instead of mocking `DOMParser` in `node --test`), and add an optional `storage = globalThis.localStorage` injection parameter to `loadState(defaults, storage)` / `saveState(state, storage)`.

- **B5 — Specify `Routine.schedule.days` Numeric Encoding & Same-Day / Startup `once` Rules**
  - *Scope*: Both ranges (`L154–155, L175, L351, L357, L381, L393`)
  - *Action*: Mandate `0..6` (`Date.prototype.getDay()`, mapping UI chips `[L, M, X, J, V, S, D]` to `[1, 2, 3, 4, 5, 6, 0]`). Clarify whether creating a `once` routine for today with an elapsed `HH:MM` is rejected, ensure normal `once` firing sets `enabled = false`, and run startup cleanup in `main` to disable `once` routines that expired while Apex was closed.

- **B6 — Complete Rust Host & Win32 FFI Contracts in `src-tauri/src/lib.rs` (Item 4)**
  - *Scope*: Both ranges (`L135–144, L302–310`)
  - *Action*:
    1. Add `main_is_toolwindow: bool` (default `true`) to `OverlayState`, updated by `set_widget_toolwindow` (with inverse mask `(ex_style & !WS_EX_TOOLWINDOW) | WS_EX_APPWINDOW`), and gate `tauri_plugin_single_instance` on `overlay_visible` (skip all `"main"` unminimize/show/center/focus) and `main_is_toolwindow` (skip `center()`).
    2. Specify removing unconditional `w.center()`, `w.set_skip_taskbar(true)`, `w.show()`, and `configure_widget_window(hwnd)` from `.setup()`, moving `CloseRequested` wiring into `.setup()`.
    3. Specify `Mutex<OverlayState>`, `.manage(...)`, `.invoke_handler(tauri::generate_handler![...])`, `WebviewUrl::App("overlay.html".into())`, exact `RoutineOverlayPayload` / `RoutineTriggerEvent` / `RoutineDismissedEvent` types, `#[link(name = "dwmapi")] DwmSetWindowAttribute` (`DWMWA_SYSTEMBACKDROP_TYPE = 38` and exact `DWMSBT_*` constant), `present_topmost_overlay`, and `SetForegroundWindow` (without `SW_RESTORE`/`HWND_NOTOPMOST`) for `prev_fg_hwnd`.

- **B7 — Make Overlay SVG Geometry, Keyframes, and Choreography Self-Contained (Remove Local `Downloads/` Dependency)**
  - *Scope*: Both ranges (`L14, L180–186, L267, L318–322, L408–412, L420–424`)
  - *Action*: Remove the non-portable `file:///C:/Users/usuario/Downloads/...` link (`L267`). Inline the exact `@keyframes apex-wait-*` rules/timings, exact stroke decomposition of `src/app-icon.svg` (currently 1 `<circle>` + 1 `<path>`), exact ECG `rAF` path geometry/points, exact UI copy, and re-trigger reset behavior directly in the design (or vendor the reference asset inside the repo).

---

### 🟡 Majors (Important fixes, gaps, and inconsistencies)

- **M1 — Fix 4-Layer Architecture Boundary Violations & Module Over-Fragmentation**
  - *Scope*: `L13, L36, L84, L160, L174–176, L324–425`
  - *Action*: Keep `scheduler.js` strictly pure (calendar/tick evaluation only) and move timer/`visibilitychange`/queue coordination into Application (`state.js`/`main.js`); move `escapeHtml` out of Infrastructure (`storage.js`) into Presentation; move `formatCreationDate` and `getUniqueDocumentTitle` out of Application (`state.js`) into Domain. Consolidate tiny micro-modules into cohesive per-layer files (lifting prose in FeatureRange above low-altitude code weeds).

- **M2 — Remove Duplicate Browser Preview Overlay in `modals.js` (YAGNI)**
  - *Scope*: `L393, L447`
  - *Action*: Replace `"overlay embebido"` in `modals.js` with `<iframe src="overlay.html">` mounted by `tauri-bridge.js` browser fallback using `postMessage`, exercising the single `overlay.html`/`overlay.js`/`dismiss-fsm.js` implementation.

- **M3 — Reconcile `overlay.json` Capabilities, `desktop.json`, `SHARED_BROWSER_ARGS`, and `.agents/specs.md`**
  - *Scope*: `L133, L136, L145–147, L153, L164, L253, L287, L290–300, L306, L432–436`
  - *Action*: Reconcile `L147` vs `L253` on `overlay.json` permissions; enforce `window.label()` checks inside every Rust command; account for existing `src-tauri/capabilities/desktop.json`; derive `"overlay"`'s `additional_browser_args` from `app.config().app.windows` (single source of truth); and document the `.agents/specs.md` contract supersede (`isWidgetMode: true` startup & `default.json` `Intocable`) in scope/rollout.

- **M4 — Define Undefined Keyboard Shortcuts (`Ctrl+B`, `Ctrl+N`), `activeProjectId`, and Button Semantics**
  - *Scope*: `L28, L39, L46, L77, L153, L169, L186, L327, L345, L369, L399, L417, L447–448`
  - *Action*: State exact actions for `Ctrl+B` (toggle `#leftSidebar` in Estudio) and `Ctrl+N` (create new document); define `activeProjectId` interaction with `sidebar.js` and `createNewDocument()` (or remove if unused) plus `projects.js`/`state.js` return/pub-sub contracts; state that `Cerrar aviso` dismisses on a single click at all times and `Silenciar sonido` mutes only the active overlay session; and prevent button focus retention on `Silenciar sonido`/`Cerrar aviso` so `Space`/`Enter` never triggers a focused button click.

- **M5 — Fix Audio Fade-Out Async Disposal Conflict & Evaluate Audio Scope**
  - *Scope*: `L78, L192–196, L251, L393, L414–418`
  - *Action*: Fix the synchronous `try/finally` disposal bug (`L196, L251`) by running `hide_routine_overlay` immediately on `dismissing` and disposing the `generationId`-scoped `AudioContext` after the `~150–200 ms` exponential fade-out timer finishes. Consider simplifying the 4-layer synth + volume slider if a single chime/pulse meets v1 needs.

- **M6 — Fix Multi-Monitor Target Selection, `prev_fg_hwnd` Self-Capture, and Island DPI Coordinate Scaling**
  - *Scope*: `L76–78, L141–142, L164, L273, L375`
  - *Action*: Capture `prev_fg_hwnd` only when `!overlay_visible && fg_hwnd != overlay_hwnd`; resolve target display for non-preview triggers via `MonitorFromWindow(prev_fg_hwnd, MONITOR_DEFAULTTONEAREST)` so the overlay opens on the user's active screen; divide physical `monitor.position` by `monitor.scaleFactor` (or compute in `PhysicalPosition`) in Isla mode; define minimum overlap bounds in `isValidWidgetPos`; and force `alwaysOnTop = true` in `'island'` mode.

- **M7 — Fix Scheduler Startup Lookback, `2 s` Watchdog Scope, and `tauri-bridge.js` Missing Exports**
  - *Scope*: `L175–176, L333–334, L357, L375, L399`
  - *Action*: Clamp `currentMinute - 1` lookback to `>= appStartedAtMinute` (no retroactive fire before launch); scope the `2 s` timeout strictly to `invokeShowOverlay()` rejecting/hanging (not waiting for `routine:dismissed`); clarify sleep-skip boundary for the wake-up minute and `updateRoutine` pre-marking; and export `windowControl`, `getCurrentMonitor`, `getOuterPosition`, and `setSkipTaskbar` from `tauri-bridge.js`.

- **M8 — Specify UI/DOM Contracts (`editor.js` paste, `sidebar.js` submenu, `modals.js` controls)**
  - *Scope*: `L381, L387, L393`
  - *Action*: Define `paste` range insertion flow, `Mover a proyecto` markup/interaction, routine modal defaults & inline error UI, and `#settingsModal` sound toggle + slider DOM specs.

- **M9 — Fix Verification Plan (`node --check` on PowerShell, CSP check, Rust tests, `domain.test.mjs` cases)**
  - *Scope*: `L438–449`
  - *Action*: Replace `node --check src/js/*.js` with PowerShell `Get-ChildItem src/js/*.js | ForEach-Object { node --check $_.FullName }`; verify CSP under `npm run tauri dev` (plain HTTP ignores `tauri.conf.json` CSP); add Rust `#[cfg(test)]` tests for `OverlayState`/`RoutineOverlayPayload` serde; and enumerate required `tests/domain.test.mjs` test cases.

- **M10 — Style Calibration & Precision Across Both Ranges**
  - *Scope*: `L31, L45, L141, L180, L194, L212, L249, L253–254, L310, L322, L340, L346, L358, L364, L418, L424, L448`
  - *Action*: Replace subjective/uncalibrated phrasing (`"desperdicia"`, `"vidrio claro esmerilado"`, `"cristalino"`, `"0 MB"`, `"sin telemetría... salvo"`, `"libre de"`, `"seguro"`, `"Elimina vectores XSS"`, `"Garantiza disparos puntuales"`, `"tipo After Effects"`, `"rescate con clic"`) with calibrated technical statements matching exact opacity (`0.88`), OS conditions (`Win11 22621+`), WebView2 process scope, and `!focused` testability.

---

### 🟢 Nits (Structural, formatting, and minor cleanups)

- **N1 — Heading Hierarchy & `---` Delimiters (`L7, L246, L259, L261, L269`)**: Promote `### Additional Resources` and `### Future Improvements` to `##` (H2) and apply `---` dividers consistently.
- **N2 — Self-Referential Overview & Undefined Terminology (`L11, L14, L18, L22, L46, L77, L161, L164, L432, L452`)**: Reword L11 (`actualiza el borrador previo`); define `EGM` / `Contratos EGM`, `UIPI`, `_legacyApplyWidgetModeUI`, `#widgetTasksContainer`, `Isla` canvas margins (`210×80` vs `145×38`), `selectNodeContents(el)` targets, and exact SVG attribute allowlist (with `.toLowerCase()` comparison in `DOMParser`).
- **N3 — `overlay.json` Schema Fields & Offline Fonts (`L134, L180, L254, L299, L411`)**: Add `"$schema"` and `"identifier": "overlay"` to `overlay.json`; decide whether `overlay.html` links Google Fonts `Inter` or relies on `system-ui` offline.
- **N4 — `Alternatives Considered` Prefix & Incremental Implementation Phasing (`L206–242, L278–437`)**: Drop redundant `"Rejected by author:"` prefixes; group Items 1–25 into Phase 0 (Rust), Phase 1 (Stabilization), and Phase 2 (Routines + Overlay) with verify gates; align hardcoded `"Apex v2.4"` / `"RAM activa: ~32.4 MB"` and `renderCommentsUI` `c.note` escaping.
- **N5 — Prose Polish & Minor Style Nits (`L14, L21, L36–42, L78, L84, L142, L161, L204, L236, L280, L300, L328, L370, L382, L388, L400, L411–412, L429, L441, L447`)**: Unify `~600 ms` vs `600 ms`, remove filler adverbs (`estrictamente`, `claramente`, `suavemente`, `de forma predecible`), replace Spanglish (`edge cases`, `eventos de trigger`), and tighten wording.

---

## Traceability Matrix

| Consolidated ID | Source Stage(s) & Raw Finding IDs |
| --- | --- |
| **B1** (`Risks & Mitigations`, quota, `class` allowlist) | Stage 7 Design #1; Stage 7 Structural #1; Stage 8 #2 |
| **B2** (`overlay` lifecycle, pre-warm vs on-demand, `destroy()`, `Destroyed` hook) | Stage 5 Zoom Out #1; Stage 5 Inventive #2; Stage 6 #3; Stage 7 Design #2, #8; Stage 8 #1; Stage 9 Codebase #1 |
| **B3** (All static & dynamic `on*` handlers under `script-src 'self'`) | Stage 7 Design #3; Stage 8 #2; Stage 9 Readiness #4; Stage 9 Codebase #2 |
| **B4** (Pure-Node testability of `sanitizer.js` & `storage.js`) | Stage 5 Zoom Out #5; Stage 6 #5; Stage 8 #3; Stage 9 Readiness #1; Stage 9 Codebase #7 |
| **B5** (`weekly.days` encoding & `once` same-day/startup cleanup) | Stage 6 #2; Stage 7 Design #10; Stage 8 #7; Stage 9 Readiness #2 |
| **B6** (Rust `OverlayState`, `.setup()`, Win32 `dwmapi`/`user32`, IPC wiring) | Stage 7 Design #4; Stage 8 #1, #6; Stage 9 Readiness #3; Stage 9 Codebase #3, #4 |
| **B7** (Remove `Downloads/` path; inline SVG/keyframes/ECG choreography) | Stage 6 #7; Stage 7 Structural #3; Stage 7 Style #20; Stage 8 #7; Stage 9 Readiness #5; Stage 9 Codebase #5 |
| **M1** (4-layer violations & micro-module over-fragmentation) | Stage 5 Zoom Out #2, #6; Stage 8 #3, #4; Stage 9 Readiness #13 |
| **M2** (Remove duplicate embedded overlay in `modals.js`) | Stage 5 Zoom Out #3; Stage 8 #3; Stage 9 Readiness #6 |
| **M3** (`overlay.json`, `desktop.json`, `SHARED_BROWSER_ARGS`, `specs.md`) | Stage 5 Zoom Out #4, #7; Stage 6 #4; Stage 7 Design #5, #6, #11; Stage 8 #6 |
| **M4** (`Ctrl+B`/`Ctrl+N`, `activeProjectId`, button focus & mute/close semantics) | Stage 6 #1, #4; Stage 7 Design #9; Stage 8 #7; Stage 9 Readiness #8 |
| **M5** (`stopOverlayAudio` async fade-out disposal & synth scope) | Stage 5 Zoom Out #9; Stage 7 Design #7; Stage 8 #5 |
| **M6** (Active display via `MonitorFromWindow`, `prev_fg_hwnd` guard, Island DPI) | Stage 5 Inventive #3; Stage 7 Design #9, #10; Stage 8 #7; Stage 9 Readiness #7; Stage 9 Codebase #9 |
| **M7** (Scheduler lookback clamp, `2 s` watchdog scope, `tauri-bridge.js` exports) | Stage 6 #6; Stage 7 Design #8; Stage 9 Readiness #9; Stage 9 Codebase #6 |
| **M8** (`editor.js` paste, `sidebar.js` submenu, `modals.js` controls) | Stage 9 Readiness #10 |
| **M9** (PowerShell `node --check`, CSP under `tauri dev`, Rust & Node test specs) | Stage 5 Zoom Out #8; Stage 8 #8; Stage 9 Readiness #11; Stage 9 Codebase #10 |
| **M10** (Style calibration & precision) | Stage 7 Style #1–#6; Stage 9 Style #1–#9 |
| **N1** (H2 promotion for Resources/Future Work & `---` dividers) | Stage 7 Structural #2, #5; Stage 8 #8 |
| **N2** (Self-ref L11, `EGM`/`UIPI`/IDs definitions, SVG namespace/casing) | Stage 6 #7, #8, #9; Stage 7 Structural #4; Stage 7 Design #13; Stage 8 #8; Stage 9 Codebase #10 |
| **N3** (`overlay.json` schema fields & Google Fonts offline decision) | Stage 5 Zoom Out #8; Stage 8 #8; Stage 9 Readiness #13; Stage 9 Codebase #8, #10 |
| **N4** (`Rejected by author:` prefix, incremental phasing, settings/comments nits) | Stage 7 Design #12, #13; Stage 7 Style #18; Stage 9 Readiness #12; Stage 9 Codebase #10 |
| **N5** (Prose polish & minor style nits) | Stage 7 Style #7–#19; Stage 9 Style #10–#20 |
