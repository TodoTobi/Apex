import {
  canUndoCalendar,
  createCalendarBlockAction,
  deleteCalendarBlockAction,
  getState,
  isCalendarActive,
  moveCalendarBlockAction,
  openLinkedDocument,
  openLinkedProject,
  resizeCalendarBlockAction,
  undoCalendarAction,
  updateCalendarBlockAction,
  updateCalendarSetting
} from './app-controller.js';
import {
  BLOCK_COLORS,
  CALENDAR_EMOJI_LIST,
  CALENDAR_SCALE_HEIGHTS,
  addDays,
  clampBlockRange,
  computeOverlapLayout,
  getIsoWeekNumber,
  getMonday,
  getMonthGridDates,
  getWeekDates,
  minsToTime,
  normalizeCalendarSettings,
  projectRoutinesToDates,
  snapMinutes,
  timeToMins
} from './domain-calendar.js';
import { formatLocalDate } from './domain-routines.js';
import { playCalendarSound, spawnCalendarSparks } from './ui-calendar-feedback.js';
import { escapeHtml, isAnyModalOpen } from './ui-sidebar-modals.js';

const DAY_SHORT = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'];
const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

let calendarView = 'week';
let calendarSidebarTab = 'templates';
let focusDate = new Date();
let selectedBlockId = null;
let lastLandedId = null;
let viewStart = 7;
let viewEnd = 23;

let modalBlockId = null;
let modalColor = 'toad';
let modalEmoji = '💻';
let modalRemind = false;

let toastTimer = null;
let clockTimer = null;
let activeGestureCleanup = null;
let suppressClickUntil = 0;

function suppressNextClick(ms = 250) {
  suppressClickUntil = Date.now() + ms;
}

export function cancelActiveCalendarGesture() {
  if (typeof activeGestureCleanup === 'function') {
    const fn = activeGestureCleanup;
    activeGestureCleanup = null;
    fn();
  }
}

function getCalendarSettings() {
  return normalizeCalendarSettings(getState().settings?.calendar);
}

function getHourHeight() {
  const settings = getCalendarSettings();
  return CALENDAR_SCALE_HEIGHTS[settings.scale] || 68;
}

function applyBlockVars(el, pal) {
  el.style.setProperty('--blk-bg', pal.bg);
  el.style.setProperty('--blk-lip', pal.lip);
  el.style.setProperty('--blk-shine', pal.shine);
  el.style.setProperty('--blk-glow', pal.glow);
  el.style.setProperty('--blk-text', pal.text);
}

export function showCalendarToast(msg) {
  const el = document.getElementById('calToast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('is-visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('is-visible');
  }, 1700);
}

export function scrollCalendarToHour(hour = 8) {
  const scrollArea = document.getElementById('calWeekScrollArea');
  if (!scrollArea) return;
  const hourH = getHourHeight();
  scrollArea.scrollTo({
    top: Math.max(0, (hour - viewStart) * hourH - 10),
    behavior: 'smooth'
  });
}

export function syncCalendarDockUI() {
  const settings = getCalendarSettings();
  const scaleBtn = document.getElementById('calDockScaleBtn');
  const soundBtn = document.getElementById('calDockSoundBtn');
  const routinesBtn = document.getElementById('calDockRoutinesBtn');
  const undoBtn = document.getElementById('calDockUndoBtn');
  const viewBtn = document.getElementById('calDockViewBtn');

  if (scaleBtn) {
    scaleBtn.textContent = settings.scale === 'compact' ? 'S' : settings.scale === 'large' ? 'L' : 'M';
  }
  soundBtn?.classList.toggle('is-active', settings.sound);
  routinesBtn?.classList.toggle('is-active', settings.showRoutines);
  viewBtn?.classList.toggle('is-active', calendarView === 'month');
  if (undoBtn) {
    undoBtn.disabled = !canUndoCalendar();
  }
}

export function renderCalendarSidebar(listEl, state) {
  if (!listEl) return;

  const seg = document.createElement('div');
  seg.className = 'expanded-only apex-segmented w-full mb-3 shrink-0';
  seg.innerHTML = `
    <button type="button" data-action="cal-sidebar-tab" data-sb-tab="templates" class="apex-seg-btn flex-1 ${calendarSidebarTab === 'templates' ? 'active' : ''}">Plantillas</button>
    <button type="button" data-action="cal-sidebar-tab" data-sb-tab="today" class="apex-seg-btn flex-1 ${calendarSidebarTab === 'today' ? 'active' : ''}">Hoy</button>
    <button type="button" data-action="cal-sidebar-tab" data-sb-tab="summary" class="apex-seg-btn flex-1 ${calendarSidebarTab === 'summary' ? 'active' : ''}">Resumen</button>
  `;
  listEl.appendChild(seg);

  const body = document.createElement('div');
  body.className = 'expanded-only flex-1 flex flex-col min-h-0';
  listEl.appendChild(body);

  if (calendarSidebarTab === 'templates') {
    const templates = state.calendarTemplates || [];
    body.innerHTML = `
      <div class="flex items-center justify-between px-1 mb-2">
        <span class="text-[10px] font-semibold uppercase tracking-widest text-neutral-400">Arrastra al horario</span>
        <span class="text-[10px] font-medium text-neutral-400">${templates.length} plantillas</span>
      </div>
    `;
    const listWrap = document.createElement('div');
    listWrap.className = 'space-y-2.5';
    templates.forEach((tpl) => {
      const pal = BLOCK_COLORS[tpl.color] || BLOCK_COLORS.toad;
      const el = document.createElement('button');
      el.type = 'button';
      el.dataset.action = 'cal-use-template';
      el.dataset.templateId = tpl.id;
      el.className = `quick-rubber-tpl w-full text-left ${pal.darkText ? 'dark-text' : ''}`;
      applyBlockVars(el, pal);
      const dur = tpl.duration >= 60 ? `${+(tpl.duration / 60).toFixed(1)}h` : `${tpl.duration}m`;
      el.innerHTML = `
        <span class="emoji-bubble">${escapeHtml(tpl.emoji || '💻')}</span>
        <span class="text-[12.5px] font-bold truncate flex-1">${escapeHtml(tpl.title)}</span>
        <span class="text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full tabular" style="background:${pal.darkText ? 'rgba(23,23,23,0.1)' : 'rgba(0,0,0,0.15)'}">${dur}</span>
      `;
      listWrap.appendChild(el);
    });
    body.appendChild(listWrap);
    return;
  }

  if (calendarSidebarTab === 'today') {
    const todayStr = formatLocalDate(new Date());
    const calSettings = getCalendarSettings();
    const todayBlocks = (state.calendarBlocks || [])
      .filter((b) => b.date === todayStr)
      .sort((a, b) => a.start - b.start);
    const todayRoutines = calSettings.showRoutines
      ? projectRoutinesToDates(state.routines || [], [todayStr], 30).sort((a, b) => a.start - b.start)
      : [];
    const todayMins = todayBlocks.reduce((acc, b) => acc + Math.max(0, b.end - b.start), 0);

    body.innerHTML = `
      <div class="flex items-center justify-between px-1 mb-2.5">
        <span class="text-[10px] font-semibold uppercase tracking-widest text-neutral-400">Agenda de hoy</span>
        <span class="text-[11px] font-semibold bg-neutral-100 text-neutral-700 px-2.5 py-0.5 rounded-full tabular">${+(todayMins / 60).toFixed(1)}h</span>
      </div>
    `;

    if (todayBlocks.length === 0 && todayRoutines.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'p-4 rounded-2xl bg-neutral-50 text-center text-[12px] text-neutral-400';
      empty.textContent = 'Sin bloques hoy';
      body.appendChild(empty);
      return;
    }

    if (todayBlocks.length > 0) {
      const docIds = new Set((state.documents || []).map((d) => d.id));
      const itemsWrap = document.createElement('div');
      itemsWrap.className = 'space-y-2';
      todayBlocks.forEach((b) => {
        const pal = BLOCK_COLORS[b.color] || BLOCK_COLORS.toad;
        const hasDoc = Boolean(b.docId && docIds.has(b.docId));
        const wrap = document.createElement('div');
        wrap.className = 'w-full flex items-center gap-1.5 p-2 rounded-2xl bg-neutral-50 hover:bg-neutral-100 transition';
        wrap.innerHTML = `
          <button type="button" data-action="cal-edit-block" data-block-id="${escapeHtml(b.id)}" class="flex-1 min-w-0 flex items-center gap-2.5 text-left">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${pal.bg}"></span>
            <div class="min-w-0 flex-1">
              <div class="text-[12.5px] font-semibold text-neutral-900 truncate">${escapeHtml(b.emoji || '⭐')} ${escapeHtml(b.title)}</div>
              <div class="text-[11px] text-neutral-500 tabular">${minsToTime(b.start)} – ${minsToTime(b.end)}</div>
            </div>
          </button>
          ${hasDoc ? `<button type="button" data-action="cal-open-doc" data-doc-id="${escapeHtml(b.docId)}" class="shrink-0 px-2 py-1 rounded-full bg-white border border-neutral-200 hover:border-neutral-900 text-[10px] font-semibold text-neutral-700 hover:text-neutral-950 transition" title="Abrir documento vinculado">↗ Doc</button>` : ''}
        `;
        itemsWrap.appendChild(wrap);
      });
      body.appendChild(itemsWrap);
    }

    if (todayRoutines.length > 0) {
      const rtnHeader = document.createElement('div');
      rtnHeader.className = 'flex items-center justify-between px-1 mt-3.5 mb-2';
      rtnHeader.innerHTML = `
        <span class="text-[10px] font-semibold uppercase tracking-widest text-neutral-400">Rutinas de hoy</span>
        <span class="text-[10px] font-medium text-neutral-400">${todayRoutines.length}</span>
      `;
      body.appendChild(rtnHeader);

      const rtnWrap = document.createElement('div');
      rtnWrap.className = 'space-y-1.5';
      todayRoutines.forEach((r) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.dataset.action = 'edit-routine';
        row.dataset.routineId = r.routineId;
        row.className = 'w-full flex items-center gap-2 px-2.5 py-2 rounded-2xl border border-dashed border-neutral-300 bg-white hover:bg-neutral-50 text-left transition';
        row.innerHTML = `
          <svg class="w-3.5 h-3.5 text-neutral-700 shrink-0 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
          </svg>
          <span class="text-[11px] font-bold text-neutral-900 tabular shrink-0">${minsToTime(r.start)}</span>
          <span class="text-[12px] font-medium text-neutral-700 truncate flex-1">${escapeHtml(r.title)}</span>
        `;
        rtnWrap.appendChild(row);
      });
      body.appendChild(rtnWrap);
    }
    return;
  }

  // Tab: Resumen semanal
  const weekSet = new Set(getWeekDates(focusDate));
  const weekBlocks = (state.calendarBlocks || []).filter((b) => weekSet.has(b.date));
  const totalMins = weekBlocks.reduce((acc, b) => acc + Math.max(0, b.end - b.start), 0);

  body.innerHTML = `
    <div class="flex items-center justify-between px-1 mb-2.5">
      <span class="text-[10px] font-semibold uppercase tracking-widest text-neutral-400">Horas esta semana</span>
      <span class="text-[11px] font-semibold bg-neutral-100 text-neutral-700 px-2.5 py-0.5 rounded-full tabular">${+(totalMins / 60).toFixed(1)}h</span>
    </div>
  `;

  const byColor = new Map();
  weekBlocks.forEach((b) => {
    const key = Object.hasOwn(BLOCK_COLORS, b.color) ? b.color : 'toad';
    byColor.set(key, (byColor.get(key) || 0) + Math.max(0, b.end - b.start));
  });

  const entries = [...byColor.entries()].sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'p-4 rounded-2xl bg-neutral-50 text-center text-[12px] text-neutral-400';
    empty.textContent = 'Sin bloques esta semana';
    body.appendChild(empty);
    return;
  }

  const cardsWrap = document.createElement('div');
  cardsWrap.className = 'space-y-2';
  entries.forEach(([cKey, mins]) => {
    const pal = BLOCK_COLORS[cKey] || BLOCK_COLORS.toad;
    const hrs = +(mins / 60).toFixed(1);
    const pct = totalMins ? Math.round((mins / totalMins) * 100) : 0;
    const card = document.createElement('div');
    card.className = 'p-3 rounded-2xl bg-neutral-50 space-y-1.5';
    card.innerHTML = `
      <div class="flex items-center justify-between text-[12px]">
        <span class="flex items-center gap-2 font-semibold text-neutral-900">
          <span class="w-2.5 h-2.5 rounded-full" style="background:${pal.bg}"></span>
          ${escapeHtml(pal.name)}
        </span>
        <span class="font-semibold text-neutral-600 tabular">${hrs}h (${pct}%)</span>
      </div>
      <div class="w-full h-1.5 rounded-full bg-neutral-200 overflow-hidden">
        <div class="h-full rounded-full" style="width:${pct}%; background:${pal.bg}"></div>
      </div>
    `;
    cardsWrap.appendChild(card);
  });
  body.appendChild(cardsWrap);
}

function updateCalendarHeader() {
  const metaEl = document.getElementById('calHeaderMeta');
  const titleEl = document.getElementById('calHeaderTitle');
  if (!metaEl || !titleEl) return;

  const mon = getMonday(focusDate);
  const sun = addDays(mon, 6);

  if (calendarView === 'week') {
    const thu = addDays(mon, 3);
    metaEl.textContent = `SEMANA ${getIsoWeekNumber(mon)} · ${MONTH_NAMES[thu.getMonth()].toUpperCase()} ${thu.getFullYear()}`;
    titleEl.textContent = mon.getMonth() === sun.getMonth()
      ? `${MONTH_NAMES[mon.getMonth()]} ${mon.getFullYear()}`
      : `${MONTH_NAMES[mon.getMonth()].slice(0, 3)}${mon.getFullYear() !== sun.getFullYear() ? ' ' + mon.getFullYear() : ''} – ${MONTH_NAMES[sun.getMonth()].slice(0, 3)} ${sun.getFullYear()}`;
  } else {
    metaEl.textContent = `VISTA MENSUAL · ${focusDate.getFullYear()}`;
    titleEl.textContent = `${MONTH_NAMES[focusDate.getMonth()]} ${focusDate.getFullYear()}`;
  }
}

function createWeekBlockElement(block, colIndex, totalCols, hourH, state) {
  const pal = BLOCK_COLORS[block.color] || BLOCK_COLORS.toad;
  const top = ((block.start - viewStart * 60) / 60) * hourH;
  const height = Math.max(30, ((block.end - block.start) / 60) * hourH - 6);
  const widthPct = 100 / totalCols;
  const leftPct = colIndex * widthPct;

  const el = document.createElement('div');
  el.className = `rubber-block ${pal.darkText ? 'dark-text' : ''} ${selectedBlockId === block.id ? 'selected' : ''} ${lastLandedId === block.id ? 'rubber-land' : ''}`;
  el.dataset.action = 'cal-edit-block';
  el.dataset.blockId = block.id;
  el.style.top = `${top + 2}px`;
  el.style.height = `${height}px`;
  el.style.left = `calc(${leftPct}% + 3px)`;
  el.style.width = `calc(${widthPct}% - 6px)`;
  el.style.zIndex = String(12 + colIndex);
  applyBlockVars(el, pal);

  const isShort = height < 48;
  const linkedDoc = block.docId ? (state.documents || []).find((d) => d.id === block.docId) : null;
  const linkedProj = block.projectId ? (state.projects || []).find((p) => p.id === block.projectId) : null;

  let linkChipHtml = '';
  if (!isShort && linkedDoc) {
    linkChipHtml = `
      <div>
        <button type="button" class="block-link-chip" data-action="cal-open-doc" data-doc-id="${escapeHtml(linkedDoc.id)}" title="Abrir documento: ${escapeHtml(linkedDoc.title || 'Sin título')}">
          <span class="truncate">↗ ${escapeHtml(linkedDoc.title || 'Documento')}</span>
        </button>
      </div>
    `;
  } else if (!isShort && linkedProj) {
    linkChipHtml = `
      <div>
        <button type="button" class="block-link-chip" data-action="cal-open-project" data-project-id="${escapeHtml(linkedProj.id)}" title="Abrir proyecto: ${escapeHtml(linkedProj.name)}">
          <span class="truncate">▸ ${escapeHtml(linkedProj.name)}</span>
        </button>
      </div>
    `;
  }

  const bellHtml = block.remind
    ? `<span class="block-remind-badge" title="Aviso overlay activo"><svg class="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/></svg></span>`
    : '';

  el.innerHTML = `
    <div class="flex flex-col h-full justify-start pointer-events-none overflow-hidden">
      <div class="flex items-center gap-1 min-w-0">
        <span class="emoji-bubble">${escapeHtml(block.emoji || '⭐')}</span>
        <span class="text-[11.5px] font-bold leading-tight truncate flex-1">${escapeHtml(block.title)}</span>
        ${bellHtml}
      </div>
      ${!isShort ? `
        <div class="text-[10px] font-semibold tabular opacity-90 mt-0.5 pl-0.5 truncate">${minsToTime(block.start)} – ${minsToTime(block.end)}</div>
      ` : ''}
      ${linkChipHtml}
    </div>
    <div class="resize-handle"><div class="resize-pill"></div></div>
  `;

  return el;
}

function createWeekRoutineElement(item, colIndex, totalCols, hourH) {
  const top = ((item.start - viewStart * 60) / 60) * hourH;
  const height = Math.max(26, ((item.end - item.start) / 60) * hourH - 6);
  const widthPct = 100 / totalCols;
  const leftPct = colIndex * widthPct;

  const el = document.createElement('div');
  el.className = 'routine-cal-block';
  el.dataset.action = 'edit-routine';
  el.dataset.routineId = item.routineId;
  el.title = `Rutina: ${item.title} (${minsToTime(item.start)})`;
  el.style.top = `${top + 2}px`;
  el.style.height = `${height}px`;
  el.style.left = `calc(${leftPct}% + 3px)`;
  el.style.width = `calc(${widthPct}% - 6px)`;
  el.style.zIndex = String(10 + colIndex);

  el.innerHTML = `
    <div class="flex items-center gap-1 min-w-0 pointer-events-none">
      <svg class="w-3 h-3 text-neutral-900 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
      </svg>
      <span class="text-[10.5px] font-bold text-neutral-950 truncate flex-1">${escapeHtml(item.title)}</span>
    </div>
    ${height >= 42 ? `<div class="text-[9.5px] font-semibold text-neutral-500 tabular mt-0.5 pointer-events-none">${minsToTime(item.start)}</div>` : ''}
  `;
  return el;
}

function renderWeekView(state, calSettings) {
  const hourH = getHourHeight();
  const mon = getMonday(focusDate);
  const todayStr = formatLocalDate(new Date());
  const weekDates = getWeekDates(focusDate);
  const weekSet = new Set(weekDates);
  const blocks = state.calendarBlocks || [];
  const vis = blocks.filter((b) => weekSet.has(b.date));
  const projectedRoutines = calSettings.showRoutines
    ? projectRoutinesToDates(state.routines || [], weekDates, 30)
    : [];
  const allVisible = [...vis, ...projectedRoutines];

  viewStart = Math.min(calSettings.startHour, ...allVisible.map((b) => Math.floor(b.start / 60)));
  viewEnd = Math.max(calSettings.endHour, ...allVisible.map((b) => Math.ceil(b.end / 60)));
  const totalHours = Math.max(1, viewEnd - viewStart);
  const totalHeight = totalHours * hourH;

  const headerEl = document.getElementById('calWeekDaysHeader');
  if (headerEl) {
    headerEl.innerHTML = '';
    for (let i = 0; i < 7; i += 1) {
      const d = addDays(mon, i);
      const iso = weekDates[i];
      const isToday = iso === todayStr;

      const colHead = document.createElement('div');
      colHead.className = 'flex flex-col items-center justify-center gap-1 py-1';
      colHead.innerHTML = `
        <span class="text-[10px] font-semibold tracking-widest uppercase ${isToday ? 'text-neutral-950' : 'text-neutral-400'}">${DAY_SHORT[i]}</span>
        <span class="w-7 h-7 rounded-full flex items-center justify-center text-[13.5px] font-bold tabular ${
          isToday ? 'bg-neutral-950 text-white shadow-sm' : 'text-neutral-900'
        }">${d.getDate()}</span>
      `;
      headerEl.appendChild(colHead);
    }
  }

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const showNow = nowMins >= viewStart * 60 && nowMins <= viewEnd * 60;
  const nowTop = ((nowMins - viewStart * 60) / 60) * hourH;

  const timeAxis = document.getElementById('calTimeAxis');
  if (timeAxis) {
    timeAxis.style.height = `${totalHeight}px`;
    timeAxis.innerHTML = '';
    for (let h = viewStart; h <= viewEnd; h += 1) {
      const top = (h - viewStart) * hourH;
      const label = document.createElement('div');
      label.className = 'absolute right-2 text-[10.5px] font-semibold text-neutral-400 tabular leading-none';
      label.style.top = `${h === viewStart ? 2 : h === viewEnd ? top - 11 : top - 5}px`;
      label.textContent = `${String(h).padStart(2, '0')}:00`;
      timeAxis.appendChild(label);
    }

    if (showNow && weekDates.includes(todayStr)) {
      const pill = document.createElement('div');
      pill.className = 'absolute right-1.5 z-30 bg-neutral-950 text-white text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full tabular leading-none';
      pill.style.top = `${nowTop - 7}px`;
      pill.textContent = minsToTime(nowMins);
      timeAxis.appendChild(pill);
    }
  }

  const colsEl = document.getElementById('calWeekColumns');
  if (!colsEl) return;
  colsEl.style.height = `${totalHeight}px`;
  colsEl.innerHTML = '';

  weekDates.forEach((iso) => {
    const isToday = iso === todayStr;
    const lane = document.createElement('div');
    lane.className = `day-lane h-full ${isToday ? 'is-today' : ''}`;
    lane.dataset.action = 'cal-lane-click';
    lane.dataset.date = iso;

    for (let h = 1; h < totalHours; h += 1) {
      const g = document.createElement('div');
      g.className = 'hour-guide';
      g.style.top = `${h * hourH}px`;
      lane.appendChild(g);
    }
    for (let h = 0; h < totalHours; h += 1) {
      const hg = document.createElement('div');
      hg.className = 'half-hour-guide';
      hg.style.top = `${h * hourH + hourH / 2}px`;
      lane.appendChild(hg);
    }

    const dayItems = [
      ...blocks.filter((b) => b.date === iso),
      ...projectedRoutines.filter((r) => r.date === iso).map((r) => ({ ...r, isRoutine: true }))
    ];
    computeOverlapLayout(dayItems).forEach(({ block, colIndex, totalCols }) => {
      lane.appendChild(
        block.isRoutine
          ? createWeekRoutineElement(block, colIndex, totalCols, hourH)
          : createWeekBlockElement(block, colIndex, totalCols, hourH, state)
      );
    });

    if (isToday && showNow) {
      const line = document.createElement('div');
      line.className = 'absolute left-0 right-0 z-30 pointer-events-none flex items-center';
      line.style.top = `${nowTop - 3}px`;
      line.innerHTML = `
        <span class="w-1.5 h-1.5 rounded-full bg-neutral-950 -ml-0.5 shrink-0"></span>
        <span class="flex-1 h-[1.5px] bg-neutral-950"></span>
      `;
      lane.appendChild(line);
    }

    colsEl.appendChild(lane);
  });
}

function renderMonthView(state, calSettings) {
  const grid = document.getElementById('calMonthGrid');
  if (!grid) return;
  grid.innerHTML = '';

  const cells = getMonthGridDates(focusDate.getFullYear(), focusDate.getMonth());
  const todayStr = formatLocalDate(new Date());
  const blocks = state.calendarBlocks || [];
  const projectedRoutines = calSettings.showRoutines
    ? projectRoutinesToDates(state.routines || [], cells.map((c) => c.date), 30)
    : [];

  cells.forEach((cell) => {
    const isToday = cell.date === todayStr;
    const tile = document.createElement('div');
    tile.className = `month-tile ${isToday ? 'is-today' : ''} ${!cell.isCurrentMonth ? 'is-other-month' : ''}`;
    tile.dataset.action = 'cal-add-on-date';
    tile.dataset.date = cell.date;
    tile.dataset.monthDate = cell.date;

    const head = document.createElement('div');
    head.className = 'flex items-center justify-between';
    head.innerHTML = `
      <span data-cal-jump-date="${cell.date}" class="w-6 h-6 rounded-full flex items-center justify-center text-[11.5px] font-bold tabular cursor-pointer ${
        isToday ? 'bg-neutral-950 text-white' : 'text-neutral-900 hover:bg-neutral-200/70'
      }" title="Doble clic para ver semana">${cell.day}</span>
      <button type="button" data-action="cal-add-on-date" data-date="${cell.date}" class="w-5 h-5 rounded-full hover:bg-neutral-200 text-neutral-500 hover:text-neutral-950 text-[13px] flex items-center justify-center transition" title="Añadir bloque">+</button>
    `;
    tile.appendChild(head);

    const dayItems = [
      ...blocks.filter((b) => b.date === cell.date),
      ...projectedRoutines.filter((r) => r.date === cell.date).map((r) => ({ ...r, isRoutine: true }))
    ].sort((a, b) => a.start - b.start);

    const listWrap = document.createElement('div');
    listWrap.className = 'space-y-1 flex-1 min-h-0 overflow-hidden';
    dayItems.slice(0, 3).forEach((item) => {
      if (item.isRoutine) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'month-routine-pill w-full text-left';
        pill.dataset.action = 'edit-routine';
        pill.dataset.routineId = item.routineId;
        pill.innerHTML = `
          <span class="truncate flex-1">🔔 ${escapeHtml(item.title)}</span>
          <span class="text-[9.5px] tabular text-neutral-500 shrink-0">${minsToTime(item.start)}</span>
        `;
        listWrap.appendChild(pill);
        return;
      }

      const pal = BLOCK_COLORS[item.color] || BLOCK_COLORS.toad;
      const pill = document.createElement('div');
      pill.className = `month-rubber-pill ${pal.darkText ? 'dark-text' : ''}`;
      pill.dataset.action = 'cal-edit-block';
      pill.dataset.blockId = item.id;
      applyBlockVars(pill, pal);
      pill.innerHTML = `
        <span class="truncate flex-1">${escapeHtml(item.emoji || '⭐')} ${escapeHtml(item.title)}</span>
        <span class="text-[9.5px] tabular opacity-85 shrink-0">${minsToTime(item.start)}</span>
      `;
      listWrap.appendChild(pill);
    });

    if (dayItems.length > 3) {
      const more = document.createElement('div');
      more.className = 'text-[10px] font-semibold text-neutral-500 px-1 tabular';
      more.textContent = `+${dayItems.length - 3} más`;
      listWrap.appendChild(more);
    }

    tile.appendChild(listWrap);
    grid.appendChild(tile);
  });
}

export function renderCalendarView() {
  const state = getState();
  const calSettings = getCalendarSettings();

  updateCalendarHeader();
  document.getElementById('calViewBtnWeek')?.classList.toggle('active', calendarView === 'week');
  document.getElementById('calViewBtnMonth')?.classList.toggle('active', calendarView === 'month');
  syncCalendarDockUI();

  const weekWrap = document.getElementById('calWeekContainer');
  const monthWrap = document.getElementById('calMonthContainer');

  if (calendarView === 'week') {
    weekWrap?.classList.remove('hidden');
    weekWrap?.classList.add('flex');
    monthWrap?.classList.add('hidden');
    monthWrap?.classList.remove('flex');
    renderWeekView(state, calSettings);
  } else {
    weekWrap?.classList.add('hidden');
    weekWrap?.classList.remove('flex');
    monthWrap?.classList.remove('hidden');
    monthWrap?.classList.add('flex');
    renderMonthView(state, calSettings);
  }

  lastLandedId = null;
}

function renderModalPickers() {
  const preview = document.getElementById('calEmojiPreview');
  if (preview) preview.textContent = modalEmoji;

  const eWrap = document.getElementById('calEmojiPicker');
  if (eWrap) {
    eWrap.innerHTML = CALENDAR_EMOJI_LIST.map((em) => `
      <button type="button" data-action="cal-pick-emoji" data-emoji="${em}" class="h-8 rounded-xl text-[15px] flex items-center justify-center transition ${
        modalEmoji === em ? 'bg-neutral-950 scale-105' : 'bg-neutral-50 hover:bg-neutral-100'
      }">${em}</button>
    `).join('');
  }

  const cWrap = document.getElementById('calColorPicker');
  if (cWrap) {
    cWrap.innerHTML = '';
    Object.entries(BLOCK_COLORS).forEach(([key, pal]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = pal.name;
      btn.dataset.action = 'cal-pick-color';
      btn.dataset.color = key;
      btn.className = `color-marble ${modalColor === key ? 'active' : ''}`;
      applyBlockVars(btn, pal);
      cWrap.appendChild(btn);
    });
  }
}

function populateModalRelations(selectedProjectId, selectedDocId) {
  const state = getState();
  const projSelect = document.getElementById('calBlockProject');
  const docSelect = document.getElementById('calBlockDoc');

  if (projSelect) {
    const opts = ['<option value="">Sin proyecto</option>'];
    (state.projects || []).forEach((p) => {
      opts.push(`<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`);
    });
    projSelect.innerHTML = opts.join('');
    projSelect.value = selectedProjectId || '';
  }

  if (docSelect) {
    const opts = ['<option value="">Sin documento</option>'];
    (state.documents || [])
      .filter((d) => !d.archived)
      .forEach((d) => {
        opts.push(`<option value="${escapeHtml(d.id)}">${escapeHtml(d.title || 'Sin título')}</option>`);
      });
    docSelect.innerHTML = opts.join('');
    docSelect.value = selectedDocId || '';
  }
}

export function openCalendarBlockModal(block = null, defaults = {}) {
  modalBlockId = block ? block.id : null;
  modalColor = block ? (BLOCK_COLORS[block.color] ? block.color : 'toad') : (defaults.color || 'toad');
  modalEmoji = block ? (block.emoji || '💻') : (defaults.emoji || '💻');
  modalRemind = block ? Boolean(block.remind) : Boolean(defaults.remind);

  const idInput = document.getElementById('calBlockId');
  const titleInput = document.getElementById('calBlockTitle');
  const noteInput = document.getElementById('calBlockNote');
  const dateInput = document.getElementById('calBlockDate');
  const startInput = document.getElementById('calBlockStart');
  const endInput = document.getElementById('calBlockEnd');
  const heading = document.getElementById('calBlockModalHeading');
  const deleteBtn = document.getElementById('calBlockDeleteBtn');
  const remindSwitch = document.getElementById('calBlockRemindSwitch');
  const errorEl = document.getElementById('calBlockFormError');

  const startMins = block ? block.start : (defaults.start ?? 9 * 60);
  const endMins = block ? block.end : (defaults.end ?? Math.min(1440, startMins + 60));

  if (idInput) idInput.value = block ? block.id : '';
  if (titleInput) titleInput.value = block ? block.title : (defaults.title || '');
  if (noteInput) noteInput.value = block ? (block.note || '') : (defaults.note || '');
  if (dateInput) dateInput.value = block ? block.date : (defaults.date || formatLocalDate(focusDate));
  if (startInput) startInput.value = minsToTime(startMins);
  if (endInput) endInput.value = endMins >= 1440 ? '00:00' : minsToTime(endMins);

  if (heading) heading.textContent = block ? 'Editar bloque' : 'Nuevo bloque';
  deleteBtn?.classList.toggle('hidden', !block);
  remindSwitch?.classList.toggle('active', modalRemind);

  if (errorEl) {
    errorEl.textContent = '';
    errorEl.classList.add('hidden');
  }

  populateModalRelations(block?.projectId || defaults.projectId || '', block?.docId || defaults.docId || '');
  renderModalPickers();

  const modal = document.getElementById('calendarBlockModal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
  setTimeout(() => titleInput?.focus(), 40);
}

export function closeCalendarBlockModal() {
  modalBlockId = null;
  const modal = document.getElementById('calendarBlockModal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

function submitCalendarBlockForm() {
  const titleInput = document.getElementById('calBlockTitle');
  const noteInput = document.getElementById('calBlockNote');
  const dateInput = document.getElementById('calBlockDate');
  const startInput = document.getElementById('calBlockStart');
  const endInput = document.getElementById('calBlockEnd');
  const projSelect = document.getElementById('calBlockProject');
  const docSelect = document.getElementById('calBlockDoc');
  const errorEl = document.getElementById('calBlockFormError');

  const start = timeToMins(startInput?.value || '');
  let end = timeToMins(endInput?.value || '');
  if (end === 0 && start !== null && start > 0) {
    end = 1440;
  }

  const payload = {
    emoji: modalEmoji,
    title: titleInput?.value || '',
    note: noteInput?.value || '',
    date: dateInput?.value || '',
    start: start ?? -1,
    end: end ?? -1,
    color: modalColor,
    projectId: projSelect?.value || null,
    docId: docSelect?.value || null,
    remind: modalRemind
  };

  const res = modalBlockId
    ? updateCalendarBlockAction(modalBlockId, payload)
    : createCalendarBlockAction(payload);

  if (res.error) {
    if (errorEl) {
      errorEl.textContent = res.error;
      errorEl.classList.remove('hidden');
    }
    return;
  }

  selectedBlockId = res.block.id;
  lastLandedId = res.block.id;
  const wasEdit = Boolean(modalBlockId);
  const settings = getCalendarSettings();
  closeCalendarBlockModal();
  playCalendarSound('land', settings.sound);
  renderCalendarView();
  showCalendarToast(wasEdit ? 'Bloque actualizado' : 'Bloque creado');
}

function setCalendarViewMode(view) {
  calendarView = view === 'month' ? 'month' : 'week';
  playCalendarSound('tick', getCalendarSettings().sound);
  renderCalendarView();
  if (calendarView === 'week') {
    setTimeout(() => scrollCalendarToHour(8), 20);
  }
}

export function handleCalendarAction(action, targetEl, event) {
  const clickSensitive = new Set(['cal-edit-block', 'cal-use-template', 'cal-lane-click', 'cal-add-on-date']);
  if (clickSensitive.has(action) && Date.now() < suppressClickUntil) {
    return true;
  }

  const state = getState();
  const settings = getCalendarSettings();

  switch (action) {
    case 'new-calendar-block':
      openCalendarBlockModal(null);
      return true;

    case 'cal-prev':
      focusDate = calendarView === 'week'
        ? addDays(focusDate, -7)
        : new Date(focusDate.getFullYear(), focusDate.getMonth() - 1, 1);
      playCalendarSound('tick', settings.sound);
      renderCalendarView();
      if (calendarSidebarTab === 'summary') {
        const list = document.getElementById('sidebarList');
        if (list) {
          list.innerHTML = '';
          renderCalendarSidebar(list, state);
        }
      }
      return true;

    case 'cal-next':
      focusDate = calendarView === 'week'
        ? addDays(focusDate, 7)
        : new Date(focusDate.getFullYear(), focusDate.getMonth() + 1, 1);
      playCalendarSound('tick', settings.sound);
      renderCalendarView();
      if (calendarSidebarTab === 'summary') {
        const list = document.getElementById('sidebarList');
        if (list) {
          list.innerHTML = '';
          renderCalendarSidebar(list, state);
        }
      }
      return true;

    case 'cal-today':
      focusDate = new Date();
      playCalendarSound('tick', settings.sound);
      renderCalendarView();
      if (calendarSidebarTab === 'summary') {
        const list = document.getElementById('sidebarList');
        if (list) {
          list.innerHTML = '';
          renderCalendarSidebar(list, state);
        }
      }
      if (calendarView === 'week') {
        setTimeout(() => scrollCalendarToHour(8), 20);
      }
      return true;

    case 'cal-set-view':
      setCalendarViewMode(targetEl.dataset.view);
      return true;

    case 'cal-toggle-view':
      setCalendarViewMode(calendarView === 'week' ? 'month' : 'week');
      return true;

    case 'cal-cycle-scale': {
      const order = ['compact', 'normal', 'large'];
      const cur = settings.scale;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      playCalendarSound('tick', settings.sound);
      updateCalendarSetting('scale', next);
      const label = next === 'compact' ? 'Compacto' : next === 'large' ? 'Amplio' : 'Normal';
      showCalendarToast(`Escala: ${label}`);
      return true;
    }

    case 'cal-undo':
      if (undoCalendarAction()) {
        playCalendarSound('tick', settings.sound);
        showCalendarToast('Cambio deshecho');
      } else {
        showCalendarToast('Nada que deshacer');
      }
      return true;

    case 'cal-toggle-sound': {
      const next = !settings.sound;
      updateCalendarSetting('sound', next);
      if (next) playCalendarSound('tick', true);
      showCalendarToast(next ? 'Sonidos activados' : 'Sonidos silenciados');
      return true;
    }

    case 'cal-toggle-routines': {
      const next = !settings.showRoutines;
      playCalendarSound('tick', settings.sound);
      updateCalendarSetting('showRoutines', next);
      showCalendarToast(next ? 'Rutinas visibles' : 'Rutinas ocultas');
      return true;
    }

    case 'cal-sidebar-tab': {
      const tab = targetEl.dataset.sbTab;
      if (tab === 'templates' || tab === 'today' || tab === 'summary') {
        calendarSidebarTab = tab;
        playCalendarSound('tick', settings.sound);
        const list = document.getElementById('sidebarList');
        if (list) {
          list.innerHTML = '';
          renderCalendarSidebar(list, state);
        }
      }
      return true;
    }

    case 'cal-use-template': {
      const tpl = (state.calendarTemplates || []).find((t) => t.id === targetEl.dataset.templateId);
      if (!tpl) return true;
      const start = 9 * 60;
      const end = Math.min(1440, start + (Number(tpl.duration) || 60));
      openCalendarBlockModal(null, {
        emoji: tpl.emoji,
        title: tpl.title,
        color: tpl.color,
        date: formatLocalDate(focusDate),
        start,
        end
      });
      return true;
    }

    case 'cal-edit-block': {
      const blk = (state.calendarBlocks || []).find((b) => b.id === targetEl.dataset.blockId);
      if (!blk) return true;
      selectedBlockId = blk.id;
      renderCalendarView();
      openCalendarBlockModal(blk);
      return true;
    }

    case 'cal-add-on-date': {
      if (event?.target?.closest?.('[data-cal-jump-date]')) return true;
      const iso = targetEl.dataset.date || formatLocalDate(focusDate);
      openCalendarBlockModal(null, { date: iso, start: 9 * 60, end: 10 * 60 });
      return true;
    }

    case 'cal-lane-click': {
      if (event?.target?.closest?.('.rubber-block')) return true;
      const iso = targetEl.dataset.date;
      if (!iso || !event) return true;
      const rect = targetEl.getBoundingClientRect();
      const hourH = getHourHeight();
      const rawMins = viewStart * 60 + ((event.clientY - rect.top) / hourH) * 60;
      const snapped = snapMinutes(rawMins, settings.snap);
      const { start, end } = clampBlockRange(snapped, snapped + 60, viewStart * 60, viewEnd * 60, settings.snap);
      openCalendarBlockModal(null, { date: iso, start, end });
      return true;
    }

    case 'cal-pick-emoji':
      modalEmoji = targetEl.dataset.emoji || '💻';
      playCalendarSound('tick', settings.sound);
      renderModalPickers();
      return true;

    case 'cal-pick-color':
      if (BLOCK_COLORS[targetEl.dataset.color]) {
        modalColor = targetEl.dataset.color;
        playCalendarSound('tick', settings.sound);
        renderModalPickers();
      }
      return true;

    case 'cal-quick-dur': {
      const dur = Number(targetEl.dataset.dur);
      const startInput = document.getElementById('calBlockStart');
      const endInput = document.getElementById('calBlockEnd');
      const startMins = timeToMins(startInput?.value || '');
      if (startMins === null || !Number.isFinite(dur) || !endInput) return true;
      const nextEnd = Math.min(1440, startMins + dur);
      endInput.value = nextEnd >= 1440 ? '00:00' : minsToTime(nextEnd);
      playCalendarSound('tick', settings.sound);
      return true;
    }

    case 'cal-toggle-modal-remind':
      modalRemind = !modalRemind;
      document.getElementById('calBlockRemindSwitch')?.classList.toggle('active', modalRemind);
      playCalendarSound('tick', settings.sound);
      return true;

    case 'cal-delete-block':
      if (modalBlockId && deleteCalendarBlockAction(modalBlockId)) {
        if (selectedBlockId === modalBlockId) selectedBlockId = null;
        closeCalendarBlockModal();
        playCalendarSound('delete', settings.sound);
        showCalendarToast('Bloque eliminado');
      }
      return true;

    case 'cal-close-modal':
      closeCalendarBlockModal();
      return true;

    case 'cal-open-doc':
      event?.stopPropagation();
      if (targetEl.dataset.docId) {
        openLinkedDocument(targetEl.dataset.docId);
      }
      return true;

    case 'cal-open-project':
      event?.stopPropagation();
      if (targetEl.dataset.projectId) {
        openLinkedProject(targetEl.dataset.projectId);
      }
      return true;

    default:
      return false;
  }
}

export function handleCalendarKeydown(e) {
  const state = getState();
  if (!isCalendarActive() || state.windowMode !== 'studio' || isAnyModalOpen()) return;

  const active = document.activeElement;
  const tag = active?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active?.isContentEditable) {
    return;
  }

  const settings = getCalendarSettings();

  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (undoCalendarAction()) {
      playCalendarSound('tick', settings.sound);
      showCalendarToast('Cambio deshecho');
    } else {
      showCalendarToast('Nada que deshacer');
    }
    return;
  }

  if ((e.key === 'Delete' || e.key === 'Backspace') && selectedBlockId) {
    const exists = (state.calendarBlocks || []).some((b) => b.id === selectedBlockId);
    if (!exists) return;
    e.preventDefault();
    if (deleteCalendarBlockAction(selectedBlockId)) {
      selectedBlockId = null;
      playCalendarSound('delete', settings.sound);
      showCalendarToast('Bloque eliminado');
    }
  }
}

// =========================================================================
// MOTOR DE GESTOS TÁCTILES A 60 FPS (POINTER EVENTS + rAF + ABORTCONTROLLER)
// =========================================================================

function findClosestLane(colsContainer, clientX) {
  const lanes = Array.from(colsContainer.querySelectorAll('.day-lane'));
  let best = null;
  let bestDist = Infinity;
  for (const lane of lanes) {
    const r = lane.getBoundingClientRect();
    const d = Math.abs(clientX - (r.left + r.width / 2));
    if (d < bestDist) {
      bestDist = d;
      best = lane;
    }
  }
  return best;
}

function startWeekBlockDrag(e, block, sourceEl) {
  cancelActiveCalendarGesture();

  const colsContainer = document.getElementById('calWeekColumns');
  const scrollArea = document.getElementById('calWeekScrollArea');
  if (!colsContainer || !scrollArea) return;

  const settings = getCalendarSettings();
  const hourH = getHourHeight();
  const startX = e.clientX;
  const startY = e.clientY;
  const rect = sourceEl.getBoundingClientRect();
  const offsetX = startX - rect.left;
  const offsetY = startY - rect.top;
  const duration = Math.max(15, block.end - block.start);
  const pal = BLOCK_COLORS[block.color] || BLOCK_COLORS.toad;

  const controller = new AbortController();
  const { signal } = controller;

  let isDragging = false;
  let floatingEl = null;
  let ghostEl = null;
  let rafId = null;
  let landingTimer = null;
  let curX = rect.left;
  let curY = rect.top;
  let targetX = rect.left;
  let targetY = rect.top;
  let lastX = startX;
  let tilt = 0;
  let targetDate = block.date;
  let targetStart = block.start;
  let lastSnapKey = `${targetDate}_${targetStart}`;
  let activeLane = null;

  const cleanup = () => {
    controller.abort();
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (landingTimer !== null) {
      clearTimeout(landingTimer);
      landingTimer = null;
    }
    activeLane?.classList.remove('drag-target-lane');
    activeLane = null;
    sourceEl.classList.remove('is-dragging-source');
    document.body.classList.remove('is-dragging');
    floatingEl?.remove();
    floatingEl = null;
    ghostEl?.remove();
    ghostEl = null;
  };
  activeGestureCleanup = cleanup;

  const rafLoop = () => {
    if (!isDragging || signal.aborted) return;
    curX += (targetX - curX) * 0.45;
    curY += (targetY - curY) * 0.45;
    tilt *= 0.86;
    if (floatingEl) {
      floatingEl.style.transform = `translate3d(${curX}px, ${curY}px, 0) scale(1.04) rotate(${tilt.toFixed(2)}deg)`;
    }

    const saRect = scrollArea.getBoundingClientRect();
    if (curY < saRect.top + 48) scrollArea.scrollTop -= 8;
    else if (curY + rect.height > saRect.bottom - 48) scrollArea.scrollTop += 8;

    rafId = requestAnimationFrame(rafLoop);
  };

  const onMove = (ev) => {
    if (!isDragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
      isDragging = true;
      selectedBlockId = block.id;
      playCalendarSound('pickup', settings.sound);
      document.body.classList.add('is-dragging');
      sourceEl.classList.add('is-dragging-source');

      floatingEl = document.createElement('div');
      floatingEl.className = `floating-rubber-block ${pal.darkText ? 'dark-text' : ''}`;
      floatingEl.style.width = `${rect.width}px`;
      floatingEl.style.height = `${rect.height}px`;
      applyBlockVars(floatingEl, pal);
      floatingEl.innerHTML = `
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="emoji-bubble">${escapeHtml(block.emoji || '⭐')}</span>
          <span class="text-[11.5px] font-bold truncate">${escapeHtml(block.title)}</span>
        </div>
        <div class="text-[10px] font-semibold tabular opacity-90 mt-0.5">${minsToTime(block.start)} – ${minsToTime(block.end)}</div>
      `;
      document.body.appendChild(floatingEl);

      ghostEl = document.createElement('div');
      ghostEl.className = 'drop-ghost';
      ghostEl.style.setProperty('--ghost-color', pal.bg);
      ghostEl.style.setProperty('--ghost-bg', pal.glow);
      ghostEl.innerHTML = '<div class="drop-ghost-pill"></div>';
      colsContainer.appendChild(ghostEl);

      rafId = requestAnimationFrame(rafLoop);
    }

    if (!isDragging) return;

    targetX = ev.clientX - offsetX;
    targetY = ev.clientY - offsetY;
    const vx = ev.clientX - lastX;
    lastX = ev.clientX;
    const desiredTilt = Math.max(-4, Math.min(4, vx * 0.28));
    tilt += (desiredTilt - tilt) * 0.3;

    const colEl = findClosestLane(colsContainer, ev.clientX);
    if (!colEl) return;

    if (activeLane !== colEl) {
      activeLane?.classList.remove('drag-target-lane');
      activeLane = colEl;
      activeLane.classList.add('drag-target-lane');
    }

    targetDate = colEl.dataset.date || block.date;
    const colsRect = colsContainer.getBoundingClientRect();
    const colRect = colEl.getBoundingClientRect();
    const relY = (ev.clientY - offsetY) - colsRect.top;
    const rawMins = viewStart * 60 + (relY / hourH) * 60;
    const snapped = snapMinutes(rawMins, settings.snap);
    const maxStart = Math.min(1440, viewEnd * 60) - duration;
    targetStart = Math.max(viewStart * 60, Math.min(maxStart, snapped));

    const snapKey = `${targetDate}_${targetStart}`;
    if (snapKey !== lastSnapKey) {
      lastSnapKey = snapKey;
      playCalendarSound('tick', settings.sound);
    }

    const ghostTop = ((targetStart - viewStart * 60) / 60) * hourH + 2;
    const ghostHeight = Math.max(30, (duration / 60) * hourH - 6);
    ghostEl.style.left = `${colRect.left - colsRect.left + 3}px`;
    ghostEl.style.width = `${colRect.width - 6}px`;
    ghostEl.style.top = `${ghostTop}px`;
    ghostEl.style.height = `${ghostHeight}px`;
    const pill = ghostEl.querySelector('.drop-ghost-pill');
    if (pill) {
      pill.textContent = `${minsToTime(targetStart)} – ${minsToTime(targetStart + duration)}`;
    }
  };

  const onEnd = (ev) => {
    controller.abort();
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    if (ev.type === 'pointercancel' || !isDragging) {
      if (ev.type === 'pointercancel') suppressNextClick();
      cleanup();
      if (activeGestureCleanup === cleanup) activeGestureCleanup = null;
      return;
    }

    suppressNextClick();
    activeLane?.classList.remove('drag-target-lane');
    activeLane = null;
    document.body.classList.remove('is-dragging');

    const ghostRect = ghostEl.getBoundingClientRect();
    floatingEl.style.transition = 'transform 0.17s cubic-bezier(0.34, 1.56, 0.64, 1)';
    floatingEl.style.transform = `translate3d(${ghostRect.left}px, ${ghostRect.top}px, 0) scale(1) rotate(0deg)`;

    playCalendarSound('land', settings.sound);
    spawnCalendarSparks(
      ghostRect.left + ghostRect.width / 2,
      ghostRect.top + ghostRect.height / 2,
      pal.bg,
      settings.particles
    );

    const moved = block.date !== targetDate || block.start !== targetStart;
    landingTimer = setTimeout(() => {
      cleanup();
      if (activeGestureCleanup === cleanup) activeGestureCleanup = null;
      if (moved) {
        lastLandedId = block.id;
        moveCalendarBlockAction(block.id, { date: targetDate, start: targetStart });
      }
    }, 165);
  };

  window.addEventListener('pointermove', onMove, { signal });
  window.addEventListener('pointerup', onEnd, { signal });
  window.addEventListener('pointercancel', onEnd, { signal });
}

function startWeekBlockResize(e, block, el) {
  cancelActiveCalendarGesture();

  const colsContainer = document.getElementById('calWeekColumns');
  if (!colsContainer) return;

  const settings = getCalendarSettings();
  const hourH = getHourHeight();
  const controller = new AbortController();
  const { signal } = controller;

  let newEnd = block.end;
  const maxEnd = Math.min(1440, viewEnd * 60);
  const minEnd = Math.min(maxEnd, block.start + settings.snap);

  document.body.classList.add('is-resizing');
  el.style.overflow = 'visible';

  const pill = document.createElement('div');
  pill.className = 'drop-ghost-pill';
  pill.style.top = 'auto';
  pill.style.bottom = '-26px';
  pill.textContent = `${minsToTime(block.start)} – ${minsToTime(newEnd)}`;
  el.appendChild(pill);

  const cleanup = () => {
    controller.abort();
    document.body.classList.remove('is-resizing');
    el.style.overflow = 'hidden';
    pill.remove();
  };
  activeGestureCleanup = cleanup;

  const onMove = (ev) => {
    const relY = ev.clientY - colsContainer.getBoundingClientRect().top;
    const rawMins = viewStart * 60 + (relY / hourH) * 60;
    const snapped = snapMinutes(rawMins, settings.snap);
    const clamped = Math.min(maxEnd, Math.max(minEnd, snapped));
    if (clamped !== newEnd) {
      newEnd = clamped;
      playCalendarSound('tick', settings.sound);
    }
    el.style.height = `${Math.max(30, ((newEnd - block.start) / 60) * hourH - 6)}px`;
    pill.textContent = `${minsToTime(block.start)} – ${minsToTime(newEnd)}`;
  };

  const onEnd = (ev) => {
    const cancelled = ev.type === 'pointercancel';
    suppressNextClick();
    cleanup();
    if (activeGestureCleanup === cleanup) activeGestureCleanup = null;

    if (!cancelled && newEnd !== block.end) {
      lastLandedId = block.id;
      playCalendarSound('land', settings.sound);
      resizeCalendarBlockAction(block.id, newEnd);
    } else if (!cancelled) {
      renderCalendarView();
    }
  };

  window.addEventListener('pointermove', onMove, { signal });
  window.addEventListener('pointerup', onEnd, { signal });
  window.addEventListener('pointercancel', onEnd, { signal });
}

function startWeekPaintBlock(e, laneEl, isoDate) {
  cancelActiveCalendarGesture();

  const settings = getCalendarSettings();
  const hourH = getHourHeight();
  const laneRect = laneEl.getBoundingClientRect();
  const maxEnd = Math.min(1440, viewEnd * 60);
  const rawStart = viewStart * 60 + ((e.clientY - laneRect.top) / hourH) * 60;
  const anchorMins = Math.max(
    viewStart * 60,
    Math.min(maxEnd - settings.snap, snapMinutes(rawStart, settings.snap))
  );

  let startM = anchorMins;
  let endM = Math.min(maxEnd, anchorMins + settings.snap);
  let lastRangeKey = `${startM}_${endM}`;
  let moved = false;

  const preview = document.createElement('div');
  preview.className = 'drop-ghost';
  preview.style.left = '3px';
  preview.style.right = '3px';
  preview.innerHTML = '<div class="drop-ghost-pill"></div>';

  const updatePreview = () => {
    preview.style.top = `${((startM - viewStart * 60) / 60) * hourH + 2}px`;
    preview.style.height = `${Math.max(30, ((endM - startM) / 60) * hourH - 6)}px`;
    const pill = preview.querySelector('.drop-ghost-pill');
    if (pill) {
      pill.textContent = `${minsToTime(startM)} – ${minsToTime(endM)}`;
    }
  };

  const controller = new AbortController();
  const { signal } = controller;

  const cleanup = () => {
    controller.abort();
    preview.remove();
  };
  activeGestureCleanup = cleanup;

  const onMove = (ev) => {
    if (!moved && Math.abs(ev.clientY - e.clientY) > 5) {
      moved = true;
      laneEl.appendChild(preview);
      updatePreview();
    }
    if (!moved) return;

    const curRaw = viewStart * 60 + ((ev.clientY - laneRect.top) / hourH) * 60;
    const curSnap = Math.max(viewStart * 60, Math.min(maxEnd, snapMinutes(curRaw, settings.snap)));
    if (curSnap >= anchorMins) {
      startM = anchorMins;
      endM = Math.min(maxEnd, Math.max(anchorMins + settings.snap, curSnap));
    } else {
      startM = curSnap;
      endM = Math.max(curSnap + settings.snap, anchorMins);
    }

    const rangeKey = `${startM}_${endM}`;
    if (rangeKey !== lastRangeKey) {
      lastRangeKey = rangeKey;
      playCalendarSound('tick', settings.sound);
    }
    updatePreview();
  };

  const onEnd = (ev) => {
    const cancelled = ev.type === 'pointercancel';
    cleanup();
    if (activeGestureCleanup === cleanup) activeGestureCleanup = null;

    if (cancelled) {
      suppressNextClick();
      return;
    }
    if (moved) {
      suppressNextClick();
      playCalendarSound('pickup', settings.sound);
      openCalendarBlockModal(null, { date: isoDate, start: startM, end: endM });
    }
  };

  window.addEventListener('pointermove', onMove, { signal });
  window.addEventListener('pointerup', onEnd, { signal });
  window.addEventListener('pointercancel', onEnd, { signal });
}

function startTemplateDrag(e, tpl) {
  cancelActiveCalendarGesture();

  const settings = getCalendarSettings();
  const hourH = getHourHeight();
  const duration = Math.max(15, Number(tpl.duration) || 60);
  const pal = BLOCK_COLORS[tpl.color] || BLOCK_COLORS.toad;
  const startX = e.clientX;
  const startY = e.clientY;

  const colsContainer = document.getElementById('calWeekColumns');
  const scrollArea = document.getElementById('calWeekScrollArea');
  const controller = new AbortController();
  const { signal } = controller;

  let isDragging = false;
  let floatingEl = null;
  let ghostEl = null;
  let rafId = null;
  let curX = startX - 78;
  let curY = startY - 27;
  let targetX = curX;
  let targetY = curY;
  let lastX = startX;
  let tilt = 0;
  let dropDate = null;
  let dropStart = 9 * 60;
  let lastSnapKey = '';
  let activeLane = null;

  const cleanup = () => {
    controller.abort();
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    document.body.classList.remove('is-dragging');
    activeLane?.classList.remove('drag-target-lane');
    activeLane = null;
    document.querySelectorAll('.month-tile.drag-over-month').forEach((c) => c.classList.remove('drag-over-month'));
    floatingEl?.remove();
    floatingEl = null;
    ghostEl?.remove();
    ghostEl = null;
  };
  activeGestureCleanup = cleanup;

  const rafLoop = () => {
    if (!isDragging || signal.aborted) return;
    curX += (targetX - curX) * 0.45;
    curY += (targetY - curY) * 0.45;
    tilt *= 0.86;
    if (floatingEl) {
      floatingEl.style.transform = `translate3d(${curX}px, ${curY}px, 0) scale(1.04) rotate(${tilt.toFixed(2)}deg)`;
    }

    if (calendarView === 'week' && scrollArea && dropDate) {
      const saRect = scrollArea.getBoundingClientRect();
      if (curY < saRect.top + 48) scrollArea.scrollTop -= 8;
      else if (curY + 54 > saRect.bottom - 48) scrollArea.scrollTop += 8;
    }

    rafId = requestAnimationFrame(rafLoop);
  };

  const onMove = (ev) => {
    if (!isDragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
      isDragging = true;
      playCalendarSound('pickup', settings.sound);
      document.body.classList.add('is-dragging');

      floatingEl = document.createElement('div');
      floatingEl.className = `floating-rubber-block ${pal.darkText ? 'dark-text' : ''}`;
      floatingEl.style.width = '156px';
      floatingEl.style.height = '54px';
      applyBlockVars(floatingEl, pal);
      floatingEl.innerHTML = `
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="emoji-bubble">${escapeHtml(tpl.emoji || '💻')}</span>
          <span class="text-[12px] font-bold truncate">${escapeHtml(tpl.title)}</span>
        </div>
        <div class="text-[10px] font-semibold opacity-90 mt-0.5 tabular">${duration} min</div>
      `;
      document.body.appendChild(floatingEl);

      if (calendarView === 'week' && colsContainer) {
        ghostEl = document.createElement('div');
        ghostEl.className = 'drop-ghost hidden';
        ghostEl.style.setProperty('--ghost-color', pal.bg);
        ghostEl.style.setProperty('--ghost-bg', pal.glow);
        ghostEl.innerHTML = '<div class="drop-ghost-pill"></div>';
        colsContainer.appendChild(ghostEl);
      }

      rafId = requestAnimationFrame(rafLoop);
    }

    if (!isDragging) return;

    targetX = ev.clientX - 78;
    targetY = ev.clientY - 27;
    const vx = ev.clientX - lastX;
    lastX = ev.clientX;
    tilt += (Math.max(-4, Math.min(4, vx * 0.28)) - tilt) * 0.3;

    if (calendarView === 'week' && colsContainer) {
      const colsRect = colsContainer.getBoundingClientRect();
      if (
        ev.clientX >= colsRect.left &&
        ev.clientX <= colsRect.right &&
        ev.clientY >= colsRect.top &&
        ev.clientY <= colsRect.bottom
      ) {
        const colEl = findClosestLane(colsContainer, ev.clientX);
        if (!colEl) return;
        const colRect = colEl.getBoundingClientRect();

        if (activeLane !== colEl) {
          activeLane?.classList.remove('drag-target-lane');
          activeLane = colEl;
          activeLane.classList.add('drag-target-lane');
        }

        dropDate = colEl.dataset.date || null;
        const rawMins = viewStart * 60 + ((ev.clientY - colsRect.top) / hourH) * 60;
        const snapped = snapMinutes(rawMins, settings.snap);
        const maxStart = Math.min(1440, viewEnd * 60) - duration;
        dropStart = Math.max(viewStart * 60, Math.min(maxStart, snapped));

        const snapKey = `${dropDate}_${dropStart}`;
        if (snapKey !== lastSnapKey) {
          lastSnapKey = snapKey;
          playCalendarSound('tick', settings.sound);
        }

        ghostEl?.classList.remove('hidden');
        if (ghostEl) {
          ghostEl.style.left = `${colRect.left - colsRect.left + 3}px`;
          ghostEl.style.width = `${colRect.width - 6}px`;
          ghostEl.style.top = `${((dropStart - viewStart * 60) / 60) * hourH + 2}px`;
          ghostEl.style.height = `${Math.max(30, (duration / 60) * hourH - 6)}px`;
          const pill = ghostEl.querySelector('.drop-ghost-pill');
          if (pill) {
            pill.textContent = `${minsToTime(dropStart)} – ${minsToTime(dropStart + duration)}`;
          }
        }
      } else {
        dropDate = null;
        activeLane?.classList.remove('drag-target-lane');
        activeLane = null;
        ghostEl?.classList.add('hidden');
      }
    } else {
      document.querySelectorAll('.month-tile.drag-over-month').forEach((c) => c.classList.remove('drag-over-month'));
      const tile = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.month-tile');
      if (tile) {
        tile.classList.add('drag-over-month');
        dropDate = tile.dataset.monthDate || null;
        dropStart = 9 * 60;
      } else {
        dropDate = null;
      }
    }
  };

  const onEnd = (ev) => {
    const cancelled = ev.type === 'pointercancel';
    const shouldCreate = !cancelled && isDragging && Boolean(dropDate);
    const targetIso = dropDate;
    const targetStart = dropStart;

    if (isDragging || cancelled) {
      suppressNextClick();
    }
    cleanup();
    if (activeGestureCleanup === cleanup) activeGestureCleanup = null;

    if (shouldCreate && targetIso) {
      const res = createCalendarBlockAction({
        emoji: tpl.emoji,
        title: tpl.title,
        note: '',
        date: targetIso,
        start: targetStart,
        end: Math.min(1440, targetStart + duration),
        color: tpl.color
      });
      if (!res.error && res.block) {
        selectedBlockId = res.block.id;
        document.querySelector(`.rubber-block[data-block-id="${res.block.id}"]`)?.classList.add('rubber-land');
        playCalendarSound('land', settings.sound);
        spawnCalendarSparks(ev.clientX, ev.clientY, pal.bg, settings.particles);
        showCalendarToast(`"${tpl.title}" agregado`);
      }
    }
  };

  window.addEventListener('pointermove', onMove, { signal });
  window.addEventListener('pointerup', onEnd, { signal });
  window.addEventListener('pointercancel', onEnd, { signal });
}

function startMonthBlockDrag(e, block, pillEl) {
  cancelActiveCalendarGesture();

  const settings = getCalendarSettings();
  const pal = BLOCK_COLORS[block.color] || BLOCK_COLORS.toad;
  const startX = e.clientX;
  const startY = e.clientY;
  const controller = new AbortController();
  const { signal } = controller;

  let isDragging = false;
  let floatingEl = null;
  let targetDate = block.date;

  const cleanup = () => {
    controller.abort();
    document.body.classList.remove('is-dragging');
    document.querySelectorAll('.month-tile.drag-over-month').forEach((c) => c.classList.remove('drag-over-month'));
    pillEl.style.opacity = '';
    floatingEl?.remove();
    floatingEl = null;
  };
  activeGestureCleanup = cleanup;

  const onMove = (ev) => {
    if (!isDragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
      isDragging = true;
      selectedBlockId = block.id;
      playCalendarSound('pickup', settings.sound);
      document.body.classList.add('is-dragging');
      pillEl.style.opacity = '0.25';

      floatingEl = document.createElement('div');
      floatingEl.className = `floating-rubber-block ${pal.darkText ? 'dark-text' : ''}`;
      floatingEl.style.padding = '5px 10px';
      applyBlockVars(floatingEl, pal);
      floatingEl.innerHTML = `<div class="text-[11px] font-bold">${escapeHtml(block.emoji || '⭐')} ${escapeHtml(block.title)}</div>`;
      document.body.appendChild(floatingEl);
    }

    if (!isDragging) return;
    if (floatingEl) {
      floatingEl.style.transform = `translate3d(${ev.clientX - 40}px, ${ev.clientY - 14}px, 0) scale(1.05)`;
    }

    document.querySelectorAll('.month-tile.drag-over-month').forEach((c) => c.classList.remove('drag-over-month'));
    const tile = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.month-tile');
    if (tile) {
      tile.classList.add('drag-over-month');
      targetDate = tile.dataset.monthDate || null;
    } else {
      targetDate = null;
    }
  };

  const onEnd = (ev) => {
    const cancelled = ev.type === 'pointercancel';
    const moved = !cancelled && isDragging && Boolean(targetDate) && targetDate !== block.date;
    const nextDate = targetDate;

    if (isDragging || cancelled) {
      suppressNextClick();
    }
    cleanup();
    if (activeGestureCleanup === cleanup) activeGestureCleanup = null;

    if (moved && nextDate) {
      lastLandedId = block.id;
      playCalendarSound('land', settings.sound);
      spawnCalendarSparks(ev.clientX, ev.clientY, pal.bg, settings.particles);
      moveCalendarBlockAction(block.id, { date: nextDate, start: block.start });
      showCalendarToast('Bloque movido');
    }
  };

  window.addEventListener('pointermove', onMove, { signal });
  window.addEventListener('pointerup', onEnd, { signal });
  window.addEventListener('pointercancel', onEnd, { signal });
}

export function bindCalendarListeners() {
  const form = document.getElementById('calBlockForm');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    submitCalendarBlockForm();
  });

  const weekCols = document.getElementById('calWeekColumns');
  weekCols?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !isCalendarActive()) return;
    if (e.target.closest('.block-link-chip') || e.target.closest('.routine-cal-block')) return;
    const state = getState();
    const blockEl = e.target.closest('.rubber-block');
    if (blockEl) {
      const blk = (state.calendarBlocks || []).find((b) => b.id === blockEl.dataset.blockId);
      if (!blk) return;
      if (e.target.closest('.resize-handle')) {
        e.stopPropagation();
        startWeekBlockResize(e, blk, blockEl);
      } else {
        startWeekBlockDrag(e, blk, blockEl);
      }
      return;
    }

    const laneEl = e.target.closest('.day-lane');
    if (laneEl?.dataset.date) {
      startWeekPaintBlock(e, laneEl, laneEl.dataset.date);
    }
  });

  const sidebarList = document.getElementById('sidebarList');
  sidebarList?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !isCalendarActive()) return;
    const tplEl = e.target.closest('.quick-rubber-tpl');
    if (!tplEl) return;
    const state = getState();
    const tpl = (state.calendarTemplates || []).find((t) => t.id === tplEl.dataset.templateId);
    if (tpl) {
      startTemplateDrag(e, tpl);
    }
  });

  const monthGrid = document.getElementById('calMonthGrid');
  monthGrid?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !isCalendarActive()) return;
    const pillEl = e.target.closest('.month-rubber-pill');
    if (!pillEl) return;
    const state = getState();
    const blk = (state.calendarBlocks || []).find((b) => b.id === pillEl.dataset.blockId);
    if (blk) {
      e.stopPropagation();
      startMonthBlockDrag(e, blk, pillEl);
    }
  });

  monthGrid?.addEventListener('dblclick', (e) => {
    const jumpEl = e.target.closest('[data-cal-jump-date]');
    if (!jumpEl) return;
    const iso = jumpEl.dataset.calJumpDate;
    if (!iso) return;
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return;
    focusDate = new Date(y, m - 1, d);
    setCalendarViewMode('week');
  });
}

export function startCalendarClockRefresh() {
  if (clockTimer) return;
  clockTimer = setInterval(() => {
    const state = getState();
    if (
      state.windowMode === 'studio' &&
      isCalendarActive() &&
      calendarView === 'week' &&
      !document.querySelector('.drop-ghost, .floating-rubber-block, .is-resizing')
    ) {
      renderCalendarView();
    }
  }, 60_000);
}

export function stopCalendarClockRefresh() {
  cancelActiveCalendarGesture();
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
}
