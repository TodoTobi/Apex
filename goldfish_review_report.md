# Goldfish Annotated Review Report

**Status:** resolved
**Target:** `docs/designs/apex-stabilization-and-routine-overlay.md` (`1..452`)

## Prioritized Findings & AI Suggestions

### [Issue 1] [`egm-design` / `egm-structural`] - Severity: Blocker
*   **Affected Scope:** [Lines 1..277](docs/designs/apex-stabilization-and-routine-overlay.md#L1-L277) (Missing section; related lines [134](docs/designs/apex-stabilization-and-routine-overlay.md#L134), [159](docs/designs/apex-stabilization-and-routine-overlay.md#L159), [161](docs/designs/apex-stabilization-and-routine-overlay.md#L161), [274](docs/designs/apex-stabilization-and-routine-overlay.md#L274), [339](docs/designs/apex-stabilization-and-routine-overlay.md#L339))
*   **Discrepancy Description:** Missing required `## Risks & Mitigations` section; unmitigated `QuotaExceededError` silent in-memory fallback (`L159`) and arbitrary `class` attribute allowlisting under `src/tailwind.js` + `style-src 'unsafe-inline'` (`L134, L161`).
*   **Rationale:** Pasted HTML containing Tailwind classes like `fixed inset-0 z-50 bg-black` can redress the viewport, and silent fallback on `QuotaExceededError` drops user edits on exit without warning. Standard requires explicit Risks & Mitigations covering EcoQoS, single-monitor occlusion, and exclusive-fullscreen limits.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Concrete security and data-loss flaws verified in the spec and `src/index.html`.
*   ***Proposed Edit:***
    *   Location: After `## Non-Functional Requirements` (line 258) and `sanitizer.js` / `storage.js` specs (`L159, L161, L327, L339`).
    *   Change: Add `## Risks & Mitigations` table (QuotaExceededError, CSS class injection, EcoQoS throttling, UIPI focus block, single-monitor & exclusive-fullscreen limits, DWM blur fallback); require visible persistence error/export prompt on `QuotaExceededError`; restrict `sanitizer.js` `class` tokens to an explicit Apex editor/checklist/comment allowlist.

### [Issue 2] [`egm-design` / `egm-codebase-details` / `egm-comprehension`] - Severity: Blocker
*   **Affected Scope:** [Lines 44, 72, 137–144, 175–176, 306–309, 399](docs/designs/apex-stabilization-and-routine-overlay.md#L137-L144) (`Technical Plan §2` & `lib.rs`)
*   **Discrepancy Description:** Three lifecycle defects in conditional pre-warming: (a) `show_routine_overlay` calls `present_topmost_overlay(hwnd)` before `overlay_ready` + first `rAF` paint (`L141`), causing a blank/white `HWND_TOPMOST` trap; (b) `sync_overlay_prewarm(false)` calls `close()` (`L307`) which `CloseRequested` `api.prevent_close()` (`L309`) cancels, leaking the WebView2 process; (c) `main.js` does not re-sync `syncOverlayPrewarm` on `routine:dismissed` after `Probar` or auto-disabled `once` routines (`L142, L399`), and `WindowEvent::Destroyed` is unhandled.
*   **Rationale:** Directly verified against Tauri v2 `WebviewWindow::close()` -> `WindowEvent::CloseRequested` semantics.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Mandatory correctness fixes if conditional pre-warm (or on-demand creation) is used.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §2` (`L137–144`), `§5` (`L175–176`), `Detailed Plan #4, #19, #23` (`L306–309, L399, L423`).
    *   Change: Hold `"overlay"` `visible(false)` until `overlay_ready` + first `rAF` paint ACK (with `2000 ms` Rust startup watchdog); use `w.destroy()` (or `allow_overlay_destroy` flag) in teardown; invoke `syncOverlayPrewarm(hasEnabledRoutines(state))` in `routine:dismissed` handler; handle `WindowEvent::Destroyed` on `"overlay"` to reset `overlay_visible` and emit `routine:dismissed`.

### [Issue 3] [`egm-zoom-out` / `egm-intermediate-zoom-out`] - Severity: Blocker
*   **Affected Scope:** [Lines 44, 136–144, 208–212, 249–250, 306–309](docs/designs/apex-stabilization-and-routine-overlay.md#L136-L144) (`Conditional Pre-Warm vs. On-Demand`)
*   **Discrepancy Description:** Conditional pre-warming adds `sync_overlay_prewarm`, `OverlayState` lifecycle flags, `CloseRequested` interception, and post-dismissal teardown synchronization, whereas `"main"` already keeps `CoreWebView2Environment` active so on-demand creation (`WebviewWindowBuilder` on trigger/`Probar`, `destroy()` on dismiss) gives 0 MB idle RAM for all users without pre-warm synchronization.
*   **Rationale:** Architectural trade-off between <100 ms hot open latency (author decision in `concepts_brief.md:73`) vs. lower lifecycle complexity.
*   ***AI Suggestion:*** ESCALATE
*   ***Justification:*** `concepts_brief.md:73` explicitly recorded the author's choice for conditional pre-warming. Switching to always on-demand creation removes `sync_overlay_prewarm` complexity at the cost of ~150–400 ms WebView2 window creation latency on trigger; requires author decision.
*   ***Proposed Edit:***
    *   Location: `Goals` (`L44`), `Technical Plan §2` (`L136–144`), `Alternative B` (`L208–212`), `Detailed Plan #4` (`L306–309`).
    *   Change: Pending author choice: either (A) retain conditional pre-warm with Issue 2 fixes, or (B) simplify to on-demand `WebviewWindowBuilder` creation on trigger and `destroy()` on dismiss.

### [Issue 4] [`egm-design` / `egm-codebase-details` / `egm-implementation-readiness`] - Severity: Blocker
*   **Affected Scope:** [Lines 134, 166, 168, 287, 381, 387, 399, 405](docs/designs/apex-stabilization-and-routine-overlay.md#L381-L405) (`CSP script-src 'self' & Inline Handlers`)
*   **Discrepancy Description:** Spec only mentions replacing `~40 onclick` handlers (`L166, L405`), missing static `onscroll`, `oninput`, `onblur`, `onkeydown`, modal backdrop `onclick` (`src/index.html:694, 698, 700, 800, 826`), and dynamic template `onclick`/`oninput`/`onkeydown` strings (`renderWidgetChecklist`, `renderSidebar`, `createNewDocument`, `insertChecklistItem`, `handleEditorKeydown`, `renderCommentsUI`).
*   **Rationale:** Under `script-src 'self'`, any remaining `on*` attribute fails silently and breaks document title editing, editor input, gutter scroll sync, and checklist interactions.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified directly in `src/index.html:694, 698, 700, 800, 826, 1306–1313, 1444, 1471, 1577, 1724, 1775, 1900`.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §4` (`L166, L168`) and `Detailed Plan #16, #17, #20` (`L381, L387, L405`).
    *   Change: Explicitly require removing ALL `on*` attributes (`onclick`, `oninput`, `onblur`, `onkeydown`, `onscroll`) from `src/index.html` and JS templates, binding `addEventListener` / delegation on `#sidebarList`, `#widgetTasksContainer`, `#commentChipsBar`, `#docEditorBody`, `#docTitle`, `#fullDocumentView`, and modal backdrops.

### [Issue 5] [`egm-implementation-readiness` / `egm-codebase-details` / `egm-comprehension` / `egm-zoom-out`] - Severity: Blocker
*   **Affected Scope:** [Lines 159–161, 327, 339, 429, 443](docs/designs/apex-stabilization-and-routine-overlay.md#L327-L443) (`Pure-Node Testability`)
*   **Discrepancy Description:** Item 24 (`tests/domain.test.mjs`) and Verification Plan require testing `sanitizer.js` (`DOMParser`) and `storage.js` (`localStorage`) in pure Node without external npm dependencies, whereas Node.js lacks `DOMParser` and `localStorage`, and `loadState` has no `storage` parameter.
*   **Rationale:** Verified `package.json` has zero DOM test packages and `.agents/AGENTS.md` forbids installing packages without justification.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** A zero-dependency pure-JS HTML tokenizer/allowlist filter in `sanitizer.js` plus `storage = globalThis.localStorage` injection in `storage.js` makes pure-Node `node --test` truthful and 100% dependency-free.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §4` (`L159–161`), `Detailed Plan #7, #9, #24` (`L327, L339, L429`), `Verification Plan` (`L443`).
    *   Change: Specify a zero-dependency pure-JS HTML tokenizer/allowlist filter in `sanitizer.js` (no `DOMParser` mock needed in Node) plus WebView paste smoke test, and add `storage = globalThis.localStorage` parameter to `loadState(defaults, storage)` and `saveState(state, storage)`.

### [Issue 6] [`egm-implementation-readiness` / `egm-comprehension` / `egm-design`] - Severity: Blocker
*   **Affected Scope:** [Lines 154–155, 175, 351, 357, 381, 393](docs/designs/apex-stabilization-and-routine-overlay.md#L154-L155) (`Routine Days Encoding & once Lifecycle`)
*   **Discrepancy Description:** `schedule: { kind: "weekly", days: number[] }` lacks numeric encoding (`0..6` vs `1..7`), `once` lacks same-day past `HH:MM` validation rule, normal `once` firing auto-disable is unspecified, and `once` routines expiring while Apex was closed stay `enabled: true` on startup.
*   **Rationale:** Implementer ambiguity causes off-by-one weekday bugs and leaked pre-warm state on expired `once` routines.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Straightforward domain specification gap.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §3` (`L154–155`), `§5` (`L175`), `Detailed Plan #11, #12, #16, #18` (`L351, L357, L381, L393`).
    *   Change: Mandate `0..6` (`Date.prototype.getDay()`, UI chips `[L, M, X, J, V, S, D]` -> `[1, 2, 3, 4, 5, 6, 0]`), reject same-day past `HH:MM` when creating/updating a `once` routine, set `enabled = false` on normal `once` trigger, and run startup cleanup in `main` to disable past `once` routines before `syncOverlayPrewarm`.

### [Issue 7] [`egm-implementation-readiness` / `egm-codebase-details` / `egm-design`] - Severity: Blocker
*   **Affected Scope:** [Lines 135–144, 302–310](docs/designs/apex-stabilization-and-routine-overlay.md#L302-L310) (`Rust Host & Win32 FFI Contracts`)
*   **Discrepancy Description:** `OverlayState` omits `main_is_toolwindow: bool` for `single_instance`; `.setup()` cleanup (removing existing `w.center()`, `set_skip_taskbar(true)`, `w.show()`, `configure_widget_window` from `src-tauri/src/lib.rs:98-111`) is omitted; Win32 `dwmapi` FFI (`DwmSetWindowAttribute`, `DWMWA_SYSTEMBACKDROP_TYPE = 38`, `DWMSBT_TRANSIENTWINDOW = 3`), `present_topmost_overlay`, `restore_fg` (`SetForegroundWindow` without `SW_RESTORE`/`HWND_NOTOPMOST`), `set_widget_toolwindow(false)` inverse bitmask, `WebviewUrl::App("overlay.html".into())`, `.manage(Mutex<OverlayState>)`, `.invoke_handler`, and exact Rust DTO/event types are missing.
*   **Rationale:** Verified directly against `src-tauri/src/lib.rs` and `src-tauri/Cargo.toml` (no `windows` crate).
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Required to meet Zero-Decision Rule in `src-tauri/src/lib.rs`.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §2` (`L137–144`) and `Detailed Plan #4` (`L304–310`).
    *   Change: Specify exact `Mutex<OverlayState>` fields (including `main_is_toolwindow: bool`), `.setup()` changes, `#[link(name = "dwmapi")]` `DwmSetWindowAttribute(..., 38, &3, ...)` (`DWMSBT_TRANSIENTWINDOW`), `present_topmost_overlay` & `restore_previous_foreground` Win32 calls, `set_widget_toolwindow` inverse mask, `Builder` `.manage`/`.on_window_event`/`.invoke_handler`, `RoutineTriggerEvent`/`RoutineDismissedEvent` types, and `single_instance` branches.

### [Issue 8] [`egm-implementation-readiness` / `egm-codebase-details` / `egm-structural` / `egm-comprehension`] - Severity: Blocker
*   **Affected Scope:** [Lines 14, 180–186, 267, 318–322, 408–412, 420–424](docs/designs/apex-stabilization-and-routine-overlay.md#L318-L424) (`External HuelliCam File & Overlay Spec`)
*   **Discrepancy Description:** Spec links to `file:///C:/Users/usuario/Downloads/HuelliCam%20%C2%B7%20Buscando%20veterinario.html` (outside repository) for `@keyframes apex-wait-*` and choreography, and asks to render `src/app-icon.svg` "descompuesto en trazos" when `src/app-icon.svg` is a single `<circle>` + `<path>`. Exact `@keyframes`, segmented SVG paths, ECG curve equation, UI copy, and active re-trigger reset are missing.
*   **Rationale:** Verified `src/app-icon.svg` and `HuelliCam · Buscando veterinario.html` (which we read earlier in `Downloads/`).
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Removing the personal local path and specifying the exact `@keyframes`, stroke-segmented SVG paths, ECG formula, copy, and re-trigger reset makes the design 100% self-contained.
*   ***Proposed Edit:***
    *   Location: `Overview` (`L14`), `Technical Plan §6` (`L181–186`), `Additional Resources` (`L267`), `Detailed Plan #14, #15, #17`.
    *   Change: Remove `file:///C:/Users/usuario/Downloads/...` link; align overlay UI layout and liquid `Hold-to-Dismiss` progress pill directly to the user-provided `Apex-Carga.jpg` specification (`APEX` top wordmark, concentric cloud emblem with `draw`/`pop`/`beat`/`wave`, `13:00` display clock, title/note, `[ _ ] o [ ↵ ]`, liquid-wave progress pill `"Mantén pulsado Espacio o Enter para continuar"`, UIPI fallback hint, and `Silenciar` / `Cerrar aviso` pill buttons), with re-trigger reset behavior.

### [Issue 9] [`egm-zoom-out` / `egm-intermediate-zoom-out`] - Severity: Major
*   **Affected Scope:** [Lines 13, 36, 84, 159–160, 174–176, 324–425](docs/designs/apex-stabilization-and-routine-overlay.md#L324-L425) (`4-Layer Violations & Module Consolidation`)
*   **Discrepancy Description:** (a) Boundary violations: `scheduler.js` (`L160, L174–176, L354–358`) mixes pure domain with `setInterval`/`visibilitychange`/IPC queue; `storage.js` (`L327`) exports `escapeHtml` (Presentation); `state.js` (`L369`) owns `formatCreationDate`/`getUniqueDocumentTitle` (Domain). (b) Over-fragmentation: splitting ~1,500 lines of unbundled JS into 15 micro-modules adds module-fetch chatter.
*   **Rationale:** Part (a) is an unambiguous violation of `.agents/AGENTS.md` 4-layer rules; Part (b) (consolidating into fewer cohesive per-layer files vs. 15 files) is a component-boundary choice.
*   ***AI Suggestion:*** ESCALATE
*   ***Justification:*** Fixing the 3 layer-boundary placements is an unambiguous improvement, while consolidating 15 files into fewer per-layer modules (e.g., ~7–9 cohesive files across the 4 layers) vs. keeping 1 file per feature domain affects file layout and should be confirmed by the author.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §1, §4, §5` (`L92–126, L159–176`) and `Detailed Plan #7–#23` (`L324–425`).
    *   Change: Fix layer placement unconditionally (`evaluateRoutinesTick`/`premarkRoutineIfCurrentMinute` in Domain, timer/queue coordinator in Application, `escapeHtml` in Presentation, `formatCreationDate`/`getUniqueDocumentTitle` in Domain), and ask author whether to consolidate tiny modules per layer.

### [Issue 10] [`egm-zoom-out` / `egm-implementation-readiness` / `egm-intermediate-zoom-out`] - Severity: Major
*   **Affected Scope:** [Lines 393, 447](docs/designs/apex-stabilization-and-routine-overlay.md#L393) (`Browser Preview Overlay in modals.js`)
*   **Discrepancy Description:** `modals.js` proposes `"overlay embebido para vista previa fuera de Tauri"`, duplicating `overlay.html`/`overlay.css`/`overlay.js` instead of mounting `<iframe src="overlay.html">` via `tauri-bridge.js`.
*   **Rationale:** Violates DRY/YAGNI and leaves browser preview mechanism undecided.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Mounting `<iframe src="overlay.html">` via `postMessage` reuses the single overlay implementation cleanly.
*   ***Proposed Edit:***
    *   Location: `Detailed Plan #8, #18, #23` (`L333, L393, L423`).
    *   Change: Remove duplicate embedded overlay from `modals.js`; have `tauri-bridge.js` browser fallback mount a fullscreen `<iframe src="overlay.html">` passing trigger/dismiss via `window.postMessage`.

### [Issue 11] [`egm-zoom-out` / `egm-design` / `egm-comprehension` / `egm-codebase-details`] - Severity: Major
*   **Affected Scope:** [Lines 133, 136, 145–147, 153, 164, 253, 287, 290–300, 306, 432–436](docs/designs/apex-stabilization-and-routine-overlay.md#L133-L147) (`Capabilities, SHARED_BROWSER_ARGS, desktop.json, specs.md`)
*   **Discrepancy Description:** (a) Contradiction between `L147` (`core:event:allow-listen/unlisten` only) and `L253` (adding custom commands) + missing `window.label()` caller checks in Rust commands; (b) `src-tauri/capabilities/desktop.json` omitted; (c) `SHARED_BROWSER_ARGS` duplicated between `tauri.conf.json` and `lib.rs`; (d) `.agents/specs.md` supersede (`isWidgetMode: true` and `default.json` `Intocable`) not noted in rollout scope.
*   **Rationale:** Verified against `src-tauri/capabilities/desktop.json`, `tauri.conf.json`, and `.agents/specs.md`.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Prevents `HRESULT 0x8007139F` drift, cross-window IPC misuse, and undocumented spec conflicts.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §2` (`L133–147`), `NFR` (`L253, L256`), `Detailed Plan #1–#4, #25` (`L287–310, L432–436`).
    *   Change: Reconcile `overlay.json` (`allow-listen`/`allow-unlisten`; app commands checked via `window.label()` in `lib.rs`), note `desktop.json` stays unchanged for `"main"` autostart, derive `"overlay"` `additional_browser_args` from `app.config().app.windows` (single source of truth), and state `.agents/specs.md` supersede in Rollout.

### [Issue 12] [`egm-comprehension` / `egm-design` / `egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 28, 39, 46, 77, 153, 169, 186, 327, 345, 369, 399, 417](docs/designs/apex-stabilization-and-routine-overlay.md#L169-L186) (`Shortcuts, activeProjectId, Button Focus & Semantics`)
*   **Discrepancy Description:** (a) Actions for `Ctrl+B` and `Ctrl+N` are unstated; (b) `activeProjectId` has no UI/assignment contract and `projects.js`/`state.js` lack return/pub-sub specs; (c) `Cerrar aviso` click vs hold and `Silenciar sonido` session vs persisted mute are unstated, and `tabindex="-1"` still allows mouse-click focus trap (`Space`/`Enter` clicking focused mute button).
*   **Rationale:** Directly verified in `src/index.html:577, 584, 1571` and Chromium focus behavior.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Resolves concrete implementation ambiguities.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §3, §4, §6` (`L153, L169, L186`) and `Detailed Plan #10, #14, #16, #19, #23` (`L345, L369, L381, L399, L423`).
    *   Change: Define `Ctrl+B` (toggle `#leftSidebar` in Estudio) and `Ctrl+N` (create new document); define `activeProjectId` (updated on project selection/creation in `Proyectos`, assigned by `createNewDocument()` when in `Proyectos` tab else `null`, reset on delete) + `state.js` `subscribe`/`notify`/`persist` and `projects.js` contracts; specify `Cerrar aviso` dismisses on single click at all times, `Silenciar sonido` mutes active session only, and call `preventDefault()` on `mousedown`/`.blur()` on overlay buttons.

### [Issue 13] [`egm-zoom-out` / `egm-design` / `egm-intermediate-zoom-out`] - Severity: Major
*   **Affected Scope:** [Lines 78, 192–196, 251, 393, 414–418](docs/designs/apex-stabilization-and-routine-overlay.md#L192-L196) (`Audio Async Disposal & Synth Scope`)
*   **Discrepancy Description:** (a) `stopOverlayAudio` synchronous `try/finally` disposal (`L196, L251`) aborts `exponentialRampToValueAtTime` immediately with an audio click before `hide_routine_overlay`. (b) `egm-zoom-out` flagged the 4-layer synth + Settings volume slider as potentially over-engineered compared to a single clean chime.
*   **Rationale:** Part (a) is a concrete Web Audio bug (`PROPOSE FIX`). Part (b) touches the user's explicit request for an After Effects-style ambient sound (`ESCALATE` if simplification is desired, or retain multi-layer synth).
*   ***AI Suggestion:*** ESCALATE
*   ***Justification:*** Fixing the async `generationId`-scoped ramp disposal timer (`~150–200 ms`) is mandatory (`PROPOSE FIX` in edit below); whether to keep the 4-layer synth + volume slider (as agreed in `concepts_brief.md`) or simplify to a single Web Audio chime is an author product preference.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §7` (`L196`), `NFR` (`L251`), `Detailed Plan #22` (`L417`).
    *   Change: Trigger `hide_routine_overlay` immediately upon `dismissing` and dispose the `generationId`-scoped `AudioContext` after the `~150–200 ms` exponential fade-out timer finishes; confirm with author whether to keep 4-layer synth + Settings volume slider or simplify.

### [Issue 14] [`egm-inventive-catalyst` / `egm-design` / `egm-implementation-readiness` / `egm-codebase-details`] - Severity: Major
*   **Affected Scope:** [Lines 76–78, 141–142, 164, 273, 375](docs/designs/apex-stabilization-and-routine-overlay.md#L141-L164) (`Active Monitor Target, prev_fg_hwnd Guard, Island DPI`)
*   **Discrepancy Description:** (a) `show_routine_overlay` captures `prev_fg_hwnd` even if `"overlay"` is already foreground; (b) non-preview triggers open on `"main"`'s monitor instead of the user's active monitor (`MonitorFromWindow(prev_fg_hwnd)`); (c) Isla mode adds physical `monitor.position` to logical `islandX` (`src/index.html:1145–1158`), breaking `scaleFactor !== 1`; (d) `isValidWidgetPos` overlap threshold and forced `alwaysOnTop = true` in Isla are unspecified.
*   **Rationale:** Verified directly against `src/index.html:1143–1159` and multi-monitor Windows behavior.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Fixes real multi-monitor and focus bugs without adding multi-window overlay complexity.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §2, §4` (`L141, L164`), `Detailed Plan #4, #15` (`L308, L375`).
    *   Change: Capture `prev_fg_hwnd` only when `!overlay_visible && fg_hwnd != overlay_hwnd` (reject/queue overlapping triggers); resolve target monitor via `MonitorFromWindow(prev_fg_hwnd, MONITOR_DEFAULTTONEAREST)` for `isPreview == false`; divide `monitor.position` by `monitor.scaleFactor` in Isla; specify `>= 80x40` physical px overlap for `isValidWidgetPos` and forced `alwaysOnTop = true` in Isla.

### [Issue 15] [`egm-design` / `egm-comprehension` / `egm-implementation-readiness` / `egm-codebase-details`] - Severity: Major
*   **Affected Scope:** [Lines 175–176, 333–334, 357, 375, 399](docs/designs/apex-stabilization-and-routine-overlay.md#L333-L357) (`Scheduler Lookback, Watchdog Scope, tauri-bridge Exports`)
*   **Discrepancy Description:** (a) Evaluating `currentMinute - 1` on launch fires pre-startup routines; (b) `2 s` watchdog scope is ambiguous (must apply only to `invokeShowOverlay()`, not `routine:dismissed`); (c) sleep-skip wake-up minute boundary and `updateRoutine` pre-mark are unspecified; (d) `tauri-bridge.js` omits `windowControl`, `getCurrentMonitor`, `getOuterPosition`, `setSkipTaskbar`.
*   **Rationale:** Verified against `src/index.html:1056–1071, 1137, 1143, 1246`.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Prevents startup false fires, premature queue advances after 2s, and missing bridge exports.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §5` (`L175–176`), `Detailed Plan #8, #12` (`L333, L357`).
    *   Change: Clamp lookback to `>= appStartedAtMinute`; return pure `{ dueRoutines, updatedRoutines }`; skip minutes `<= currentMinuteKey` on `> 120_000 ms` sleep jump; call `premarkRoutineIfCurrentMinute` on `updateRoutine` when enabled; scope `2 s` timeout strictly to `invokeShowOverlay()` hanging/rejecting; add missing exports to `tauri-bridge.js`.

### [Issue 16] [`egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 381, 387, 393](docs/designs/apex-stabilization-and-routine-overlay.md#L381-L393) (`UI/DOM Contracts for editor.js, sidebar.js, modals.js`)
*   **Discrepancy Description:** Missing `paste` insertion flow in `editor.js`, `Mover a proyecto` click-submenu & project rename/delete UI in `sidebar.js`, routine modal defaults/inline error container, and `#settingsModal` sound toggle + volume `<input type="range">` IDs.
*   **Rationale:** Leaves UI wiring decisions to the implementer.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Concrete DOM contracts needed for Stage 9 readiness.
*   ***Proposed Edit:***
    *   Location: `Detailed Plan #16, #17, #18` (`L381, L387, L393`).
    *   Change: Specify `paste` range replacement using sanitized fragment / plain-text fallback, click-expanded `Mover a proyecto` list inside `#docContextMenu` + inline/modal project edit, routine modal defaults (`"09:00"`, `weekly`, today's weekday) + `#routineFormError`, and `#switchOverlaySound` + `#rangeOverlayVolume` (`0..1`, step `0.05`).

### [Issue 17] [`egm-implementation-readiness` / `egm-zoom-out` / `egm-codebase-details`] - Severity: Major
*   **Affected Scope:** [Lines 438–449](docs/designs/apex-stabilization-and-routine-overlay.md#L438-L449) (`Verification Plan`)
*   **Discrepancy Description:** (a) `node --check src/js/*.js` fails in Windows PowerShell; (b) plain HTTP server does not enforce `tauri.conf.json` CSP; (c) `cargo test` has no Rust unit tests defined; (d) `tests/domain.test.mjs` lacks specific test case list.
*   **Rationale:** Verified Windows PowerShell globbing rules and `tauri.conf.json` CSP enforcement.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Ensures every verification command actually works on Windows and tests real invariants.
*   ***Proposed Edit:***
    *   Location: `Detailed Plan #4, #24` (`L304–310, L429`) and `Verification Plan` (`L438–449`).
    *   Change: Use `Get-ChildItem src/js/*.js | ForEach-Object { node --check $_.FullName }`; verify CSP under `npm run tauri dev`; add Rust `#[cfg(test)]` tests for `OverlayState` & payload serde; enumerate exact `tests/domain.test.mjs` test cases.

### [Issue 18] [`egm-style`] - Severity: Major
*   **Affected Scope:** [Lines 31, 45, 141, 180, 194, 212, 249, 253–254, 310, 322, 340, 346, 358, 364, 418, 424, 448](docs/designs/apex-stabilization-and-routine-overlay.md#L31-L448) (`Style Calibration & Precision`)
*   **Discrepancy Description:** Subjective/uncalibrated claims across both ranges (`"desperdicia"`, `"vidrio claro esmerilado"`, `"cristalino"`, `"0 MB"`, `"sin telemetría... salvo"`, `"libre de"`, `"seguro"`, `"Elimina vectores XSS"`, `"Garantiza disparos puntuales"`, `"tipo After Effects"`, `"rescate con clic"`).
*   **Rationale:** Violates plain technical calibration standard (`CALIBRATE`).
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Replaces promotional/ambiguous phrasing with precise, verifiable language.
*   ***Proposed Edit:***
    *   Location: Specified lines across `1..452`.
    *   Change: Apply calibrated rewrites from `critic_report.md` Part C and `implementation_readiness_report.md` Part C.

### [Issue 19] [`egm-structural` / `egm-zoom-out`] - Severity: Nit
*   **Affected Scope:** [Lines 7, 246, 259, 261, 269](docs/designs/apex-stabilization-and-routine-overlay.md#L259-L269) (`Heading Hierarchy & Dividers`)
*   **Discrepancy Description:** `### Additional Resources` and `### Future Improvements` sit at H3 under `## Non-Functional Requirements`; `---` dividers are inconsistent across H2s.
*   **Rationale:** Structural template symmetry.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Clean heading hierarchy.
*   ***Proposed Edit:***
    *   Location: Lines `7–80, 259–276`.
    *   Change: Promote `Additional Resources` and `Future Improvements` to `##` (H2) and apply `---` consistently.

### [Issue 20] [`egm-comprehension` / `egm-structural` / `egm-design` / `egm-codebase-details`] - Severity: Nit
*   **Affected Scope:** [Lines 11, 14, 18, 22, 46, 77, 161, 164, 339, 387, 432, 452](docs/designs/apex-stabilization-and-routine-overlay.md#L11-L452) (`Self-Reference, Terminology, SVG Namespace & Comments Escaping`)
*   **Discrepancy Description:** Line 11 replaces its own path; `EGM`/`UIPI`/`_legacyApplyWidgetModeUI`/`#widgetTasksContainer`/`Isla` canvas/`selectNodeContents` target/SVG attribute allowlist lack concise definitions; SVG reconstruction requires `createElementNS` + `.toLowerCase()` attribute matching; `renderCommentsUI` (`L1899`) also needs `escapeHtml` on `c.note`.
*   **Rationale:** Prevents minor reader confusion and subtle DOM bugs.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Small, high-value clarity and correctness improvements.
*   ***Proposed Edit:***
    *   Location: Lines `11, 18, 46, 161, 164, 339, 387, 432, 452`.
    *   Change: Reword L11, expand acronyms/terms once, list exact SVG tags/attributes (`viewbox` lowercased via `createElementNS`), and add `renderCommentsUI` `c.note` escaping.

### [Issue 21] [`egm-zoom-out` / `egm-implementation-readiness` / `egm-codebase-details`] - Severity: Nit
*   **Affected Scope:** [Lines 134, 180, 254, 287, 299, 411](docs/designs/apex-stabilization-and-routine-overlay.md#L287-L411) (`overlay.json Schema Fields & Offline Fonts`)
*   **Discrepancy Description:** `overlay.json` omits `"$schema"` and `"identifier": "overlay"`; `overlay.html` omits Google Fonts `<link>` while expecting `Inter` (or should use `system-ui` offline).
*   **Rationale:** Required by Tauri v2 capability schema and offline consistency.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Easy to specify cleanly.
*   ***Proposed Edit:***
    *   Location: `Detailed Plan #3, #21` (`L299, L411`) & `Technical Plan §2` (`L134, L180`).
    *   Change: Add `"$schema": "../gen/schemas/desktop-schema.json"` and `"identifier": "overlay"` to `overlay.json`; state Google Fonts `<link>` with `system-ui` fallback in `overlay.html` (or local `system-ui` only).

### [Issue 22] [`egm-design` / `egm-implementation-readiness` / `egm-style`] - Severity: Nit
*   **Affected Scope:** [Lines 14, 21, 36–42, 78, 84, 142, 151–153, 161, 204–242, 278–447](docs/designs/apex-stabilization-and-routine-overlay.md#L204-L447) (`Phasing, Legacy Migration, Prefix Cleanup & Prose Polish`)
*   **Discrepancy Description:** `Alternatives Considered` repeats `"Rejected by author:"`; `Detailed Implementation Plan` lacks Phase 0/1/2 checkpoints; `storage.js` needs explicit `isWidgetMode -> windowMode` fallback; `#settingsModal` hardcoded `"Apex v2.4"` / `"RAM activa: ~32.4 MB"` (`src/index.html:833, 868`) diverges from `tauri.conf.json` `"1.0.0"`; minor style nits (`~600 ms` vs `600 ms`, filler adverbs, Spanglish).
*   **Rationale:** Improves execution ordering and removes residual draft polish issues.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Clean, low-effort document polish.
*   ***Proposed Edit:***
    *   Location: Specified lines across `14..447`.
    *   Change: Group Items 1–25 into Phase 0 (Rust Host), Phase 1 (Stabilization), Phase 2 (Routines + Overlay + Tests/Docs) with verify gates; drop `"Rejected by author:"` prefix; add `isWidgetMode -> windowMode` migration & settings label alignment; apply remaining style nits.
