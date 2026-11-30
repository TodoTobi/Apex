# Stage 5: Initial Zoom Out Review (`zoom_out_report.md`)

**Target**: `docs/designs/apex-stabilization-and-routine-overlay.md` (lines `1..452`)

---

## Part A: `egm-zoom-out` Findings

1. **[Major] Premature Optimization / Unnecessary Lifecycle Complexity: Conditional Overlay Pre-Warming** (`Lines 136–144, 208–212, 249–250, 306–309`)
   - **Rationale**: To keep idle RAM at `0 MB` when no routines are enabled while hitting `< 100 ms` open latency when enabled, the design introduces `sync_overlay_prewarm`, a 6-field `OverlayState` (`overlay_ready`, `pending_payload`, `generation_id`, `overlay_visible`, `is_exiting`, `prev_fg_hwnd`), `CloseRequested` interception (`prevent_close` + `is_exiting`), and a `2 s` IPC watchdog in `scheduler.js`. `Alternative B` never evaluates **on-demand creation** (`WebviewWindowBuilder` when a routine fires, `close()` on dismiss). Because `"main"` is already running, the shared `CoreWebView2Environment` already exists; spawning a lightweight `overlay.html` on demand for a once-per-minute reminder (`13:00`) gives `0 MB` idle RAM for *all* users and eliminates pre-warm synchronization, `CloseRequested` hacks, and `overlay_ready` / `pending_payload` handshakes.
   - **Suggested direction**: Default to on-demand creation and destruction of `"overlay"` on trigger/dismiss, and only introduce pre-warming machinery if actual Tauri measurements show cold-start latency on an active `CoreWebView2Environment` degrades UX.

2. **[Major] Layer Boundary Violations in 4-Layer Architecture** (`Lines 160, 174–176, 327, 354–358, 369`)
   - **Rationale**: The design commits to `.agents/AGENTS.md`'s 4-layer separation and explicitly defines Domain modules as `"puros, sin imports de DOM, storage.js ni tauri-bridge.js"` (line 160), yet mixes layers in three modules:
     - `src/js/scheduler.js` (lines 174–176, 354–358) is placed in `Domain Layer (puro)` while managing a `1000 ms` interval, browser `visibilitychange` listeners, an IPC FIFO queue, and a `2 s` IPC watchdog (`showRoutineOverlay`).
     - `src/js/storage.js` (line 327, Infrastructure Layer) exports `escapeHtml(text)`, which is a Presentation/UI concern.
     - `src/js/state.js` (line 369, Application Layer) holds `formatCreationDate()` and `getUniqueDocumentTitle()`, which are pure Domain helpers (already categorized under Domain in `README.md:44`).
   - **Suggested direction**: Keep `scheduler.js` strictly as pure calendar/tick evaluation (`evaluateRoutinesTick`, `premarkRoutineIfCurrentMinute`) and move the timer/`visibilitychange`/IPC coordinator (`createScheduler`) into the Application layer; move `formatCreationDate` and `getUniqueDocumentTitle` into Domain, and move `escapeHtml` into a Presentation helper.

3. **[Major] YAGNI / Duplicate Overlay Implementation for Browser HTTP Preview** (`Lines 393, 447`)
   - **Rationale**: `src/js/modals.js` proposes implementing an `"overlay embebido para vista previa fuera de Tauri"` (line 393) alongside the real `src/overlay.html`, `src/styles/overlay.css`, and `src/js/overlay.js`. Maintaining a second embedded overlay inside `"main"` purely for non-Tauri HTTP preview violates DRY/YAGNI and risks visual/behavioral drift from the actual Tauri overlay window.
   - **Suggested direction**: Remove the duplicate embedded overlay from `modals.js`; if browser preview of `Probar` is needed, have `tauri-bridge.js`'s browser fallback launch or mount `overlay.html` (`window.open` or `<iframe>` + `postMessage`) so the exact same overlay implementation runs.

4. **[Major] Fragile Manual Config Duplication for `SHARED_BROWSER_ARGS`** (`Lines 133, 136, 287, 306`)
   - **Rationale**: Duplicating the exact Chromium CLI flags string (`--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding`) across `src-tauri/tauri.conf.json` (line 133) and a hardcoded Rust constant `SHARED_BROWSER_ARGS` (line 136) creates a silent runtime failure trap (`HRESULT 0x8007139F`) if one copy changes without the other.
   - **Suggested direction**: Use a single source of truth—either read `"main"`'s `additional_browser_args` from Tauri's parsed config (`app.config().app.windows`) when constructing `"overlay"`, or configure both windows' browser args from one place in Rust.

5. **[Major] Pure Node `node:test` Gap for `DOMParser`-Dependent `sanitizer.js`** (`Lines 161, 339, 429, 443`)
   - **Rationale**: `tests/domain.test.mjs` proposes verifying `sanitizer.js` in pure Node (`node --test`, line 429) without adding external npm dependencies (`.agents/AGENTS.md` forbids installing packages without justification). Because Node.js has no native `DOMParser`, `sanitizeDocumentHtml(html, docParser)` (line 339) can only run in Node with a mocked `docParser`, which will not actually test real HTML parsing of malformed markup, `on*` handlers, or `javascript:` URLs.
   - **Suggested direction**: Either verify real `DOMParser` sanitization in a browser/WebView test harness (instead of claiming `node --test` validates HTML sanitization) or specify a zero-dependency pure-JS parser/normalizer if Node-level verification is required.

6. **[Major] Altitude Drops Into Implementation Weeds & Module Over-Fragmentation** (`Lines 154–155, 161, 188–190, 194–196, 306–309, 324–425`)
   - **Rationale**: The design drops well below architectural altitude (`zoom-out-standard.md` Section 3): exact oscillator frequencies (`110 Hz + 164.81 Hz`, `280 -> 850 Hz`), `Math.max(currentGain, 0.0001)` ramp guards, `400 ms` `Promise.race` timeouts, 21-tag whitelist enumerations, `!e.repeat` / `visibilitychange === 'hidden'` event checks, Rust struct field-by-field listings, and an inventory of 15 separate JS files exporting individual helper names (`lines 324–425`). Splitting ~1,500 lines of unbundled frontend JS across 15 micro-modules also increases startup module-fetch chatter unnecessarily.
   - **Suggested direction**: Compress implementation-level details to component contracts, state invariants, and data flows; consolidate tiny single-purpose files into cohesive layer modules while preserving the 4-layer boundary.

7. **[Nit] Unreconciled Existing Capability File `src-tauri/capabilities/desktop.json`** (`Lines 145–147, 290–300`)
   - **Rationale**: The repo already contains `src-tauri/capabilities/desktop.json` granting `"autostart:default"` to `"windows": ["main"]`, overlapping with `autostart:allow-*` in `src-tauri/capabilities/default.json` (lines 21–23). The design modifies `default.json` and adds `overlay.json` without accounting for `desktop.json`.
   - **Suggested direction**: Explicitly note `desktop.json` in the capability scope (leave as-is or consolidate `"main"` permissions into `default.json`).

8. **[Nit] External Google Fonts in Offline-Capable Overlay & CSP Verification Scope** (`Lines 134, 180, 250, 254, 287, 447`)
   - **Rationale**: Relying on `https://fonts.googleapis.com` / `https://fonts.gstatic.com` in the CSP (line 134) introduces an external network dependency for a local-first app (line 254) and a `< 100 ms` overlay (line 250). Additionally, serving `src/` over local HTTP (line 447) does not enforce `tauri.conf.json`'s CSP.
   - **Suggested direction**: Prefer `system-ui` fallback or vendored local font files if offline typography matters, and state that CSP enforcement is verified under `npm run tauri dev` rather than static HTTP preview.

9. **[Nit] Speculative Audio Synthesizer Complexity** (`Lines 192–196, 393, 414–418`)
   - **Rationale**: While local Web Audio synthesis is requested in `concepts_brief.md`, specifying a multi-layer synth (dual harmonic bed + sweeping lowpass filter + `DelayNode` arpeggio + beat-synced pulse + Settings volume slider) adds complexity and audio-resume edge cases for a simple routine alert cue.
   - **Suggested direction**: Start with a minimal single-pattern Web Audio chime + `Silenciar sonido` toggle unless multi-layer synthesis and a persistent volume slider are explicitly required for v1.

---

## Part B: `egm-inventive-catalyst` Findings

1. **[Major] False Compromise: JS Polling + Global Browser Flags vs. JS Calendar Math + Rust Epoch Timer** (`Technical Plan §2` L133–136, `§5` L174–176, `Alternative E` L226–230, `Future Improvements` L274)
   - **Contradiction**: `Alternative E` frames scheduling as an all-or-nothing choice between (a) running the entire scheduler in `main` JS `setInterval(1000)` with global anti-throttling flags (still dropping alarms after `>120_000 ms` sleep) and (b) duplicating all `weekly`/`once` calendar and timezone rules in Rust.
   - **Proposed Resolution**: Keep 100% of recurrence, validation, and DST rules in pure JS, compute only the single next trigger timestamp (`next_fire_epoch_ms`), and push it to a lightweight Rust epoch timer without needing global anti-throttling flags.

2. **[Major] False Compromise: Blind `present_topmost_overlay` Before `overlay_ready` + `opacity: 0` Input Trap** (`Technical Plan §2` L140–144, L147, `§6` L180, `NFR` L250, `Target Files #3` L299)
   - **Contradiction**: Calling `present_topmost_overlay(hwnd)` (`HWND_TOPMOST`) immediately before confirming `overlay_ready` and first paint creates an invisible, uncloseable fullscreen `HWND_TOPMOST` input trap on cold start (`Probar`) or JS initialization errors.
   - **Proposed Resolution**: Keep `"overlay"` hidden (`visible(false)`) until `"overlay"` ACKs both `overlay_ready` and `overlay_presented(generation_id)` after first paint, guarded by a Rust watchdog timer (`1500 ms`) that aborts, hides, restores `prev_fg_hwnd`, and notifies `"main"` to fall back.

3. **[Major] False Compromise: Single-Monitor Overlay Anchored to `"main"` Instead of Active Foreground Display** (`Technical Plan §2` L141, `CUJ 3` L76–78, `Future Improvements` L273)
   - **Contradiction**: When Apex is parked in Mini or Isla on Monitor A while the user works on Monitor B (`prev_fg_hwnd`), anchoring `"overlay"` to `"main"`'s monitor renders the fullscreen alert on the wrong screen.
   - **Proposed Resolution**: When `isPreview == false`, resolve target display dynamically via `MonitorFromWindow(prev_fg_hwnd, MONITOR_DEFAULTTONEAREST)` (fallback to cursor monitor or `"main"`'s monitor), keeping `"main"`'s monitor for `isPreview == true`.

4. **[Major] False Compromise: Visible `390×470` Flash & Taskbar Flicker on Startup in Studio/Isla Modes** (`Technical Plan §2 & §4` L132–133, L143, L164, L287, L308; `tauri.conf.json:16-24`; `lib.rs:98-110`)
   - **Contradiction**: `tauri.conf.json` creates `"main"` at `390×470` centered with `skipTaskbar: true`, and `lib.rs` calls `w.show()` + `WS_EX_TOOLWINDOW` before WebView2 boots, causing a visible flash before `main.js` restores `studio` (`1180×780`) or `island` (`210×80`).
   - **Proposed Resolution**: Start `"main"` with `"visible": false` in `tauri.conf.json`, reveal only after `main.js` applies persisted mode/geometry/`set_widget_toolwindow` (`app_ready` IPC handshake), guarded by a `1500 ms` Rust startup fallback timer.

5. **[Major] False Compromise: Runtime 407 KB `tailwind.js` JIT vs. Standalone Tailwind CLI Pre-Compilation** (`Non-Goals` L53, `Technical Plan §2` L134, L287, `Alternative C` L214–218, `Future Improvements` L271)
   - **Contradiction**: `Alternative C` assumes removing `tailwind.js` requires rewriting utilities manually, keeping a 407 KB runtime JIT compiler firing on every editor DOM mutation.
   - **Proposed Resolution**: Pre-compile utility classes ahead-of-time via standalone Tailwind CLI scanning `src/index.html` and `src/js/*.js` (zero bundler, zero manual CSS rewrite).

6. **[Nit] Binary Pre-Warm (`hasEnabledRoutines`) vs. Just-in-Time Pre-Warm** (`Goals` L44, `Technical Plan §2` L138, `Alternative B` L208–212, `NFR` L249)
   - **Contradiction**: Keeping `"overlay"` alive 24/7 whenever any routine is enabled holds `~35–60 MB` RAM hours before the scheduled trigger, while users with 0 routines who click `Probar` still hit cold WebView2 startup.
   - **Proposed Resolution**: Pre-warm `"overlay"` only when entering a short lookahead window (e.g., `<= 2–5 min`) or on `Probar` intent, and tear down after an idle cooldown.
