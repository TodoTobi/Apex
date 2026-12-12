import { formatLocalDate, formatMinuteKeyWithOffset } from './domain-routines.js';

const SLEEP_GAP_MS = 120_000;

export const BLOCK_COLORS = {
  mario:  { name: 'Rojo Mario',     bg: '#FF3B47', lip: '#C91D2A', shine: '#FF7079', glow: 'rgba(255, 59, 71, 0.24)',  text: '#FFFFFF', darkText: false },
  yoshi:  { name: 'Verde Yoshi',    bg: '#58CC02', lip: '#46A302', shine: '#85E03B', glow: 'rgba(88, 204, 2, 0.24)',   text: '#FFFFFF', darkText: false },
  toad:   { name: 'Azul Switch',    bg: '#1CB0F6', lip: '#1185BD', shine: '#5CCBFF', glow: 'rgba(28, 176, 246, 0.24)', text: '#FFFFFF', darkText: false },
  coin:   { name: 'Ámbar Moneda',   bg: '#FFC800', lip: '#D99B00', shine: '#FFE066', glow: 'rgba(255, 200, 0, 0.26)',  text: '#171717', darkText: true  },
  wonder: { name: 'Violeta Wonder', bg: '#A560E8', lip: '#7D3AC1', shine: '#C695F5', glow: 'rgba(165, 96, 232, 0.24)', text: '#FFFFFF', darkText: false },
  peach:  { name: 'Coral Peach',    bg: '#FF6B9D', lip: '#D64074', shine: '#FF9CBD', glow: 'rgba(255, 107, 157, 0.24)',text: '#FFFFFF', darkText: false },
  fire:   { name: 'Naranja Fuego',  bg: '#FF9600', lip: '#CC7300', shine: '#FFB84D', glow: 'rgba(255, 150, 0, 0.24)',  text: '#FFFFFF', darkText: false },
  apex:   { name: 'Grafito Apex',   bg: '#262626', lip: '#0A0A0A', shine: '#4A4A4A', glow: 'rgba(10, 10, 10, 0.20)',   text: '#FFFFFF', darkText: false }
};

export const CALENDAR_EMOJI_LIST = ['💻', '🎨', '🏋️', '📚', '🎸', '☕', '⭐', '⚡', '🎯', '📝'];

export const CALENDAR_SCALE_HEIGHTS = {
  compact: 54,
  normal: 68,
  large: 86
};

export const DEFAULT_CALENDAR_SETTINGS = {
  snap: 15,
  scale: 'normal',
  startHour: 7,
  endHour: 23,
  sound: true,
  particles: true,
  showRoutines: true
};

export const DEFAULT_CALENDAR_TEMPLATES = [
  { id: 'tpl-deep-work', emoji: '💻', title: 'Deep Work',     duration: 120, color: 'toad' },
  { id: 'tpl-ui-design', emoji: '🎨', title: 'Diseño UI',     duration: 90,  color: 'wonder' },
  { id: 'tpl-workout',   emoji: '🏋️', title: 'Entrenamiento', duration: 60,  color: 'yoshi' },
  { id: 'tpl-english',   emoji: '📚', title: 'Inglés',        duration: 60,  color: 'mario' },
  { id: 'tpl-guitar',    emoji: '🎸', title: 'Guitarra',      duration: 60,  color: 'fire' },
  { id: 'tpl-break',     emoji: '☕', title: 'Descanso',      duration: 30,  color: 'coin' }
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Parses a local `YYYY-MM-DD` ISO date string without calendar rollover.
 * @param {string} dateStr
 * @returns {Date | null}
 */
export function parseIsoDate(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const parsed = new Date(year, month - 1, day, 0, 0, 0, 0);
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
 * Returns true if `dateStr` is a valid calendar date in `YYYY-MM-DD` format.
 * @param {string} dateStr
 * @returns {boolean}
 */
export function isValidIsoDate(dateStr) {
  return parseIsoDate(dateStr) !== null;
}

/**
 * Returns the Monday (local 00:00) for the week containing `dateObj`.
 * @param {Date} dateObj
 * @returns {Date}
 */
export function getMonday(dateObj) {
  const date = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  const day = date.getDay();
  date.setDate(date.getDate() + (day === 0 ? -6 : 1 - day));
  return date;
}

/**
 * Returns a new Date offset by `n` calendar days.
 * @param {Date} dateObj
 * @param {number} n
 * @returns {Date}
 */
export function addDays(dateObj, n) {
  const copy = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  copy.setDate(copy.getDate() + n);
  return copy;
}

/**
 * Returns the 7 `YYYY-MM-DD` strings (Mon..Sun) for the week containing `focusDate`.
 * @param {Date} focusDate
 * @returns {string[]}
 */
export function getWeekDates(focusDate) {
  const mon = getMonday(focusDate);
  return Array.from({ length: 7 }, (_, i) => formatLocalDate(addDays(mon, i)));
}

/**
 * Returns a 42-cell (6x7, Monday-first) month grid for `year` and 0-based `monthIndex`.
 * @param {number} year
 * @param {number} monthIndex
 * @returns {Array<{ date: string, day: number, isCurrentMonth: boolean }>}
 */
export function getMonthGridDates(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const cells = [];

  for (let i = 0; i < 42; i += 1) {
    const d = new Date(year, monthIndex, i - startOffset + 1);
    cells.push({
      date: formatLocalDate(d),
      day: d.getDate(),
      isCurrentMonth: d.getMonth() === monthIndex
    });
  }
  return cells;
}

/**
 * Returns the ISO-8601 week number (1..53) for `dateObj`.
 * @param {Date} dateObj
 * @returns {number}
 */
export function getIsoWeekNumber(dateObj) {
  const date = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil((((date - yearStart) / 86_400_000) + 1) / 7);
}

/**
 * Formats minutes since midnight (`0..1440`) as `HH:MM` (`24:00` for `1440`).
 * @param {number} mins
 * @returns {string}
 */
export function minsToTime(mins) {
  const clamped = Math.max(0, Math.min(1440, Math.round(Number(mins) || 0)));
  if (clamped === 1440) return '24:00';
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

/**
 * Parses `HH:MM` (`00:00..23:59` or `24:00`) into minutes since midnight, or `null` if invalid.
 * @param {string} str
 * @returns {number | null}
 */
export function timeToMins(str) {
  if (typeof str !== 'string') return null;
  const clean = str.trim();
  if (clean === '24:00') return 1440;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clean);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Snaps raw minutes to the nearest multiple of `snap` (`15` or `30`).
 * @param {number} rawMins
 * @param {number} snap
 * @returns {number}
 */
export function snapMinutes(rawMins, snap = 15) {
  const step = snap === 30 ? 30 : 15;
  return Math.round(rawMins / step) * step;
}

/**
 * Clamps `[start, end]` inside `[minMins, maxMins]` preserving at least `minDuration`.
 * @param {number} start
 * @param {number} end
 * @param {number} minMins
 * @param {number} maxMins
 * @param {number} minDuration
 * @returns {{ start: number, end: number }}
 */
export function clampBlockRange(start, end, minMins = 0, maxMins = 1440, minDuration = 15) {
  const safeMinDur = Math.max(1, Math.min(minDuration, maxMins - minMins));
  const clampedStart = Math.max(minMins, Math.min(maxMins - safeMinDur, Math.round(start)));
  const clampedEnd = Math.max(clampedStart + safeMinDur, Math.min(maxMins, Math.round(end)));
  return { start: clampedStart, end: clampedEnd };
}

/**
 * Normalizes calendar settings with strict type and range bounds.
 * @param {object} raw
 * @returns {object}
 */
export function normalizeCalendarSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const snap = Number(src.snap) === 30 ? 30 : 15;
  const scale = Object.hasOwn(CALENDAR_SCALE_HEIGHTS, src.scale) ? src.scale : DEFAULT_CALENDAR_SETTINGS.scale;

  const rawStart = Number(src.startHour);
  const startHour = Number.isInteger(rawStart)
    ? Math.max(0, Math.min(12, rawStart))
    : DEFAULT_CALENDAR_SETTINGS.startHour;

  const rawEnd = Number(src.endHour);
  let endHour = Number.isInteger(rawEnd)
    ? Math.max(16, Math.min(24, rawEnd))
    : DEFAULT_CALENDAR_SETTINGS.endHour;
  if (endHour <= startHour) {
    endHour = Math.max(16, startHour + 1);
  }

  return {
    snap,
    scale,
    startHour,
    endHour,
    sound: src.sound !== undefined ? Boolean(src.sound) : DEFAULT_CALENDAR_SETTINGS.sound,
    particles: src.particles !== undefined ? Boolean(src.particles) : DEFAULT_CALENDAR_SETTINGS.particles,
    showRoutines: src.showRoutines !== undefined ? Boolean(src.showRoutines) : DEFAULT_CALENDAR_SETTINGS.showRoutines
  };
}

/**
 * Validates calendar block input and resolves optional project/document links.
 * @param {object} input
 * @param {{ projects?: Array<{ id: string }>, documents?: Array<{ id: string }> }} refs
 * @returns {{ valid: boolean, error: string | null, normalized?: object }}
 */
export function validateCalendarBlockInput(input, { projects = [], documents = [] } = {}) {
  const title = String(input?.title ?? '').trim();
  if (!title) {
    return { valid: false, error: 'El título del bloque es obligatorio.' };
  }

  const date = String(input?.date ?? '').trim();
  if (!isValidIsoDate(date)) {
    return { valid: false, error: 'La fecha del bloque no es válida.' };
  }

  const start = Number(input?.start);
  const end = Number(input?.end);
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    start > 1439 ||
    end < 1 ||
    end > 1440 ||
    end <= start
  ) {
    return { valid: false, error: 'La hora de fin debe ser posterior al inicio.' };
  }

  const color = Object.hasOwn(BLOCK_COLORS, input?.color) ? input.color : 'toad';
  const emoji = String(input?.emoji ?? '').trim() || '💻';
  const note = String(input?.note ?? '').trim();
  const remind = Boolean(input?.remind);

  const projectId = input?.projectId && projects.some((p) => p.id === input.projectId)
    ? input.projectId
    : null;
  const docId = input?.docId && documents.some((d) => d.id === input.docId)
    ? input.docId
    : null;

  return {
    valid: true,
    error: null,
    normalized: {
      emoji,
      title,
      note,
      date,
      start,
      end,
      color,
      projectId,
      docId,
      remind
    }
  };
}

/**
 * Pre-marks `lastTriggeredKey` if a reminder-enabled block matches the exact current minute.
 * @param {object} block
 * @param {number} nowWall
 * @returns {object}
 */
export function premarkCalendarBlockIfCurrentMinute(block, nowWall = Date.now()) {
  if (!block?.remind) return block;
  const nowDate = new Date(nowWall);
  const nowIso = formatLocalDate(nowDate);
  const nowMins = nowDate.getHours() * 60 + nowDate.getMinutes();
  if (block.date === nowIso && block.start === nowMins) {
    return { ...block, lastTriggeredKey: formatMinuteKeyWithOffset(nowDate) };
  }
  return block;
}

/**
 * Creates a new calendar block in state.
 * @param {object} state
 * @param {object} input
 * @param {number} nowWall
 * @param {string} id
 */
export function createCalendarBlock(
  state,
  input,
  nowWall = Date.now(),
  id = globalThis.crypto?.randomUUID?.() || 'blk-' + nowWall
) {
  const check = validateCalendarBlockInput(input, {
    projects: state?.projects || [],
    documents: state?.documents || []
  });
  if (!check.valid) {
    return { state, block: null, error: check.error };
  }

  let block = {
    id,
    ...check.normalized,
    lastTriggeredKey: null,
    createdAt: new Date(nowWall).toISOString()
  };
  if (block.remind) {
    block = premarkCalendarBlockIfCurrentMinute(block, nowWall);
  }

  return {
    state: {
      ...state,
      calendarBlocks: [...(state?.calendarBlocks || []), block]
    },
    block,
    error: null
  };
}

/**
 * Updates an existing calendar block by ID.
 * @param {object} state
 * @param {string} blockId
 * @param {object} patch
 * @param {number} nowWall
 */
export function updateCalendarBlock(state, blockId, patch, nowWall = Date.now()) {
  const existing = (state?.calendarBlocks || []).find((b) => b.id === blockId);
  if (!existing) {
    return { state, block: null, error: 'Bloque no encontrado.' };
  }

  const candidate = { ...existing, ...patch };
  const check = validateCalendarBlockInput(candidate, {
    projects: state?.projects || [],
    documents: state?.documents || []
  });
  if (!check.valid) {
    return { state, block: null, error: check.error };
  }

  const scheduleChanged =
    check.normalized.date !== existing.date ||
    check.normalized.start !== existing.start;
  const remindEnabled = !existing.remind && check.normalized.remind;

  let updated = {
    ...existing,
    ...check.normalized,
    lastTriggeredKey: scheduleChanged || remindEnabled ? null : existing.lastTriggeredKey
  };
  if (updated.remind && (scheduleChanged || remindEnabled)) {
    updated = premarkCalendarBlockIfCurrentMinute(updated, nowWall);
  }

  return {
    state: {
      ...state,
      calendarBlocks: (state.calendarBlocks || []).map((b) => (b.id === blockId ? updated : b))
    },
    block: updated,
    error: null
  };
}

/**
 * Moves a block to a new date/start while preserving its duration and clamping to `[0, 1440]`.
 * @param {object} state
 * @param {string} blockId
 * @param {{ date?: string, start?: number }} target
 * @param {number} nowWall
 */
export function moveCalendarBlock(state, blockId, { date, start } = {}, nowWall = Date.now()) {
  const existing = (state?.calendarBlocks || []).find((b) => b.id === blockId);
  if (!existing) {
    return { state, block: null, error: 'Bloque no encontrado.' };
  }

  const duration = Math.max(1, existing.end - existing.start);
  const rawStart = start !== undefined ? Number(start) : existing.start;
  if (!Number.isFinite(rawStart)) {
    return { state, block: null, error: 'La hora de fin debe ser posterior al inicio.' };
  }
  const clampedStart = Math.max(0, Math.min(1440 - duration, Math.round(rawStart)));

  return updateCalendarBlock(
    state,
    blockId,
    {
      date: date ?? existing.date,
      start: clampedStart,
      end: clampedStart + duration
    },
    nowWall
  );
}

/**
 * Resizes a block's end minute while keeping at least `minDuration` and clamping to `1440`.
 * @param {object} state
 * @param {string} blockId
 * @param {number} newEnd
 * @param {number} minDuration
 * @param {number} nowWall
 */
export function resizeCalendarBlock(state, blockId, newEnd, minDuration = 15, nowWall = Date.now()) {
  const existing = (state?.calendarBlocks || []).find((b) => b.id === blockId);
  if (!existing) {
    return { state, block: null, error: 'Bloque no encontrado.' };
  }

  const rawEnd = Number(newEnd);
  if (!Number.isFinite(rawEnd)) {
    return { state, block: null, error: 'La hora de fin debe ser posterior al inicio.' };
  }
  const safeMinEnd = Math.min(1440, existing.start + Math.max(1, minDuration));
  const clampedEnd = Math.max(safeMinEnd, Math.min(1440, Math.round(rawEnd)));

  return updateCalendarBlock(state, blockId, { end: clampedEnd }, nowWall);
}

/**
 * Deletes a calendar block by ID.
 * @param {object} state
 * @param {string} blockId
 */
export function deleteCalendarBlock(state, blockId) {
  return {
    ...state,
    calendarBlocks: (state?.calendarBlocks || []).filter((b) => b.id !== blockId)
  };
}

/**
 * Clears `projectId` references on calendar blocks linked to a deleted project.
 * @param {object} state
 * @param {string} projectId
 */
export function unlinkProjectFromCalendarBlocks(state, projectId) {
  return {
    ...state,
    calendarBlocks: (state?.calendarBlocks || []).map((b) =>
      b.projectId === projectId ? { ...b, projectId: null } : b
    )
  };
}

/**
 * Clears `docId` references on calendar blocks linked to a deleted document.
 * @param {object} state
 * @param {string} docId
 */
export function unlinkDocFromCalendarBlocks(state, docId) {
  return {
    ...state,
    calendarBlocks: (state?.calendarBlocks || []).map((b) =>
      b.docId === docId ? { ...b, docId: null } : b
    )
  };
}

/**
 * Generates sample calendar blocks anchored to the Monday of `referenceDate`.
 * @param {Date} referenceDate
 * @returns {Array<object>}
 */
export function getDemoCalendarBlocks(referenceDate = new Date()) {
  const mon = getMonday(referenceDate);
  const seed = [
    { emoji: '💻', title: 'Deep Work',         note: 'Arquitectura y motor UI', offset: 0, start: 9 * 60,       end: 11 * 60,      color: 'toad' },
    { emoji: '☕', title: 'Plan Semanal',      note: 'Prioridades clave',       offset: 0, start: 11 * 60 + 30, end: 12 * 60 + 30, color: 'coin' },
    { emoji: '🏋️', title: 'Entrenamiento',     note: 'Fuerza 60 min',           offset: 1, start: 8 * 60,       end: 9 * 60,       color: 'yoshi' },
    { emoji: '🎨', title: 'Diseño UI',         note: 'Componentes Apex',        offset: 1, start: 10 * 60 + 30, end: 12 * 60 + 30, color: 'wonder' },
    { emoji: '📚', title: 'Inglés',            note: 'Speaking & lectura',      offset: 2, start: 9 * 60,       end: 10 * 60,      color: 'mario' },
    { emoji: '🎸', title: 'Guitarra',          note: 'Práctica técnica',        offset: 2, start: 17 * 60,      end: 18 * 60,      color: 'fire' },
    { emoji: '🎯', title: 'Revisión UX',       note: 'Feedback semanal',        offset: 3, start: 11 * 60,      end: 12 * 60 + 30, color: 'peach' },
    { emoji: '⚡', title: 'Sprint Final',      note: 'Cierre de entregables',   offset: 4, start: 9 * 60 + 30,  end: 11 * 60 + 30, color: 'apex' },
    { emoji: '⭐', title: 'Proyecto Personal', note: '',                        offset: 5, start: 10 * 60,      end: 12 * 60,      color: 'toad' },
    { emoji: '📝', title: 'Cierre Semana',     note: 'Preparar lunes',          offset: 6, start: 16 * 60,      end: 17 * 60,      color: 'coin' }
  ];

  return seed.map((item, idx) => ({
    id: `demo-${idx + 1}`,
    emoji: item.emoji,
    title: item.title,
    note: item.note,
    date: formatLocalDate(addDays(mon, item.offset)),
    start: item.start,
    end: item.end,
    color: item.color,
    projectId: null,
    docId: null,
    remind: false,
    lastTriggeredKey: null
  }));
}

/**
 * Computes column indices and widths for overlapping blocks in a single day lane.
 * @param {Array<object>} dayBlocks
 * @returns {Array<{ block: object, colIndex: number, totalCols: number }>}
 */
export function computeOverlapLayout(dayBlocks) {
  const sorted = [...(dayBlocks || [])].sort(
    (a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start)
  );
  const res = [];
  let cluster = [];
  let clusterEnd = -1;

  const flush = () => {
    if (cluster.length === 0) return;
    const cols = [];
    for (const blk of cluster) {
      let placed = false;
      for (let i = 0; i < cols.length; i += 1) {
        if (cols[i][cols[i].length - 1].end <= blk.start) {
          cols[i].push(blk);
          placed = true;
          break;
        }
      }
      if (!placed) cols.push([blk]);
    }
    cols.forEach((colBlocks, colIndex) => {
      for (const block of colBlocks) {
        res.push({ block, colIndex, totalCols: cols.length });
      }
    });
    cluster = [];
    clusterEnd = -1;
  };

  for (const blk of sorted) {
    if (cluster.length > 0 && blk.start >= clusterEnd) {
      flush();
    }
    cluster.push(blk);
    clusterEnd = Math.max(clusterEnd, blk.end);
  }
  flush();
  return res;
}

/**
 * Projects active routines (`weekly` and `once`) onto a list of `YYYY-MM-DD` dates.
 * @param {Array<object>} routines
 * @param {string[]} isoDates
 * @param {number} defaultDurationMins
 * @returns {Array<{ id: string, routineId: string, title: string, note: string, date: string, start: number, end: number, scheduleKind: string }>}
 */
export function projectRoutinesToDates(routines, isoDates, defaultDurationMins = 30) {
  const activeRoutines = (routines || []).filter((r) => r?.enabled);
  if (activeRoutines.length === 0 || !Array.isArray(isoDates)) return [];

  const duration = Math.max(15, Math.round(defaultDurationMins));
  const projected = [];

  for (const iso of isoDates) {
    const dateObj = parseIsoDate(iso);
    if (!dateObj) continue;
    const weekday = dateObj.getDay();

    for (const r of activeRoutines) {
      const kind = r.schedule?.kind;
      const matches = kind === 'weekly'
        ? Array.isArray(r.schedule.days) && r.schedule.days.includes(weekday)
        : (kind === 'once' && r.schedule?.date === iso);
      if (!matches) continue;

      const start = timeToMins(r.time);
      if (start === null || start >= 1440) continue;
      const end = Math.min(1440, start + duration);

      projected.push({
        id: `rtn-${r.id}-${iso}`,
        routineId: r.id,
        title: r.title,
        note: r.note || '',
        date: iso,
        start,
        end,
        scheduleKind: kind
      });
    }
  }

  return projected;
}

/**
 * Pure clock tick evaluator for calendar blocks with `remind: true`.
 * Mirrors `evaluateRoutinesTick` semantics (sleep gap >120s skips missed reminders; startup clamps lookback).
 * @param {object} params
 * @returns {{ dueBlocks: Array<{ block: object, scheduledTime: string, firedAt: string }>, updatedBlocks: Array<object> }}
 */
export function evaluateCalendarRemindersTick({ blocks, nowWall, lastTickWall, appStartedAtMinute }) {
  const list = Array.isArray(blocks) ? blocks : [];
  const gap = nowWall - (lastTickWall ?? nowWall);

  if (gap > SLEEP_GAP_MS || gap < -SLEEP_GAP_MS) {
    const nowDate = new Date(nowWall);
    const nowIso = formatLocalDate(nowDate);
    const nowMins = nowDate.getHours() * 60 + nowDate.getMinutes();
    const currentKey = formatMinuteKeyWithOffset(nowDate);

    const updatedBlocks = list.map((b) => {
      if (b?.remind && b.date === nowIso && b.start === nowMins) {
        return { ...b, lastTriggeredKey: currentKey };
      }
      return b;
    });
    return { dueBlocks: [], updatedBlocks };
  }

  const nowDate = new Date(nowWall);
  const prevDate = new Date(nowWall - 60_000);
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

  const dueBlocks = [];
  const updatedBlocks = list.map((block) => {
    let current = block;
    if (!current?.remind) return current;

    for (const cand of candidateDates) {
      const candIso = formatLocalDate(cand);
      const candMins = cand.getHours() * 60 + cand.getMinutes();
      if (current.date !== candIso || current.start !== candMins) continue;

      const key = formatMinuteKeyWithOffset(cand);
      if (current.lastTriggeredKey === key) continue;

      current = { ...current, lastTriggeredKey: key };
      dueBlocks.push({
        block: current,
        scheduledTime: minsToTime(current.start),
        firedAt: new Date(nowWall).toISOString()
      });
    }
    return current;
  });

  return { dueBlocks, updatedBlocks };
}

/**
 * Returns the currently active or next upcoming block for `nowDate`'s local day, or `null`.
 * @param {Array<object>} blocks
 * @param {Date} nowDate
 * @returns {{ status: 'active' | 'upcoming', block: object } | null}
 */
export function getActiveOrNextBlockToday(blocks, nowDate = new Date()) {
  const todayIso = formatLocalDate(nowDate);
  const nowMins = nowDate.getHours() * 60 + nowDate.getMinutes();

  const todayBlocks = (blocks || [])
    .filter((b) => b && b.date === todayIso)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const active = todayBlocks.find((b) => b.start <= nowMins && b.end > nowMins);
  if (active) {
    return { status: 'active', block: active };
  }

  const upcoming = todayBlocks.find((b) => b.start > nowMins);
  if (upcoming) {
    return { status: 'upcoming', block: upcoming };
  }

  return null;
}
