import { loadState, saveState } from './infra-storage.js';
import {
  applyWindowGeometry,
  bindWindowMoved,
  getAutostartEnabled,
  getAvailableMonitors,
  getCurrentMonitor,
  getOuterPosition,
  invokeShowOverlay,
  isTauriEnv,
  listenRoutineDismissed,
  setAlwaysOnTop,
  setAutostartEnabled,
  setWidgetToolwindow
} from './infra-tauri.js';
import {
  createProject,
  deleteProject,
  formatCreationDate,
  getUniqueDocumentTitle,
  moveDocumentToProject,
  renameProject,
  sanitizeDocumentHtml,
  toggleProjectOpen
} from './domain-workspace.js';
import {
  createRoutine,
  deleteRoutine,
  disableExpiredOnceRoutines,
  evaluateRoutinesTick,
  toggleRoutineEnabled,
  updateRoutine
} from './domain-routines.js';
import {
  DEFAULT_CALENDAR_SETTINGS,
  DEFAULT_CALENDAR_TEMPLATES,
  createCalendarBlock,
  deleteCalendarBlock,
  evaluateCalendarRemindersTick,
  getDemoCalendarBlocks,
  moveCalendarBlock,
  normalizeCalendarSettings,
  resizeCalendarBlock,
  unlinkDocFromCalendarBlocks,
  unlinkProjectFromCalendarBlocks,
  updateCalendarBlock
} from './domain-calendar.js';

const DEFAULT_STATE = {
  windowMode: 'mini',
  lastNonIslandMode: 'mini',
  settings: {
    hasBackdrop: false,
    alwaysOnTop: false,
    autostart: false,
    fontScale: 'normal',
    overlaySoundEnabled: true,
    overlayVolume: 0.7,
    calendar: { ...DEFAULT_CALENDAR_SETTINGS }
  },
  activeTab: 'docs',
  activeDocId: 'doc-1',
  activeProjectId: null,
  contextDocId: null,
  widgetPosition: null,
  projects: [
    { id: 'proj-1', name: 'Objetivos Clave', open: true },
    { id: 'proj-2', name: 'Arquitectura', open: true }
  ],
  routines: [],
  calendarBlocks: [],
  calendarTemplates: structuredClone(DEFAULT_CALENDAR_TEMPLATES),
  documents: [
    {
      id: 'doc-1',
      title: 'Prioridades de Hoy',
      createdAt: 'Creado el 22 de octubre de 2026',
      projectId: 'proj-1',
      archived: false,
      comments: [],
      content: `
        <h2>Objetivos y Enfoque</h2>
        <p>Espacio libre para notas de pensamiento crítico o checklist operativa.</p>
        <div class="checklist-row flex items-center gap-3 my-2">
          <button contenteditable="false" class="w-4 h-4 rounded-full border border-neutral-400 flex items-center justify-center transition-all select-none flex-shrink-0"></button>
          <span class="flex-1 text-[15px] text-neutral-800 outline-none">Definir especificación de la interfaz limpia</span>
        </div>
        <div class="checklist-row flex items-center gap-3 my-2">
          <button contenteditable="false" class="w-4 h-4 rounded-full border border-neutral-400 flex items-center justify-center transition-all select-none flex-shrink-0"></button>
          <span class="flex-1 text-[15px] text-neutral-800 outline-none">Probar el nuevo fondo blanco desde Ajustes</span>
        </div>
        <div class="checklist-row flex items-center gap-3 my-2">
          <button contenteditable="false" class="w-4 h-4 rounded-full border border-neutral-400 flex items-center justify-center transition-all select-none flex-shrink-0"></button>
          <span class="flex-1 text-[15px] text-neutral-800 outline-none">Ubicar el Modo Widget en el centro del escritorio</span>
        </div>
      `
    },
    {
      id: 'doc-2',
      title: 'Rendimiento y Tauri',
      createdAt: 'Creado el 20 de octubre de 2026',
      projectId: 'proj-2',
      archived: false,
      comments: [],
      content: '<p>Documentación de empaquetado binario ligero.</p>'
    }
  ]
};

let state = structuredClone(DEFAULT_STATE);
const listeners = new Set();
const quotaListeners = new Set();
const modeListeners = new Set();

let movedUnlisten = null;
let isTransitioningWindowMode = false;
let schedulerInterval = null;
let visibilityBound = false;
let lastTickWall = Date.now();
let appStartedAtMinute = 0;
let overlayActive = false;
const pendingOverlayQueue = [];
const MAX_CALENDAR_UNDO = 35;
let calendarUndoStack = [];

function pushCalendarUndo() {
  calendarUndoStack.push(structuredClone(state.calendarBlocks || []));
  if (calendarUndoStack.length > MAX_CALENDAR_UNDO) {
    calendarUndoStack.shift();
  }
}

function getMinuteFloor(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), 0, 0).getTime();
}

export function getState() {
  return state;
}

export function isMiniMode() {
  return state.windowMode === 'mini';
}

export function getActiveDoc() {
  return state.documents.find((d) => d.id === state.activeDocId) || state.documents[0] || null;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function onQuotaError(listener) {
  quotaListeners.add(listener);
  return () => quotaListeners.delete(listener);
}

export function onWindowModeChange(listener) {
  modeListeners.add(listener);
  return () => modeListeners.delete(listener);
}

export function notify(reason = 'state') {
  for (const fn of listeners) fn(state, reason);
}

export function persist() {
  const res = saveState(state);
  if (!res.ok) {
    for (const fn of quotaListeners) fn(res);
  }
  return res;
}

export function initAppState() {
  const nowWall = Date.now();
  appStartedAtMinute = getMinuteFloor(nowWall);
  lastTickWall = nowWall;

  state = loadState(DEFAULT_STATE);
  state.documents = state.documents.map((doc) => ({
    ...doc,
    content: sanitizeDocumentHtml(doc.content || '')
  }));
  state.routines = disableExpiredOnceRoutines(state.routines, nowWall);
  state.settings.calendar = normalizeCalendarSettings(state.settings?.calendar);
  state.calendarBlocks = Array.isArray(state.calendarBlocks) ? state.calendarBlocks : [];
  state.calendarTemplates = Array.isArray(state.calendarTemplates) && state.calendarTemplates.length > 0
    ? state.calendarTemplates
    : structuredClone(DEFAULT_CALENDAR_TEMPLATES);
  calendarUndoStack = [];
  if (!getActiveDoc() && state.documents.length > 0) {
    state.activeDocId = state.documents[0].id;
  }
  persist();
}

// --- Window geometry & multi-monitor validation ---

export function isValidWidgetPos(pos, monitors = []) {
  if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') return false;
  const miniWidth = 390;
  const miniHeight = 470;
  const minOverlapW = 80;
  const minOverlapH = 40;

  if (Array.isArray(monitors) && monitors.length > 0) {
    return monitors.some((m) => {
      const mx = m.position?.x ?? 0;
      const my = m.position?.y ?? 0;
      const mw = m.size?.width ?? 1920;
      const mh = m.size?.height ?? 1080;
      const overlapX = Math.min(pos.x + miniWidth, mx + mw) - Math.max(pos.x, mx);
      const overlapY = Math.min(pos.y + miniHeight, my + mh) - Math.max(pos.y, my);
      return overlapX >= minOverlapW && overlapY >= minOverlapH;
    });
  }

  const dpr = window.devicePixelRatio || 1;
  const maxX = (window.screen?.width || 1920) * dpr - minOverlapW;
  const maxY = (window.screen?.height || 1080) * dpr - minOverlapH;
  return pos.x > -miniWidth + minOverlapW && pos.y > -miniHeight + minOverlapH && pos.x < maxX && pos.y < maxY;
}

export async function transitionWindowMode(targetMode) {
  const prev = state.windowMode || 'mini';
  if (prev !== 'island') {
    state.lastNonIslandMode = prev;
  }

  if (prev === 'mini' && targetMode !== 'mini' && isTauriEnv()) {
    const pos = await getOuterPosition();
    const monitors = await getAvailableMonitors();
    if (pos && isValidWidgetPos({ x: pos.x, y: pos.y }, monitors)) {
      state.widgetPosition = { x: pos.x, y: pos.y };
    }
  }

  state.windowMode = targetMode;
  persist();

  for (const fn of modeListeners) fn(targetMode, state);

  isTransitioningWindowMode = true;
  try {
    await setWidgetToolwindow(targetMode !== 'studio');

    if (targetMode === 'island') {
      const monitor = await getCurrentMonitor();
      const scale = monitor?.scaleFactor || 1;
      const monWidth = monitor?.size?.width ? Math.round(monitor.size.width / scale) : (window.screen?.width || 1920);
      const monX = monitor?.position?.x ? Math.round(monitor.position.x / scale) : 0;
      const monY = monitor?.position?.y ? Math.round(monitor.position.y / scale) : 0;

      await applyWindowGeometry({
        alwaysOnTop: true,
        skipTaskbar: true,
        logicalSize: { width: 210, height: 80 },
        logicalPosition: { x: monX + Math.round((monWidth / 2) + 110), y: monY + 18 }
      });
    } else if (targetMode === 'mini') {
      const monitors = await getAvailableMonitors();
      const hasValidPos = isValidWidgetPos(state.widgetPosition, monitors);
      await applyWindowGeometry({
        alwaysOnTop: Boolean(state.settings.alwaysOnTop),
        skipTaskbar: true,
        logicalSize: { width: 390, height: 470 },
        physicalPosition: hasValidPos ? state.widgetPosition : null,
        center: !hasValidPos
      });
    } else {
      await applyWindowGeometry({
        alwaysOnTop: Boolean(state.settings.alwaysOnTop),
        skipTaskbar: false,
        logicalSize: { width: 1180, height: 780 },
        center: true
      });
    }
  } finally {
    setTimeout(() => {
      isTransitioningWindowMode = false;
    }, 150);
  }
}

export async function toggleWidgetMode() {
  const next = state.windowMode === 'studio' ? 'mini' : 'studio';
  await transitionWindowMode(next);
}

export async function toggleSetting(key) {
  const nextValue = !state.settings[key];
  state.settings[key] = nextValue;
  persist();
  notify('settings');
  if (key === 'alwaysOnTop' && state.windowMode !== 'island') {
    await setAlwaysOnTop(Boolean(state.settings.alwaysOnTop));
  } else if (key === 'autostart') {
    const applied = await setAutostartEnabled(nextValue);
    if (applied !== null && applied !== state.settings.autostart) {
      state.settings.autostart = applied;
      persist();
      notify('settings');
    }
  }
}

export function setFontScale(scale) {
  state.settings.fontScale = scale;
  persist();
  notify('settings');
}

export function setOverlayVolume(volume) {
  const num = Number(volume);
  if (Number.isNaN(num)) return;
  state.settings.overlayVolume = Math.max(0, Math.min(1, num));
  persist();
  notify('settings');
}

export async function initWindowLifecycle() {
  await transitionWindowMode(state.windowMode || 'mini');

  if (isTauriEnv()) {
    const osAutostart = await getAutostartEnabled();
    if (osAutostart !== null && osAutostart !== Boolean(state.settings.autostart)) {
      state.settings.autostart = osAutostart;
      persist();
      notify('settings');
    }
  }

  if (!movedUnlisten && isTauriEnv()) {
    movedUnlisten = await bindWindowMoved(async ({ payload }) => {
      if (isTransitioningWindowMode || state.windowMode !== 'mini' || !payload) return;
      const monitors = await getAvailableMonitors();
      if (isValidWidgetPos({ x: payload.x, y: payload.y }, monitors)) {
        state.widgetPosition = { x: payload.x, y: payload.y };
        persist();
      }
    });
  }

  if (!isTauriEnv() && !movedUnlisten) {
    let attempts = 0;
    const retryTimer = setInterval(async () => {
      attempts += 1;
      if (isTauriEnv()) {
        clearInterval(retryTimer);
        await initWindowLifecycle();
      } else if (attempts >= 15) {
        clearInterval(retryTimer);
      }
    }, 120);
  }
}

// --- Workspace & Routine mutations ---

export function switchTab(tab) {
  state.activeTab = tab;
  persist();
  notify('sidebar');
}

export function setActiveProject(projectId) {
  state.activeProjectId = projectId;
  persist();
  notify('sidebar');
}

export function selectDocument(docId) {
  state.activeDocId = docId;
  if (state.activeTab === 'calendar') {
    state.activeTab = 'docs';
  }
  persist();
  notify('document');
  notify('sidebar');
}

export function createNewDocumentAction() {
  const uniqueTitle = getUniqueDocumentTitle(state.documents, 'Hoja en blanco');
  const assignedProject = state.activeTab === 'projects' ? (state.activeProjectId ?? null) : null;
  const newDoc = {
    id: 'doc-' + Date.now(),
    title: uniqueTitle,
    createdAt: formatCreationDate(new Date()),
    projectId: assignedProject,
    archived: false,
    comments: [],
    content: `
      <h2>Objetivos del documento</h2>
      <div class="checklist-row flex items-center gap-3 my-2">
        <button contenteditable="false" class="w-4 h-4 rounded-full border border-neutral-400 flex items-center justify-center transition-all select-none flex-shrink-0"></button>
        <span class="flex-1 text-[15px] text-neutral-800 outline-none">Primera tarea pendiente</span>
      </div>
    `
  };
  state.documents.unshift(newDoc);
  state.activeDocId = newDoc.id;
  if (state.activeTab === 'archived' || state.activeTab === 'tasks' || state.activeTab === 'calendar') {
    state.activeTab = 'docs';
  }
  persist();
  notify('document');
  notify('sidebar');
  return newDoc;
}

export function updateActiveDocTitle(title, enforceUnique = false) {
  const doc = getActiveDoc();
  if (!doc) return null;
  if (enforceUnique) {
    const clean = (title || 'Sin título').trim() || 'Sin título';
    doc.title = getUniqueDocumentTitle(state.documents, clean, doc.id);
  } else {
    doc.title = title;
  }
  persist();
  notify('sidebar');
  return doc.title;
}

export function updateActiveDocContent(rawHtml) {
  const doc = getActiveDoc();
  if (!doc) return;
  doc.content = sanitizeDocumentHtml(rawHtml);
  persist();
}

export function toggleArchiveDocAction(docId) {
  const doc = state.documents.find((d) => d.id === docId);
  if (!doc) return;
  doc.archived = !doc.archived;
  persist();
  notify('sidebar');
}

export function deleteDocumentAction(docId) {
  if (state.documents.length <= 1) return false;
  state.documents = state.documents.filter((d) => d.id !== docId);
  state = unlinkDocFromCalendarBlocks(state, docId);
  if (state.activeDocId === docId) {
    state.activeDocId = state.documents[0].id;
    notify('document');
  }
  persist();
  notify('sidebar');
  notify('calendar');
  return true;
}

export function createProjectAction(name) {
  const res = createProject(state, name);
  if (res.error) return res;
  state = res.state;
  persist();
  notify('sidebar');
  return res;
}

export function renameProjectAction(projectId, newName) {
  const res = renameProject(state, projectId, newName);
  if (res.error) return res;
  state = res.state;
  persist();
  notify('sidebar');
  return res;
}

export function deleteProjectAction(projectId) {
  state = unlinkProjectFromCalendarBlocks(deleteProject(state, projectId), projectId);
  persist();
  notify('sidebar');
  notify('calendar');
}

export function moveDocumentToProjectAction(docId, projectId) {
  state = moveDocumentToProject(state, docId, projectId);
  persist();
  notify('sidebar');
}

export function toggleProjectOpenAction(projectId) {
  state = toggleProjectOpen(state, projectId);
  persist();
  notify('sidebar');
}

export function createRoutineAction(input) {
  const res = createRoutine(state, input, Date.now());
  if (res.error) return res;
  state = res.state;
  persist();
  notify('sidebar');
  notify('calendar');
  return res;
}

export function updateRoutineAction(routineId, patch) {
  const res = updateRoutine(state, routineId, patch, Date.now());
  if (res.error) return res;
  state = res.state;
  persist();
  notify('sidebar');
  notify('calendar');
  return res;
}

export function deleteRoutineAction(routineId) {
  state = deleteRoutine(state, routineId);
  persist();
  notify('sidebar');
  notify('calendar');
}

export function toggleRoutineEnabledAction(routineId) {
  state = toggleRoutineEnabled(state, routineId, Date.now());
  persist();
  notify('sidebar');
  notify('calendar');
}

// --- Calendar state & actions ---

export function isCalendarActive() {
  return state.activeTab === 'calendar';
}

export function canUndoCalendar() {
  return calendarUndoStack.length > 0;
}

export function updateCalendarSetting(key, value) {
  const current = normalizeCalendarSettings(state.settings?.calendar);
  state.settings.calendar = normalizeCalendarSettings({ ...current, [key]: value });
  persist();
  notify('settings');
  notify('calendar');
}

export function createCalendarBlockAction(input) {
  const res = createCalendarBlock(state, input, Date.now());
  if (res.error) return res;
  pushCalendarUndo();
  state = res.state;
  persist();
  notify('calendar');
  notify('sidebar');
  return res;
}

export function updateCalendarBlockAction(blockId, patch) {
  const res = updateCalendarBlock(state, blockId, patch, Date.now());
  if (res.error) return res;
  pushCalendarUndo();
  state = res.state;
  persist();
  notify('calendar');
  notify('sidebar');
  return res;
}

export function moveCalendarBlockAction(blockId, target) {
  const res = moveCalendarBlock(state, blockId, target, Date.now());
  if (res.error) return res;
  pushCalendarUndo();
  state = res.state;
  persist();
  notify('calendar');
  notify('sidebar');
  return res;
}

export function resizeCalendarBlockAction(blockId, newEnd) {
  const res = resizeCalendarBlock(state, blockId, newEnd, 15, Date.now());
  if (res.error) return res;
  pushCalendarUndo();
  state = res.state;
  persist();
  notify('calendar');
  notify('sidebar');
  return res;
}

export function deleteCalendarBlockAction(blockId) {
  const exists = (state.calendarBlocks || []).some((b) => b.id === blockId);
  if (!exists) return false;
  pushCalendarUndo();
  state = deleteCalendarBlock(state, blockId);
  persist();
  notify('calendar');
  notify('sidebar');
  return true;
}

export function undoCalendarAction() {
  if (calendarUndoStack.length === 0) return false;
  state = {
    ...state,
    calendarBlocks: calendarUndoStack.pop()
  };
  persist();
  notify('calendar');
  notify('sidebar');
  return true;
}

export function restoreDemoCalendarBlocksAction() {
  pushCalendarUndo();
  state = {
    ...state,
    calendarBlocks: getDemoCalendarBlocks(new Date())
  };
  persist();
  notify('calendar');
  notify('sidebar');
}

export function openLinkedDocument(docId) {
  const doc = (state.documents || []).find((d) => d.id === docId);
  if (!doc) return false;
  state.activeDocId = doc.id;
  state.activeTab = doc.archived ? 'archived' : 'docs';
  persist();
  notify('document');
  notify('sidebar');
  return true;
}

export function openLinkedProject(projectId) {
  const proj = (state.projects || []).find((p) => p.id === projectId);
  if (!proj) return false;
  state = {
    ...state,
    activeProjectId: proj.id,
    activeTab: 'projects',
    projects: (state.projects || []).map((p) => (p.id === proj.id ? { ...p, open: true } : p))
  };
  persist();
  notify('sidebar');
  return true;
}

// --- Scheduler & FIFO Queue Coordinator ---

function buildOverlayPayload(item, scheduledTime, firedAt, isPreview, source = 'routine') {
  return {
    id: item.id,
    title: item.title,
    note: item.note || '',
    scheduledTime,
    firedAt,
    soundEnabled: Boolean(state.settings.overlaySoundEnabled),
    volume: typeof state.settings.overlayVolume === 'number' ? state.settings.overlayVolume : 0.7,
    isPreview: Boolean(isPreview),
    source
  };
}

function pruneQueue() {
  for (let idx = pendingOverlayQueue.length - 1; idx >= 0; idx -= 1) {
    const entry = pendingOverlayQueue[idx];
    if (entry.isPreview) continue;
    if (entry.source === 'calendar') {
      const latest = (state.calendarBlocks || []).find((b) => b.id === entry.id);
      if (!latest || !latest.remind) {
        pendingOverlayQueue.splice(idx, 1);
      }
      continue;
    }
    const latest = state.routines.find((r) => r.id === entry.id);
    if (!latest || (!latest.enabled && latest.schedule?.kind === 'weekly')) {
      pendingOverlayQueue.splice(idx, 1);
    }
  }
}

async function flushOverlayQueue() {
  if (overlayActive) return;
  pruneQueue();
  const next = pendingOverlayQueue.shift();
  if (!next) return;

  overlayActive = true;
  let timerId = null;
  const { source: _source, ...ipcPayload } = next;
  try {
    await Promise.race([
      invokeShowOverlay(ipcPayload),
      new Promise((_, reject) => {
        timerId = setTimeout(() => reject(new Error('show_routine_overlay IPC timeout')), 5000);
      })
    ]);
  } catch (err) {
    console.error('Failed to show routine overlay:', err);
    overlayActive = false;
    setTimeout(flushOverlayQueue, 50);
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
}

export function evaluateRoutinesNow(nowWall = Date.now()) {
  const prevTickWall = lastTickWall;
  const { dueRoutines, updatedRoutines } = evaluateRoutinesTick({
    routines: state.routines,
    nowWall,
    lastTickWall: prevTickWall,
    appStartedAtMinute
  });
  const { dueBlocks, updatedBlocks } = evaluateCalendarRemindersTick({
    blocks: state.calendarBlocks,
    nowWall,
    lastTickWall: prevTickWall,
    appStartedAtMinute
  });
  lastTickWall = nowWall;

  const routinesChanged = JSON.stringify(updatedRoutines) !== JSON.stringify(state.routines);
  const blocksChanged = JSON.stringify(updatedBlocks) !== JSON.stringify(state.calendarBlocks);

  if (routinesChanged) state.routines = updatedRoutines;
  if (blocksChanged) state.calendarBlocks = updatedBlocks;

  if (routinesChanged || blocksChanged) {
    persist();
    if (routinesChanged) notify('sidebar');
    if (blocksChanged) notify('calendar');
  }

  for (const due of dueRoutines) {
    pendingOverlayQueue.push(
      buildOverlayPayload(due.routine, due.scheduledTime, due.firedAt, false, 'routine')
    );
  }

  for (const due of dueBlocks) {
    const title = `${due.block.emoji ? due.block.emoji + ' ' : ''}${due.block.title}`;
    pendingOverlayQueue.push(
      buildOverlayPayload({ ...due.block, title }, due.scheduledTime, due.firedAt, false, 'calendar')
    );
  }

  if (dueRoutines.length > 0 || dueBlocks.length > 0) {
    void flushOverlayQueue();
  }
}

export function triggerRoutineTest(routineId) {
  const routine = state.routines.find((r) => r.id === routineId);
  if (!routine) return;
  pendingOverlayQueue.push(
    buildOverlayPayload(routine, routine.time, new Date().toISOString(), true)
  );
  void flushOverlayQueue();
}

export function handleOverlayDismissed() {
  overlayActive = false;
  void flushOverlayQueue();
}

export async function startScheduler() {
  await listenRoutineDismissed(() => {
    handleOverlayDismissed();
  });

  if (!schedulerInterval) {
    schedulerInterval = setInterval(() => {
      evaluateRoutinesNow(Date.now());
    }, 1000);
  }

  if (!visibilityBound) {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        evaluateRoutinesNow(Date.now());
      }
    });
  }
}

export function stopScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
}
