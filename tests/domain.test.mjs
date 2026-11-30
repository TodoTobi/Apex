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
