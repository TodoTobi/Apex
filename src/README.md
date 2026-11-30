# src

## Overview
Bundler-free HTML5, CSS, and ES2022 frontend assets served as `frontendDist` for Apex Desktop across two windows (`src/index.html` for the workspace in `mini`/`studio`/`island` modes and `src/overlay.html` for on-demand fullscreen routine alerts). Organized strictly in 4 layers (`UI -> Application -> Domain -> Infrastructure`).

## Interface
- `src/index.html` — Declarative main window shell (no inline `<style>`, `<script>`, or `on*` handlers; `.apex-scrollbar` visible scrollbars).
- `src/styles/apex.css` — Main window stylesheet, `.apex-scrollbar`, day-chip states, and capsule transitions.
- `src/overlay.html` & `src/styles/overlay.css` — On-demand fullscreen translucent routine overlay shell and monochrome animations aligned to `Apex-Carga.jpg` (`APEX` header, stroke-animated `app-icon.svg` cloud + 3 concentric rings, `scheduledTime`, title/note, liquid-wave `Hold-to-Dismiss` capsule, UIPI hint, `Silenciar` / `Cerrar aviso`).
- Infrastructure (`src/js/`):
  - `src/js/infra-storage.js` — `STORAGE_KEY` (`'apex_workspace_v4'`), `loadState(defaults, storage)` (migrates `isWidgetMode -> windowMode`), `saveState(state, storage)` (returns `{ ok, error, isQuotaExceeded }`).
  - `src/js/infra-tauri.js` — `isTauriEnv()`, `windowControl()`, `getAvailableMonitors()`, `getCurrentMonitor()`, `getOuterPosition()`, `applyWindowGeometry()`, `setAlwaysOnTop()`, `setSkipTaskbar()`, `setWidgetToolwindow()`, `bindWindowMoved()`, `invokeShowOverlay()`, `invokeOverlayReady()`, `invokeOverlayPresented()`, `invokeHideOverlay()`, `listenRoutineTrigger()`, `listenRoutineDismissed()`, plus `<iframe src="overlay.html">` `postMessage` browser preview fallback.
- Domain (`src/js/`, pure JS with zero DOM/storage/Tauri imports):
  - `src/js/domain-workspace.js` — `createProject()`, `renameProject()`, `deleteProject()`, `moveDocumentToProject()`, `toggleProjectOpen()`, `formatCreationDate()`, `getUniqueDocumentTitle()`, and pure-JS allowlist `sanitizeDocumentHtml()`.
  - `src/js/domain-routines.js` — `validateRoutineInput()`, `formatScheduleSummary()`, `createRoutine()`, `updateRoutine()`, `deleteRoutine()`, `toggleRoutineEnabled()`, `disableExpiredOnceRoutines()`, `evaluateRoutinesTick()`, `premarkRoutineIfCurrentMinute()`, `formatMinuteKeyWithOffset()`, `createDismissFsm()`.
- Application (`src/js/`):
  - `src/js/app-controller.js` — Central state store (`initAppState`, `getState`, `isMiniMode`, `getActiveDoc`, `subscribe`, `onQuotaError`, `onWindowModeChange`, `persist`), window mode state machine (`transitionWindowMode`, `toggleWidgetMode`, `isValidWidgetPos`, `initWindowLifecycle`), workspace/routine actions, and scheduler/FIFO queue coordinator (`startScheduler`, `stopScheduler`, `evaluateRoutinesNow`, `triggerRoutineTest`, `handleOverlayDismissed`).
- Presentation (`src/js/`):
  - `src/js/ui-sidebar-modals.js` — `escapeHtml()`, `renderSidebar()` (`Docs`, `Proy.`, `Tareas`, `Archivados`), `applySettingsUI()`, `applyWindowModeClasses()`, `openDocContextMenu()`, `exportDocumentAsMarkdown()`, modals (`settingsModal`, `confirmDeleteModal`, `projectModal`, `routineModal`), `bindQuotaBanner()`, `isAnyModalOpen()`.
  - `src/js/ui-editor.js` — `selectNodeContents()`, `setCaretToEnd()`, `loadActiveDocument()`, `renderWidgetChecklist()`, `addTaskFromWidget()`, `execFormat()`, `applyBlockFormat()`, `insertDivider()`, `insertChecklistItem()`, `openCommentComposer()`, `closeCommentComposer()`, `commitComment()`, `focusComment()`, `updateGutterPositions()`, `renderCommentsUI()`, `bindEditorListeners()`.
  - `src/js/ui-main.js` — Entry point wiring global `data-action`/`data-window-action` delegation, `Ctrl+B`/`Ctrl+N`, `Escape`, and scheduler startup.
  - `src/js/overlay-audio.js` — `startOverlayAudio()`, `setOverlayMuted()`, `stopOverlayAudio()` (4-layer Web Audio API synth + async `generationId`-scoped fade-out disposal).
  - `src/js/overlay.js` — Overlay controller handling `overlay_ready`/`overlay_presented`, SVG/character animations, `rAF` Hold-to-Dismiss progress bar, `document.hasFocus()` UIPI hint, and `Silenciar`/`Cerrar aviso` controls.
- Unused legacy Tauri template files retained: `src/main.js`, `src/styles.css`; vendored runtime: `src/tailwind.js`.

## Invariants
- All `src/js/domain-*.js` modules contain zero imports from DOM, `localStorage`, or Tauri IPC and execute directly under `node --test tests/domain.test.mjs`.
- Zero inline `<script>`, `<style>`, or `on*` event attributes exist in `src/index.html`, `src/overlay.html`, or JS HTML templates, enforcing compatibility with `script-src 'self'` CSP.
- `state.documents` retains at least 1 document; `deleteProject()` moves documents to `projectId: null` (`Sin proyecto`).
- `overlay.html` starts at `opacity: 0` and only activates `body.overlay-active` + `invokeOverlayPresented(generationId)` inside `requestAnimationFrame`.

## Side Effects
- Reads/writes JSON state in `localStorage` (`apex_workspace_v4`) and surfaces `#quotaWarningBanner` on `QuotaExceededError`.
- Invokes Tauri IPC commands (`show_routine_overlay`, `overlay_ready`, `overlay_presented`, `hide_routine_overlay`, `set_widget_toolwindow`) and window geometry/monitor APIs.
- Plays synthesized audio via Web Audio API (`AudioContext`) in `overlay.html` and exports `.md` files via `Blob`.
- Requests external Google Fonts (`Inter`) with `system-ui` fallback.

## Verification
- Run: `Get-ChildItem src/js/*.js | ForEach-Object { node --check $_.FullName }`
- Run: `node --test tests/domain.test.mjs`
