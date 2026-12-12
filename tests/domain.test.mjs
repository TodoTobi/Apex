import test from 'node:test';
import assert from 'node:assert/strict';

import { STORAGE_KEY, loadState, saveState } from '../src/js/infra-storage.js';
import {
  createProject,
  deleteProject,
  getUniqueDocumentTitle,
  moveDocumentToProject,
  renameProject,
  sanitizeDocumentHtml
} from '../src/js/domain-workspace.js';
import {
  createDismissFsm,
  createRoutine,
  disableExpiredOnceRoutines,
  evaluateRoutinesTick,
  formatMinuteKeyWithOffset,
  formatScheduleSummary,
  premarkRoutineIfCurrentMinute,
  validateRoutineInput
} from '../src/js/domain-routines.js';
import {
  DEFAULT_CALENDAR_SETTINGS,
  DEFAULT_CALENDAR_TEMPLATES,
  clampBlockRange,
  computeOverlapLayout,
  createCalendarBlock,
  deleteCalendarBlock,
  evaluateCalendarRemindersTick,
  getActiveOrNextBlockToday,
  getMonthGridDates,
  getWeekDates,
  minsToTime,
  moveCalendarBlock,
  normalizeCalendarSettings,
  projectRoutinesToDates,
  resizeCalendarBlock,
  snapMinutes,
  timeToMins,
  unlinkDocFromCalendarBlocks,
  unlinkProjectFromCalendarBlocks,
  updateCalendarBlock,
  validateCalendarBlockInput
} from '../src/js/domain-calendar.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v))
  };
}

const BASE_DEFAULTS = {
  windowMode: 'mini',
  lastNonIslandMode: 'mini',
  settings: {
    hasBackdrop: false,
    alwaysOnTop: false,
    fontScale: 'normal',
    overlaySoundEnabled: true,
    overlayVolume: 0.7
  },
  activeTab: 'docs',
  activeDocId: 'doc-1',
  activeProjectId: null,
  projects: [{ id: 'proj-1', name: 'Objetivos Clave', open: true }],
  routines: [],
  documents: [{ id: 'doc-1', title: 'Doc 1', projectId: 'proj-1', archived: false, content: '<p>Hola</p>' }]
};

test('infra-storage migrates legacy isWidgetMode -> windowMode and preserves docs/projects', () => {
  const legacyPayload = {
    isWidgetMode: false,
    activeDocId: 'doc-9',
    projects: [{ id: 'p-1', name: 'Facultad', open: true }],
    documents: [{ id: 'doc-9', title: 'Apuntes', projectId: 'p-1', archived: false, content: '<p>Texto</p>' }],
    settings: { hasBackdrop: true }
  };
  const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(legacyPayload) });
  const loaded = loadState(BASE_DEFAULTS, storage);

  assert.equal(loaded.windowMode, 'studio');
  assert.equal('isWidgetMode' in loaded, false);
  assert.equal(loaded.projects[0].name, 'Facultad');
  assert.equal(loaded.documents[0].title, 'Apuntes');
  assert.equal(loaded.settings.hasBackdrop, true);
  assert.equal(loaded.settings.overlaySoundEnabled, true);
  assert.deepEqual(loaded.routines, []);
});

test('infra-storage reports QuotaExceededError cleanly without throwing', () => {
  const failingStorage = {
    getItem: () => null,
    setItem: () => {
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    }
  };
  const res = saveState(BASE_DEFAULTS, failingStorage);
  assert.equal(res.ok, false);
  assert.equal(res.isQuotaExceeded, true);
});

test('domain-workspace projects CRUD preserves docs under Sin proyecto and resets activeProjectId', () => {
  let state = {
    ...structuredClone(BASE_DEFAULTS),
    activeProjectId: 'proj-1'
  };

  const created = createProject(state, 'Facultad', 'proj-fac');
  assert.equal(created.error, null);
  state = created.state;
  assert.equal(state.activeProjectId, 'proj-fac');

  state = moveDocumentToProject(state, 'doc-1', 'proj-fac');
  assert.equal(state.documents[0].projectId, 'proj-fac');

  const renamed = renameProject(state, 'proj-fac', 'Universidad');
  assert.equal(renamed.error, null);
  state = renamed.state;
  assert.equal(state.projects.find((p) => p.id === 'proj-fac')?.name, 'Universidad');

  state = deleteProject(state, 'proj-fac');
  assert.equal(state.projects.some((p) => p.id === 'proj-fac'), false);
  assert.equal(state.documents[0].projectId, null);
  assert.equal(state.activeProjectId, null);

  assert.equal(getUniqueDocumentTitle([{ id: 'd1', title: 'Nota' }], 'nota'), 'nota (2)');
});

test('domain-workspace sanitizeDocumentHtml strips XSS/Tailwind overlays while keeping checklists, SVG viewBox, and comments', () => {
  const dirty = `
    <script>alert(1)</script>
    <div class="fixed inset-0 z-50 bg-black checklist-row flex" onclick="steal()">
      <button contenteditable="false" onclick="toggleCheck(this)" class="w-4 h-4 bg-neutral-950 rounded-full">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
      </button>
      <span class="flex-1 line-through text-neutral-400">Listo</span>
    </div>
    <p><span class="comment-highlight" data-comment-id="c-123" onmouseover="x()">Nota</span></p>
  `;
  const clean = sanitizeDocumentHtml(dirty);

  assert.equal(clean.includes('<script>'), false);
  assert.equal(clean.includes('alert(1)'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('onmouseover'), false);
  assert.equal(clean.includes('fixed'), false);
  assert.equal(clean.includes('inset-0'), false);
  assert.equal(clean.includes('z-50'), false);
  assert.equal(clean.includes('checklist-row flex'), true);
  assert.equal(clean.includes('contenteditable="false"'), true);
  assert.equal(clean.includes('viewBox="0 0 24 24"'), true);
  assert.equal(clean.includes('data-comment-id="c-123"'), true);
});

test('domain-routines validates weekly 0..6 and rejects past same-day once routines', () => {
  const now = new Date(2026, 10, 29, 13, 10, 0, 0).getTime(); // 2026-11-29 13:10 (Sunday=0)

  const badOnce = validateRoutineInput({
    title: 'Dibujo',
    note: '',
    time: '13:05',
    schedule: { kind: 'once', date: '2026-11-29' }
  }, now);
  assert.equal(badOnce.valid, false);

  const okOnce = validateRoutineInput({
    title: 'Dibujo',
    note: 'Lámina 4',
    time: '13:15',
    schedule: { kind: 'once', date: '2026-11-29' }
  }, now);
  assert.equal(okOnce.valid, true);

  assert.equal(formatScheduleSummary({ kind: 'weekly', days: [1, 2, 3, 4, 5] }), 'Lun a Vie');
  assert.equal(formatScheduleSummary({ kind: 'weekly', days: [0, 1] }), 'L D');
});

test('domain-routines scheduler clamps startup lookback, skips >120s sleep, disables once, and formats DST key', () => {
  const startWall = new Date(2026, 10, 29, 13, 0, 0, 0).getTime(); // 13:00 Sunday (0)
  const pastWall = new Date(2026, 10, 29, 12, 59, 0, 0).getTime();

  const stateWithRoutines = {
    routines: [
      {
        id: 'r-past',
        title: 'Guitarra',
        note: '',
        time: '12:59',
        schedule: { kind: 'weekly', days: [0] },
        enabled: true,
        lastTriggeredKey: null
      },
      {
        id: 'r-now',
        title: 'Dibujo técnico',
        note: 'Lámina 4',
        time: '13:00',
        schedule: { kind: 'once', date: '2026-11-29' },
        enabled: true,
        lastTriggeredKey: null
      }
    ]
  };

  // Clamped to appStartedAtMinute (13:00): r-past (12:59) must NOT trigger retroactively
  const res1 = evaluateRoutinesTick({
    routines: stateWithRoutines.routines,
    nowWall: startWall,
    lastTickWall: startWall - 1000,
    appStartedAtMinute: startWall
  });
  assert.equal(res1.dueRoutines.length, 1);
  assert.equal(res1.dueRoutines[0].routine.id, 'r-now');
  assert.equal(res1.updatedRoutines[1].enabled, false);
  assert.match(res1.updatedRoutines[1].lastTriggeredKey, /^2026-11-29T13:00[+-]\d{2}:\d{2}$/);

  // Re-evaluating same minute must be idempotent
  const resDup = evaluateRoutinesTick({
    routines: res1.updatedRoutines,
    nowWall: startWall + 15_000,
    lastTickWall: startWall,
    appStartedAtMinute: startWall
  });
  assert.equal(resDup.dueRoutines.length, 0);

  // Sleep gap > 120s skips missed alarms and disables expired once routines
  const wakeWall = new Date(2026, 10, 29, 14, 0, 0, 0).getTime();
  const sleepRes = evaluateRoutinesTick({
    routines: [
      {
        id: 'r-wake',
        title: 'Tarde',
        note: '',
        time: '14:00',
        schedule: { kind: 'weekly', days: [0] },
        enabled: true,
        lastTriggeredKey: null
      },
      {
        id: 'r-missed-once',
        title: 'Pasada',
        note: '',
        time: '13:30',
        schedule: { kind: 'once', date: '2026-11-29' },
        enabled: true,
        lastTriggeredKey: null
      }
    ],
    nowWall: wakeWall,
    lastTickWall: pastWall,
    appStartedAtMinute: pastWall
  });
  assert.equal(sleepRes.dueRoutines.length, 0);
  assert.equal(sleepRes.updatedRoutines[1].enabled, false);

  // Startup cleanup disables expired once routines
  const expiredClean = disableExpiredOnceRoutines([
    { id: 'o1', time: '12:00', schedule: { kind: 'once', date: '2026-11-29' }, enabled: true }
  ], startWall);
  assert.equal(expiredClean[0].enabled, false);

  // Premark prevents immediate trigger on creation in the same minute
  const created = createRoutine({ routines: [] }, {
    title: 'Ahora',
    note: '',
    time: '13:00',
    schedule: { kind: 'weekly', days: [0] }
  }, startWall, 'r-same');
  assert.equal(created.routine.lastTriggeredKey, formatMinuteKeyWithOffset(new Date(startWall)));
  const premarked = premarkRoutineIfCurrentMinute(created.routine, startWall);
  assert.equal(premarked.lastTriggeredKey, created.routine.lastTriggeredKey);
});

test('domain-routines createDismissFsm enforces 400ms arming, !repeat, focus, and 600ms hold guards', () => {
  const fsm = createDismissFsm({ armingMs: 400, holdMs: 600 });

  assert.equal(fsm.trigger(1000), 'arming');
  // During 400ms arming, Space is ignored
  assert.equal(fsm.onKeyDown({ code: 'Space', repeat: false, focused: true, nowMs: 1200 }), 'arming');
  // After 400ms, enters active; repeat=true is rejected
  assert.equal(fsm.tick(1450), 'active');
  assert.equal(fsm.onKeyDown({ code: 'Space', repeat: true, focused: true, nowMs: 1460 }), 'active');
  // Unfocused (!document.hasFocus()) is rejected
  assert.equal(fsm.onKeyDown({ code: 'Space', repeat: false, focused: false, nowMs: 1470 }), 'active');

  // Fresh focused keydown enters holding
  assert.equal(fsm.onKeyDown({ code: 'Space', repeat: false, focused: true, nowMs: 1500 }), 'holding');
  assert.equal(fsm.tick(1800), 'holding');
  assert.equal(fsm.getProgress(1800), 0.5);

  // Releasing early resets to active with 0 progress
  assert.equal(fsm.onKeyUp({ code: 'Space' }), 'active');
  assert.equal(fsm.getProgress(1810), 0);

  // Focus loss while holding resets to active
  assert.equal(fsm.onKeyDown({ code: 'Enter', repeat: false, focused: true, nowMs: 2000 }), 'holding');
  assert.equal(fsm.onFocusLost(), 'active');
  assert.equal(fsm.getProgress(2100), 0);

  // Full 600ms hold completes into dismissing (ignoring OS key repeat events during hold)
  assert.equal(fsm.onKeyDown({ code: 'Enter', repeat: false, focused: true, nowMs: 2200 }), 'holding');
  assert.equal(fsm.onKeyDown({ code: 'Enter', repeat: true, focused: true, nowMs: 2500 }), 'holding');
  assert.equal(fsm.tick(2800), 'dismissing');
  assert.equal(fsm.getProgress(2800), 1);
});

test('infra-storage migrates workspace payload without calendar fields and merges partial settings.calendar', () => {
  const defaultsWithCalendar = {
    ...structuredClone(BASE_DEFAULTS),
    calendarBlocks: [],
    calendarTemplates: structuredClone(DEFAULT_CALENDAR_TEMPLATES),
    settings: {
      ...BASE_DEFAULTS.settings,
      calendar: { ...DEFAULT_CALENDAR_SETTINGS }
    }
  };
  const preCalendarPayload = {
    windowMode: 'studio',
    projects: [{ id: 'p-1', name: 'Proyecto', open: true }],
    documents: [{ id: 'd-1', title: 'Nota', projectId: 'p-1', archived: false, content: '<p>Ok</p>' }],
    routines: [],
    settings: {
      hasBackdrop: true,
      calendar: { snap: 30, sound: false }
    }
  };

  const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(preCalendarPayload) });
  const loaded = loadState(defaultsWithCalendar, storage);

  assert.deepEqual(loaded.calendarBlocks, []);
  assert.equal(loaded.calendarTemplates.length, DEFAULT_CALENDAR_TEMPLATES.length);
  assert.equal(loaded.settings.calendar.snap, 30);
  assert.equal(loaded.settings.calendar.sound, false);
  assert.equal(loaded.settings.calendar.scale, 'normal');
  assert.equal(loaded.settings.calendar.startHour, 7);
  assert.equal(loaded.settings.calendar.showRoutines, true);
});

test('domain-calendar validates inputs, falls back color, validates links, and premarks current minute', () => {
  const refs = {
    projects: [{ id: 'proj-1', name: 'Objetivos' }],
    documents: [{ id: 'doc-1', title: 'Notas' }]
  };

  const emptyTitle = validateCalendarBlockInput({
    title: '   ',
    date: '2026-12-14',
    start: 540,
    end: 600
  }, refs);
  assert.equal(emptyTitle.valid, false);

  const badDate = validateCalendarBlockInput({
    title: 'Bloque',
    date: '2026-02-30',
    start: 540,
    end: 600
  }, refs);
  assert.equal(badDate.valid, false);

  const badRange = validateCalendarBlockInput({
    title: 'Bloque',
    date: '2026-12-14',
    start: 600,
    end: 600
  }, refs);
  assert.equal(badRange.valid, false);

  const valid = validateCalendarBlockInput({
    title: '  Deep Work  ',
    note: '  Foco  ',
    emoji: '',
    date: '2026-12-14',
    start: 540,
    end: 660,
    color: 'nonexistent',
    projectId: 'proj-missing',
    docId: 'doc-1',
    remind: true
  }, refs);
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized.title, 'Deep Work');
  assert.equal(valid.normalized.color, 'toad');
  assert.equal(valid.normalized.emoji, '💻');
  assert.equal(valid.normalized.projectId, null);
  assert.equal(valid.normalized.docId, 'doc-1');
  assert.equal(valid.normalized.remind, true);

  const nowWall = new Date(2026, 11, 14, 9, 0, 0, 0).getTime();
  const created = createCalendarBlock(
    { ...structuredClone(BASE_DEFAULTS), calendarBlocks: [] },
    { title: 'Ahora', date: '2026-12-14', start: 540, end: 600, remind: true },
    nowWall,
    'blk-now'
  );
  assert.equal(created.error, null);
  assert.equal(created.block.lastTriggeredKey, formatMinuteKeyWithOffset(new Date(nowWall)));
});

test('domain-calendar CRUD, snap/clamp helpers, and project/doc unlinking', () => {
  assert.equal(snapMinutes(548, 15), 555);
  assert.equal(snapMinutes(554, 30), 540);
  assert.deepEqual(clampBlockRange(-10, 1500, 0, 1440, 15), { start: 0, end: 1440 });
  assert.deepEqual(clampBlockRange(600, 605, 0, 1440, 15), { start: 600, end: 615 });
  assert.equal(minsToTime(1440), '24:00');
  assert.equal(timeToMins('24:00'), 1440);
  assert.equal(timeToMins('25:00'), null);
  assert.equal(getWeekDates(new Date(2026, 11, 16)).length, 7);
  assert.equal(getMonthGridDates(2026, 11).length, 42);
  assert.deepEqual(normalizeCalendarSettings({ snap: 99, startHour: 20, endHour: 10 }), {
    snap: 15,
    scale: 'normal',
    startHour: 12,
    endHour: 16,
    sound: true,
    particles: true,
    showRoutines: true
  });

  let state = {
    ...structuredClone(BASE_DEFAULTS),
    calendarBlocks: []
  };

  const c1 = createCalendarBlock(state, {
    title: 'Arquitectura',
    date: '2026-12-14',
    start: 540,
    end: 600,
    color: 'wonder',
    projectId: 'proj-1',
    docId: 'doc-1'
  }, 1000, 'blk-1');
  assert.equal(c1.error, null);
  state = c1.state;

  const moved = moveCalendarBlock(state, 'blk-1', { date: '2026-12-15', start: 1410 }, 2000);
  assert.equal(moved.error, null);
  assert.equal(moved.block.start, 1380);
  assert.equal(moved.block.end, 1440);
  state = moved.state;

  const resized = resizeCalendarBlock(state, 'blk-1', 1385, 15, 3000);
  assert.equal(resized.error, null);
  assert.equal(resized.block.end, 1395);
  state = resized.state;

  const updated = updateCalendarBlock(state, 'blk-1', { title: 'Arquitectura v2' }, 4000);
  assert.equal(updated.error, null);
  assert.equal(updated.block.title, 'Arquitectura v2');
  state = updated.state;

  state = unlinkProjectFromCalendarBlocks(state, 'proj-1');
  assert.equal(state.calendarBlocks[0].projectId, null);
  assert.equal(state.calendarBlocks[0].docId, 'doc-1');

  state = unlinkDocFromCalendarBlocks(state, 'doc-1');
  assert.equal(state.calendarBlocks[0].docId, null);

  state = deleteCalendarBlock(state, 'blk-1');
  assert.equal(state.calendarBlocks.length, 0);
});

test('domain-calendar computeOverlapLayout assigns concurrent columns and resets on disjoint intervals', () => {
  const layout = computeOverlapLayout([
    { id: 'b', start: 540, end: 660 },
    { id: 'a', start: 540, end: 600 },
    { id: 'c', start: 570, end: 630 },
    { id: 'd', start: 720, end: 780 }
  ]);

  const byId = new Map(layout.map((entry) => [entry.block.id, entry]));
  assert.equal(byId.get('b').totalCols, 3);
  assert.equal(byId.get('a').totalCols, 3);
  assert.equal(byId.get('c').totalCols, 3);
  assert.notEqual(byId.get('b').colIndex, byId.get('a').colIndex);
  assert.notEqual(byId.get('a').colIndex, byId.get('c').colIndex);
  assert.equal(byId.get('d').colIndex, 0);
  assert.equal(byId.get('d').totalCols, 1);
});

test('domain-calendar projectRoutinesToDates projects enabled weekly and once routines', () => {
  const routines = [
    { id: 'r1', title: 'Agua', note: '', time: '09:30', enabled: true, schedule: { kind: 'weekly', days: [1, 3] } },
    { id: 'r2', title: 'Entrega', note: 'PDF', time: '14:00', enabled: true, schedule: { kind: 'once', date: '2026-12-15' } },
    { id: 'r3', title: 'Pausada', note: '', time: '11:00', enabled: false, schedule: { kind: 'weekly', days: [1, 2, 3] } }
  ];

  const projected = projectRoutinesToDates(routines, ['2026-12-14', '2026-12-15', '2026-12-16']);
  assert.equal(projected.length, 3);
  assert.equal(projected[0].routineId, 'r1');
  assert.equal(projected[0].date, '2026-12-14'); // Monday (1)
  assert.equal(projected[0].start, 570);
  assert.equal(projected[0].end, 600);
  assert.equal(projected[1].routineId, 'r2');
  assert.equal(projected[1].date, '2026-12-15');
  assert.equal(projected[2].routineId, 'r1');
  assert.equal(projected[2].date, '2026-12-16'); // Wednesday (3)
});

test('domain-calendar evaluateCalendarRemindersTick triggers remind=true blocks, prevents duplicates, and skips >120s gaps', () => {
  const startWall = new Date(2026, 11, 14, 9, 0, 0, 0).getTime();
  const pastWall = new Date(2026, 11, 14, 8, 59, 0, 0).getTime();

  const blocks = [
    { id: 'b-past', title: 'Pasado', date: '2026-12-14', start: 8 * 60 + 59, end: 9 * 60 + 30, remind: true, lastTriggeredKey: null },
    { id: 'b-now', title: 'Deep Work', date: '2026-12-14', start: 9 * 60, end: 11 * 60, remind: true, lastTriggeredKey: null },
    { id: 'b-silent', title: 'Silencioso', date: '2026-12-14', start: 9 * 60, end: 10 * 60, remind: false, lastTriggeredKey: null }
  ];

  // Clamped to appStartedAtMinute (09:00): b-past does not trigger retroactively, b-silent is ignored
  const res1 = evaluateCalendarRemindersTick({
    blocks,
    nowWall: startWall,
    lastTickWall: startWall - 1000,
    appStartedAtMinute: startWall
  });
  assert.equal(res1.dueBlocks.length, 1);
  assert.equal(res1.dueBlocks[0].block.id, 'b-now');
  assert.equal(res1.dueBlocks[0].scheduledTime, '09:00');
  assert.match(res1.updatedBlocks[1].lastTriggeredKey, /^2026-12-14T09:00[+-]\d{2}:\d{2}$/);

  // Same minute is idempotent
  const resDup = evaluateCalendarRemindersTick({
    blocks: res1.updatedBlocks,
    nowWall: startWall + 20_000,
    lastTickWall: startWall,
    appStartedAtMinute: startWall
  });
  assert.equal(resDup.dueBlocks.length, 0);

  // Sleep gap > 120s skips missed reminders and marks current minute
  const wakeWall = new Date(2026, 11, 14, 10, 0, 0, 0).getTime();
  const sleepRes = evaluateCalendarRemindersTick({
    blocks: [
      { id: 'b-wake', title: 'Standup', date: '2026-12-14', start: 10 * 60, end: 10 * 60 + 30, remind: true, lastTriggeredKey: null }
    ],
    nowWall: wakeWall,
    lastTickWall: pastWall,
    appStartedAtMinute: pastWall
  });
  assert.equal(sleepRes.dueBlocks.length, 0);
  assert.match(sleepRes.updatedBlocks[0].lastTriggeredKey, /^2026-12-14T10:00[+-]\d{2}:\d{2}$/);
});

test('domain-calendar getActiveOrNextBlockToday detects active, upcoming, and empty states', () => {
  const blocks = [
    { id: 'b-morning', title: 'Mañana', date: '2026-12-14', start: 8 * 60, end: 9 * 60 },
    { id: 'b-mid', title: 'Deep Work', date: '2026-12-14', start: 10 * 60, end: 12 * 60 },
    { id: 'b-other', title: 'Otro día', date: '2026-12-15', start: 10 * 60, end: 12 * 60 }
  ];

  // Active right now (10:30)
  const activeRes = getActiveOrNextBlockToday(blocks, new Date(2026, 11, 14, 10, 30));
  assert.equal(activeRes?.status, 'active');
  assert.equal(activeRes?.block.id, 'b-mid');

  // Upcoming next (09:15 -> b-mid at 10:00)
  const upcomingRes = getActiveOrNextBlockToday(blocks, new Date(2026, 11, 14, 9, 15));
  assert.equal(upcomingRes?.status, 'upcoming');
  assert.equal(upcomingRes?.block.id, 'b-mid');

  // All finished (18:00 -> null)
  const noneRes = getActiveOrNextBlockToday(blocks, new Date(2026, 11, 14, 18, 0));
  assert.equal(noneRes, null);
});
