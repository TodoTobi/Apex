# Stage 7: Critic Review (`critic_report.md`)

**Target**: `docs/designs/apex-stabilization-and-routine-overlay.md` (FeatureRange ONLY: lines `1..277`)

---

## Part A: `egm-design` Findings

1. **[Blocker] Missing `Risks & Mitigations` section and unmitigated quota, CSS-injection, and runtime limits** (`Absent across 1..277`, related `134, 159, 161, 274`)
   - **Evidence**: `feature-spec-standard.md` mandates an explicit Risks & Mitigations section. Three concrete risks are unmitigated: (1) silent data loss on `QuotaExceededError` via memory fallback (line 159); (2) Tailwind/CSS UI redressing via sanitized HTML allowing arbitrary `class` utilities like `fixed inset-0 z-50 bg-black` under `tailwind.js` + `style-src 'unsafe-inline'` (lines 134, 161); (3) unmitigated single-monitor occlusion, EcoQoS timer throttling, and DirectX/Vulkan exclusive-fullscreen games.
   - **Fix**: Add `## Risks & Mitigations` surfacing visible `QuotaExceededError` error/export prompt, restricting `sanitizer.js` `class` attribute values to an explicit Apex allowlist, and documenting EcoQoS, single-monitor, and exclusive-fullscreen constraints/mitigations.

2. **[Blocker] `show_routine_overlay` presents `"overlay"` before `overlay_ready`, causing blank/white flash and unresponsive UI** (`Lines 44, 72, 138, 140–141, 250`)
   - **Evidence**: Line 141 calls `present_topmost_overlay(hwnd)` before verifying `overlay_ready` or first paint. On cold `Probar` or startup, this displays an empty/white `HWND_TOPMOST` window with no choreography or close listeners.
   - **Fix**: If `!overlay_ready`, store `pending_payload` and target monitor geometry without calling `present_topmost_overlay(hwnd)` until `overlay_ready` (or first `rAF` paint ACK), with a `2000 ms` startup watchdog timeout.

3. **[Blocker] Incomplete inline event handler removal breaks editor, title, gutter scroll, and Mini task editing under `script-src 'self'`** (`Lines 134, 166, 168`)
   - **Evidence**: `src/index.html` contains non-`onclick` inline handlers (`onscroll` at L694, `oninput`/`onblur`/`onkeydown` at L698 & L700, `renderWidgetChecklist` `oninput`/`onkeydown` at L1310–1311, modal backdrop `onclick` at L800 & L826) that will fail silently under `script-src 'self'`.
   - **Fix**: Explicitly mandate replacing every `on*` attribute (`onscroll`, `oninput`, `onblur`, `onkeydown`, `onclick`) in static HTML and JS templates with `addEventListener` / delegated handlers.

4. **[Major] `tauri_plugin_single_instance` depends on Mini/Isla mode state missing from `OverlayState` and Rust commands** (`Lines 137, 143–144`)
   - **Evidence**: `OverlayState` tracks no `"main"` window mode, and `src-tauri/src/lib.rs:76–87` unconditionally calls `unminimize()`, `show()`, and `set_focus()`, stealing focus from active `"overlay"`.
   - **Fix**: Track `main_window_mode` / `is_compact_mode` in Rust state (updated by `set_widget_toolwindow`) and skip all `"main"` show/unminimize/center/focus calls when `overlay_visible == true`.

5. **[Major] `SHARED_BROWSER_ARGS` parity between `tauri.conf.json` and `lib.rs` is not enforced by a single source of truth** (`Lines 133, 136`)
   - **Evidence**: A Rust `&str` constant is not read by `tauri.conf.json`; the two copies can silently diverge and cause `HRESULT 0x8007139F`.
   - **Fix**: Derive `"overlay"`'s `additional_browser_args` from `app.config().app.windows` in `lib.rs` (or enforce an explicit startup/test assertion).

6. **[Major] Contradiction in `overlay.json` capabilities and missing cross-window command caller checks** (`Lines 147, 253`)
   - **Evidence**: Line 147 limits `overlay.json` to `core:event:allow-listen/unlisten`, while line 253 includes custom commands `overlay_ready` and `hide_routine_overlay`. Furthermore, app-level `#[tauri::command]` handlers are callable from any window unless gated by `window.label()`.
   - **Fix**: Reconcile `overlay.json` permissions and validate `window.label()` inside every Rust command.

7. **[Major] `stopOverlayAudio` fade-out conflicts with synchronous `try/finally` disposal before `hide_routine_overlay`** (`Lines 78, 196, 251`)
   - **Evidence**: Closing `AudioContext`/oscillators synchronously in `try/finally` before `hide_routine_overlay` aborts the exponential ramp immediately with an audio click.
   - **Fix**: Trigger the `~150–200 ms` gain ramp, call `hide_routine_overlay` immediately upon `dismissing`, and dispose the `AudioContext` (scoped by `generationId`) after the ramp timer completes.

8. **[Major] Scheduler startup lookback bug, `once` routine prewarm leak, and missing queue recovery** (`Lines 44, 72, 138, 142, 175–176, 249`)
   - **Evidence**: Evaluating `currentMinute - 1` when `nowWall - lastTickWall <= 120_000` can trigger a routine from before Apex launched; normal `once` firing must explicitly set `enabled = false`; `main` must re-invoke `syncOverlayPrewarm` on `routine:dismissed` (especially after `Probar` or the last `once` routine); and Rust must listen for `overlay` `Destroyed` to avoid wedging `pendingOverlayQueue`.
   - **Fix**: Clamp lookback to `>= appStartedAtMinute`, disable `once` on fire, re-sync pre-warm on `routine:dismissed`, and recover on `WindowEvent::Destroyed`.

9. **[Major] `prev_fg_hwnd` self-capture when `"overlay"` is already visible, and button focus trap on `Space`/`Enter`** (`Lines 141–142, 186, 188`)
   - **Evidence**: Calling `show_routine_overlay` while `"overlay"` is foreground captures `"overlay"`'s own HWND; clicking `Silenciar sonido` (`tabindex="-1"`) gives it focus so subsequent `Space`/`Enter` triggers a native button click.
   - **Fix**: Capture `prev_fg_hwnd` only when `!overlay_visible && fg_hwnd != overlay_hwnd`, and prevent button focus retention on `Silenciar sonido` / `Cerrar aviso` alongside `e.preventDefault()`.

10. **[Major] Multi-monitor DPI coordinate mismatch for Island positioning and underspecified `activeProjectId` / `weekly.days` schemas** (`Lines 153–155, 164`)
    - **Evidence**: Adding physical `monitor.position` to logical `islandX` (`src/index.html:1145–1158`) misplaces Island when `scaleFactor !== 1`; `state.activeProjectId` has no UI contract; `weekly.days` lacks `0..6` vs `1..7` definition.
    - **Fix**: Divide `monitor.position` by `monitor.scaleFactor` (or use `PhysicalPosition`), define `activeProjectId` with `sidebar.js` and `createNewDocument()`, and specify `weekly.days` (`0..6`, `Date.getDay()`).

11. **[Major] Undocumented contract divergence from `.agents/specs.md`** (`Lines 146, 153, 164`)
    - **Evidence**: `.agents/specs.md` mandates `isWidgetMode: true` startup and marks `default.json` `Intocable`, yet the spec changes both without documenting the `.agents/specs.md` update in the spec scope.
    - **Fix**: Document the `.agents/specs.md` contract update in the rollout/scope section.

12. **[Nit] `Alternatives Considered` uses `"Rejected by author:"` without linked issue/PR/discussion** (`Lines 206, 212, 218, 224, 230, 236, 242`)
    - **Fix**: Remove the `"Rejected by author: "` prefix and state technical rationale directly.

13. **[Nit] `DOMParser` SVG namespace handling, legacy `isWidgetMode` migration, and hardcoded version string** (`Lines 151–155, 161`)
    - **Fix**: Specify `createElementNS('http://www.w3.org/2000/svg', ...)` + `viewBox` casing in `sanitizer.js`, explicit `isWidgetMode -> windowMode` migration in `storage.js`, and aligning `"Apex v2.4"` / `"RAM activa: ~32.4 MB"` in `#settingsModal`.

---

## Part B: `egm-structural` Findings

1. **[Blocker] Missing Required Section: `Risks & Mitigations`** (`Absent in 1..277`)
   - **Fix**: Add `## Risks & Mitigations` (H2) covering failure modes, security, scalability, and complexity risks with concrete mitigations.

2. **[Major] Heading Hierarchy & Section-Grouping Violation (`### Additional Resources`, `### Future Improvements`)** (`Lines 246, 259, 261, 269`)
   - **Fix**: Promote lines 261 and 269 to `##` (H2), or wrap them under a parent `##` section after line 259.

3. **[Major] Non-Portable Local Filesystem Link (`file:///C:/Users/usuario/Downloads/...`)** (`Lines 14, 267`)
   - **Fix**: Check reference material into the repo (e.g. `docs/references/...`) or remove the `file:///` URI and ensure choreography details are self-contained.

4. **[Nit] Self-Referential Replacement Statement in `## Overview`** (`Line 11`)
   - **Fix**: Clarify updating the earlier revision of this draft or reference `../../concepts_brief.md` instead of claiming to replace its own path.

5. **[Nit] Inconsistent Horizontal Rule (`---`) Delimiters Across H2 Sections** (`Lines 7, 16–79, 80, 198, 244, 259, 276`)
   - **Fix**: Apply `---` consistently across H2 boundaries.

---

## Part C: `egm-style` Findings

1. **[Major] Subjective verb & uncalibrated memory figure (`Line 31`)**: Replace `"desperdicia ~35–60 MB de RAM"` with `"consume ~35–60 MB adicionales de memoria (rango estimado para un segundo proceso WebView2)"`.
2. **[Major] Marketing phrasing & numeric mismatch (`Lines 45, 141, 180`)**: Align `"vidrio claro esmerilado (~80–90% blanco + blur DWM cuando esté disponible)"` with `"fondo translúcido claro (rgba(255, 255, 255, 0.88) más blur DWM en Windows 11 22621+, con degradación sin blur en Windows 10)"`.
3. **[Major] Subjective audio adjective (`Line 194`)**: Replace `"cristalino"` with `"de frecuencias agudas"`.
4. **[Major] Uncalibrated `"0 MB"` claims (`Lines 212, 249`)**: Scope `"0 MB adicionales de segundo proceso WebView2"` rather than claiming 0 MB total overhead.
5. **[Major] Synonym redundancy & contradiction on `overlay.json` (`Line 253` vs `Line 147`)**: Reconcile `overlay.json` wording with section 2 (`core:event:allow-listen`, `core:event:allow-unlisten`, plus custom commands declared in schema).
6. **[Major] Bloated adverb & self-contradictory offline claim (`Line 254`)**: Replace `"estrictamente local ... sin red saliente salvo..."` with `"persistencia local en localStorage; sin telemetría ni tráfico de red saliente, excepto la descarga opcional de la fuente Inter desde Google Fonts (con fallback system-ui)"`.
7. **[Nit] Overview redundancy (`Line 11`)**, **`~600 ms` vs `600 ms` inconsistency (`Lines 14, 46, 206`)**, **label `"sin funcionamiento real"` (`Line 21`)**, **filler adverbs `"estrictamente"` / `"claramente"` / `"avanza suavemente"` (`Lines 36, 41, 78, 84`)**, **redundant `"CRUD completo"` (`Line 37`)**, **Anglicism `"compatible hacia atrás"` (`Line 42`)**, **`"generaciones viejas"` (`Line 142`)**, **`"esquemas inseguros"` (`Line 161`)**, **Spanglish `"edge cases"` (`Line 204`)**, **redundant `"Rejected by author:"` prefix (`Lines 206–242`)**, **filler `"de forma predecible"` (`Line 236`)**, and **non-portable `file:///` path (`Line 267`)**.
