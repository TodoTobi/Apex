const DAY_LABELS = new Map([
  [1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D']
]);
const DAY_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const SLEEP_GAP_MS = 120_000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Formats a Date into `YYYY-MM-DDTHH:MM±HH:MM` (local time + UTC offset for DST disambiguation).
 * @param {Date} dateObj
 * @returns {string}
 */
export function formatMinuteKeyWithOffset(dateObj) {
  const yyyy = dateObj.getFullYear();
  const mm = pad2(dateObj.getMonth() + 1);
  const dd = pad2(dateObj.getDate());
  const hh = pad2(dateObj.getHours());
  const min = pad2(dateObj.getMinutes());

  const offsetMin = -dateObj.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = pad2(Math.floor(absMin / 60));
  const offM = pad2(absMin % 60);

  return `${yyyy}-${mm}-${dd}T${hh}:${min}${sign}${offH}:${offM}`;
}

/**
 * Formats a Date into local `YYYY-MM-DD`.
 * @param {Date} dateObj
 * @returns {string}
 */
export function formatLocalDate(dateObj) {
  return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
}

function formatLocalHHMM(dateObj) {
  return `${pad2(dateObj.getHours())}:${pad2(dateObj.getMinutes())}`;
}

function parseOnceDateTime(dateStr, timeStr) {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const tm = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeStr);
  if (!dm || !tm) return null;

  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const hour = Number(tm[1]);
  const minute = Number(tm[2]);

  const parsed = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

/**
 * Validates routine form/domain inputs.
 * `weekly.days` uses JS Date.getDay() encoding (0=Sun..6=Sat).
 * @param {object} input
 * @param {number} nowWall
 * @returns {{ valid: boolean, error: string | null, normalized?: object }}
 */
export function validateRoutineInput(input, nowWall = Date.now()) {
  const title = String(input?.title ?? '').trim();
  const note = String(input?.note ?? '').trim();
  const time = String(input?.time ?? '').trim();
  const schedule = input?.schedule;

  if (!title) {
    return { valid: false, error: 'El título de la rutina es obligatorio.' };
  }
  if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(time)) {
    return { valid: false, error: 'El horario debe tener formato HH:MM válido.' };
  }

  if (!schedule || (schedule.kind !== 'weekly' && schedule.kind !== 'once')) {
    return { valid: false, error: 'Selecciona repetición semanal o fecha única.' };
  }

  if (schedule.kind === 'weekly') {
    const rawDays = Array.isArray(schedule.days) ? schedule.days : [];
    const uniqueDays = [...new Set(rawDays.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    if (uniqueDays.length === 0) {
      return { valid: false, error: 'Selecciona al menos un día de la semana.' };
    }
    return {
      valid: true,
      error: null,
      normalized: { title, note, time, schedule: { kind: 'weekly', days: uniqueDays } }
    };
  }

  const date = String(schedule.date ?? '').trim();
  const target = parseOnceDateTime(date, time);
  if (!target) {
    return { valid: false, error: 'La fecha de la rutina única no es válida.' };
  }

  const nowDate = new Date(nowWall);
  const currentMinuteFloor = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
    nowDate.getHours(),
    nowDate.getMinutes(),
    0,
    0
  ).getTime();

  if (target.getTime() < currentMinuteFloor) {
    return { valid: false, error: 'La fecha y hora elegidas ya pasaron.' };
  }

  return {
    valid: true,
    error: null,
    normalized: { title, note, time, schedule: { kind: 'once', date } }
  };
}

/**
 * Formats human-readable schedule summary for the Tareas sidebar.
 * @param {{ kind: 'weekly', days: number[] } | { kind: 'once', date: string }} schedule
 * @returns {string}
 */
export function formatScheduleSummary(schedule) {
  if (!schedule) return '';
  if (schedule.kind === 'once') {
    return `Una vez · ${schedule.date}`;
  }
  const set = new Set(schedule.days || []);
  if (set.size === 7) return 'Todos los días';
  if (set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d)) && !set.has(0) && !set.has(6)) {
    return 'Lun a Vie';
  }
  return DAY_DISPLAY_ORDER.filter((d) => set.has(d)).map((d) => DAY_LABELS.get(d)).join(' ');
}

function matchesRoutineAtDate(routine, dateObj) {
  if (!routine?.enabled) return false;
  if (routine.time !== formatLocalHHMM(dateObj)) return false;
  if (routine.schedule?.kind === 'weekly') {
    return Array.isArray(routine.schedule.days) && routine.schedule.days.includes(dateObj.getDay());
  }
  if (routine.schedule?.kind === 'once') {
    return routine.schedule.date === formatLocalDate(dateObj);
  }
  return false;
}

/**
 * Pre-marks `lastTriggeredKey` if a routine matches the exact current minute on save/enable.
 * @param {object} routine
 * @param {number} nowWall
 * @returns {object}
 */
export function premarkRoutineIfCurrentMinute(routine, nowWall = Date.now()) {
  const nowDate = new Date(nowWall);
  if (matchesRoutineAtDate(routine, nowDate)) {
    return { ...routine, lastTriggeredKey: formatMinuteKeyWithOffset(nowDate) };
  }
  return routine;
}

export function createRoutine(state, input, nowWall = Date.now(), id = globalThis.crypto?.randomUUID?.() || 'rtn-' + nowWall) {
  const check = validateRoutineInput(input, nowWall);
  if (!check.valid) {
    return { state, routine: null, error: check.error };
  }
  const enabled = input.enabled !== undefined ? Boolean(input.enabled) : true;
  let routine = {
    id,
    ...check.normalized,
    enabled,
    lastTriggeredKey: null,
    createdAt: new Date(nowWall).toISOString()
  };
  if (routine.enabled) {
    routine = premarkRoutineIfCurrentMinute(routine, nowWall);
  }
  return {
    state: { ...state, routines: [...(state.routines || []), routine] },
    routine,
    error: null
  };
}

export function updateRoutine(state, routineId, patch, nowWall = Date.now()) {
  const existing = (state.routines || []).find((r) => r.id === routineId);
  if (!existing) {
    return { state, routine: null, error: 'Rutina no encontrada.' };
  }

  const candidate = {
    ...existing,
    ...patch,
    schedule: patch.schedule ?? existing.schedule
  };
  const check = validateRoutineInput(candidate, nowWall);
  if (!check.valid) {
    return { state, routine: null, error: check.error };
  }

  const scheduleChanged =
    candidate.time !== existing.time ||
    JSON.stringify(candidate.schedule) !== JSON.stringify(existing.schedule);

  let updated = {
    ...existing,
    ...check.normalized,
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : existing.enabled,
    lastTriggeredKey: scheduleChanged ? null : existing.lastTriggeredKey
  };
  if (updated.enabled && (scheduleChanged || (!existing.enabled && updated.enabled))) {
    updated = premarkRoutineIfCurrentMinute(updated, nowWall);
  }

  return {
    state: {
      ...state,
      routines: (state.routines || []).map((r) => (r.id === routineId ? updated : r))
    },
    routine: updated,
    error: null
  };
}

export function deleteRoutine(state, routineId) {
  return {
    ...state,
    routines: (state.routines || []).filter((r) => r.id !== routineId)
  };
}

export function toggleRoutineEnabled(state, routineId, nowWall = Date.now()) {
  const routines = (state.routines || []).map((r) => {
    if (r.id !== routineId) return r;
    const nextEnabled = !r.enabled;
    let next = { ...r, enabled: nextEnabled };
    if (nextEnabled) {
      next = premarkRoutineIfCurrentMinute(next, nowWall);
    }
    return next;
  });
  return { ...state, routines };
}

/**
 * Disables any `once` routines whose scheduled minute is strictly before `nowWall`.
 * Used on startup and after OS sleep jumps.
 * @param {Array<object>} routines
 * @param {number} nowWall
 * @returns {Array<object>}
 */
export function disableExpiredOnceRoutines(routines, nowWall = Date.now()) {
  const nowDate = new Date(nowWall);
  const currentMinuteFloor = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
    nowDate.getHours(),
    nowDate.getMinutes(),
    0,
    0
  ).getTime();

  return (routines || []).map((r) => {
    if (!r.enabled || r.schedule?.kind !== 'once') return r;
    const scheduled = parseOnceDateTime(r.schedule.date, r.time);
    if (!scheduled || scheduled.getTime() < currentMinuteFloor) {
      return { ...r, enabled: false };
    }
    return r;
  });
}

/**
 * Pure clock tick evaluator.
 * - Gaps > 120s skip missed alarms (<= currentMinuteKey) and disable expired `once` routines.
 * - Normal ticks check current minute and previous minute (clamped >= appStartedAtMinute).
 * @param {object} params
 * @returns {{ dueRoutines: Array<{ routine: object, scheduledTime: string, firedAt: string }>, updatedRoutines: Array<object> }}
 */
export function evaluateRoutinesTick({ routines, nowWall, lastTickWall, appStartedAtMinute }) {
  const list = Array.isArray(routines) ? routines : [];
  const gap = nowWall - (lastTickWall ?? nowWall);

  if (gap > SLEEP_GAP_MS || gap < -SLEEP_GAP_MS) {
    const nowDate = new Date(nowWall);
    const currentKey = formatMinuteKeyWithOffset(nowDate);
    const cleaned = disableExpiredOnceRoutines(list, nowWall).map((r) => {
      if (matchesRoutineAtDate(r, nowDate)) {
        const next = { ...r, lastTriggeredKey: currentKey };
        return next.schedule?.kind === 'once' ? { ...next, enabled: false } : next;
      }
      return r;
    });
    return { dueRoutines: [], updatedRoutines: cleaned };
  }

  const nowDate = new Date(nowWall);
  const prevWall = nowWall - 60_000;
  const prevDate = new Date(prevWall);
  const prevMinuteFloor = new Date(
    prevDate.getFullYear(),
    prevDate.getMonth(),
    prevDate.getDate(),
    prevDate.getHours(),
    prevDate.getMinutes(),
    0,
    0
  ).getTime();

  const candidateDates = [];
  if (appStartedAtMinute === undefined || prevMinuteFloor >= appStartedAtMinute) {
    candidateDates.push(prevDate);
  }
  candidateDates.push(nowDate);

  const dueRoutines = [];
  const updatedRoutines = list.map((routine) => {
    let current = routine;
    for (const cand of candidateDates) {
      if (!current.enabled) break;
      if (!matchesRoutineAtDate(current, cand)) continue;
      const key = formatMinuteKeyWithOffset(cand);
      if (current.lastTriggeredKey === key) continue;

      current = {
        ...current,
        lastTriggeredKey: key,
        enabled: current.schedule?.kind === 'once' ? false : current.enabled
      };
      dueRoutines.push({
        routine: current,
        scheduledTime: current.time,
        firedAt: new Date(nowWall).toISOString()
      });
    }
    return current;
  });

  return { dueRoutines, updatedRoutines };
}

/**
 * Pure state machine for Hold-to-Dismiss (400ms arming + 600ms Space/Enter hold).
 * Rejects OS key-repeat entry and resets on keyup, blur, or non-matching key.
 */
export function createDismissFsm({ armingMs = 400, holdMs = 600 } = {}) {
  let phase = 'hidden';
  let armedAt = 0;
  let holdStartedAt = 0;
  let heldCode = null;

  function syncArming(nowMs) {
    if (phase === 'arming' && nowMs - armedAt >= armingMs) {
      phase = 'active';
    }
  }

  return {
    getState() {
      return { phase, heldCode };
    },
    trigger(nowMs) {
      phase = 'arming';
      armedAt = nowMs;
      holdStartedAt = 0;
      heldCode = null;
      return phase;
    },
    tick(nowMs) {
      syncArming(nowMs);
      if (phase === 'holding' && nowMs - holdStartedAt >= holdMs) {
        phase = 'dismissing';
      }
      return phase;
    },
    onKeyDown({ code, repeat, focused, nowMs }) {
      syncArming(nowMs);
      if (phase === 'arming' || phase === 'hidden' || phase === 'dismissing') {
        return phase;
      }
      if (code !== 'Space' && code !== 'Enter') {
        if (phase === 'holding') {
          phase = 'active';
          holdStartedAt = 0;
          heldCode = null;
        }
        return phase;
      }
      if (phase === 'active') {
        if (repeat || !focused) return phase;
        phase = 'holding';
        holdStartedAt = nowMs;
        heldCode = code;
      }
      return phase;
    },
    onKeyUp({ code }) {
      if (phase === 'holding' && code === heldCode) {
        phase = 'active';
        holdStartedAt = 0;
        heldCode = null;
      }
      return phase;
    },
    onFocusLost() {
      if (phase === 'holding') {
        phase = 'active';
        holdStartedAt = 0;
        heldCode = null;
      }
      return phase;
    },
    getProgress(nowMs) {
      if (phase === 'dismissing') return 1;
      if (phase !== 'holding') return 0;
      return Math.max(0, Math.min(1, (nowMs - holdStartedAt) / holdMs));
    },
    forceDismiss() {
      phase = 'dismissing';
      holdStartedAt = 0;
      heldCode = null;
      return phase;
    },
    reset() {
      phase = 'hidden';
      armedAt = 0;
      holdStartedAt = 0;
      heldCode = null;
    }
  };
}
