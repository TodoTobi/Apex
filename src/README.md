# src

## Overview
Bundler-free HTML5, CSS, and ES2022 frontend assets served as `frontendDist` for Apex Desktop across two windows (`src/index.html` for the workspace in `mini`/`studio`/`island` modes and `src/overlay.html` for on-demand fullscreen routine alerts). Organized strictly in 4 layers (`UI -> Application -> Domain -> Infrastructure`).

## Interface
- `src/index.html` — Declarative main window shell (no inline `<style>`, `<script>`, or `on*` handlers; `.apex-scrollbar` visible scrollbars, `#calendarView`, `#calendarDockControls`, `#calendarBlockModal`, `#settingsModal` with `General`/`Agenda` tabs, and `#widgetCalendarPill`).
- `src/styles/apex.css` — Main window stylesheet, `.apex-scrollbar`, day-chip states, and capsule transitions.
- `src/styles/calendar.css` — 3D rubber block styles, week lanes, month tiles, routine projection blocks, link chips, and `#calToast`.
- `src/overlay.html` & `src/styles/overlay.css` — On-demand fullscreen translucent routine overlay shell and monochrome animations aligned to `Apex-Carga.jpg` (`APEX` header, stroke-animated `app-icon.svg` cloud + 3 concentric rings, `scheduledTime`, title/note, liquid-wave `Hold-to-Dismiss` capsule, UIPI hint, `Silenciar` / `Cerrar aviso`).
- Infrastructure (`src/js/`):
  - `src/js/infra-storage.js` — `STORAGE_KEY` (`'apex_workspace_v4'`), `loadState(defaults, storage)` (migrates `isWidgetMode -> windowMode` and hydrates `calendarBlocks`, `calendarTemplates`, `settings.calendar`), `saveState(state, storage)` (returns `{ ok, error, isQuotaExceeded }`).
  - `src/js/infra-tauri.js` — `isTauriEnv()`, `windowControl()`, `getAvailableMonitors()`, `getCurrentMonitor()`, `getOuterPosition()`, `applyWindowGeometry()`, `setAlwaysOnTop()`, `setSkipTaskbar()`, `setWidgetToolwindow()`, `bindWindowMoved()`, `invokeShowOverlay()`, `invokeOverlayReady()`, `invokeOverlayPresented()`, `invokeHideOverlay()`, `listenRoutineTrigger()`, `listenRoutineDismissed()`, plus `<iframe src="overlay.html">` `postMessage` browser preview fallback.
- Domain (`src/js/`, pure JS with zero DOM/storage/Tauri imports):
  - `src/js/domain-workspace.js` — `createProject()`, `renameProject()`, `deleteProject()`, `moveDocumentToProject()`, `toggleProjectOpen()`, `formatCreationDate()`, `getUniqueDocumentTitle()`, and pure-JS allowlist `sanitizeDocumentHtml()`.
  - `src/js/domain-routines.js` — `validateRoutineInput()`, `formatScheduleSummary()`, `createRoutine()`, `updateRoutine()`, `deleteRoutine()`, `toggleRoutineEnabled()`, `disableExpiredOnceRoutines()`, `evaluateRoutinesTick()`, `premarkRoutineIfCurrentMinute()`, `formatMinuteKeyWithOffset()`, `createDismissFsm()`.
  - `src/js/domain-calendar.js` — `BLOCK_COLORS`, `DEFAULT_CALENDAR_SETTINGS`, `DEFAULT_CALENDAR_TEMPLATES`, `validateCalendarBlockInput()`, `createCalendarBlock()`, `updateCalendarBlock()`, `moveCalendarBlock()`, `resizeCalendarBlock()`, `deleteCalendarBlock()`, `unlinkProjectFromCalendarBlocks()`, `unlinkDocFromCalendarBlocks()`, `computeOverlapLayout()`, `projectRoutinesToDates()`, `evaluateCalendarRemindersTick()`, `getActiveOrNextBlockToday()`, `normalizeCalendarSettings()`.
- Application (`src/js/`):
  - `src/js/app-controller.js` — Central state store (`initAppState`, `getState`, `isMiniMode`, `isCalendarActive`, `getActiveDoc`, `subscribe`, `onQuotaError`, `onWindowModeChange`, `persist`), window mode state machine (`transitionWindowMode`, `toggleWidgetMode`, `isValidWidgetPos`, `initWindowLifecycle`), workspace/routine/calendar actions (with 35-step in-memory undo and `openLinkedDocument`/`openLinkedProject`), and unified scheduler/FIFO queue coordinator (`startScheduler`, `stopScheduler`, `evaluateRoutinesNow`, `triggerRoutineTest`, `handleOverlayDismissed`).
- Presentation (`src/js/`):
  - `src/js/ui-sidebar-modals.js` — `escapeHtml()`, `renderSidebar()` (`Docs` with `Archivados` footer, `Proy.`, `Tareas`, `Agenda`), `syncStudioCanvasVisibility()`, `applySettingsUI()`, `applyWindowModeClasses()`, `openDocContextMenu()`, `exportDocumentAsMarkdown()`, modals (`settingsModal` with `General`/`Agenda`, `confirmDeleteModal`, `projectModal`, `routineModal`), `bindQuotaBanner()`, `isAnyModalOpen()`.
  - `src/js/ui-calendar.js` — Week/Month calendar views, contextual sidebar tabs (`Plantillas`, `Hoy`, `Resumen`), 60fps pointer gesture engine (block drag, bottom resize, lane paint, template drag, month drag) with `AbortController` cleanup, projected routines, project/doc link chips, and `#calendarBlockModal`.
  - `src/js/ui-calendar-feedback.js` — `playCalendarSound()` (Web Audio API tactile synth) and `spawnCalendarSparks()` particle burst.
  - `src/js/ui-editor.js` — `selectNodeContents()`, `setCaretToEnd()`, `loadActiveDocument()`, `renderWidgetCalendarPill()`, `renderWidgetChecklist()`, `addTaskFromWidget()`, `execFormat()`, `applyBlockFormat()`, `insertDivider()`, `insertChecklistItem()`, `openCommentComposer()`, `closeCommentComposer()`, `commitComment()`, `focusComment()`, `updateGutterPositions()`, `renderCommentsUI()`, `bindEditorListeners()`.
  - `src/js/ui-main.js` — Entry point wiring global `data-action`/`data-window-action` delegation, contextual `Ctrl+N`, `Ctrl+B`, `Ctrl+Z`/`Delete` in Agenda, `Escape`, and scheduler startup.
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
