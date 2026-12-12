import {
  createProjectAction,
  createRoutineAction,
  deleteDocumentAction,
  deleteProjectAction,
  deleteRoutineAction,
  getActiveDoc,
  getState,
  isCalendarActive,
  onQuotaError,
  renameProjectAction,
  restoreDemoCalendarBlocksAction,
  selectDocument,
  setActiveProject,
  toggleArchiveDocAction,
  toggleProjectOpenAction,
  toggleRoutineEnabledAction,
  triggerRoutineTest,
  updateCalendarSetting,
  updateRoutineAction,
  moveDocumentToProjectAction
} from './app-controller.js';
import { normalizeCalendarSettings } from './domain-calendar.js';
import { formatLocalDate, formatScheduleSummary } from './domain-routines.js';
import {
  renderCalendarSidebar,
  showCalendarToast,
  startCalendarClockRefresh,
  stopCalendarClockRefresh,
  syncCalendarDockUI
} from './ui-calendar.js';

const WEEK_CHIPS = [
  { day: 1, label: 'L' },
  { day: 2, label: 'M' },
  { day: 3, label: 'X' },
  { day: 4, label: 'J' },
  { day: 5, label: 'V' },
  { day: 6, label: 'S' },
  { day: 0, label: 'D' }
];

let pendingDeleteDocId = null;
let editingProjectId = null;
let editingRoutineId = null;
let routineDraftScheduleKind = 'weekly';
let routineDraftDays = new Set([new Date().getDay()]);

let clockOpen = false;
let clockMode = 'hour'; // 'hour' | 'minute'
let clockHour24 = 9;
let clockMinute = 0;
let clockDragging = false;
let settingsTab = 'general';

/**
 * Escapes HTML special characters for safe innerHTML text interpolation.
 * @param {string} text
 * @returns {string}
 */
export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getGenericDocIcon() {
  return `<svg class="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
    <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/>
  </svg>`;
}

function createDocRow(doc, activeDocId) {
  const isActive = doc.id === activeDocId;
  const row = document.createElement('div');
  row.dataset.docId = doc.id;
  row.dataset.action = 'select-doc';
  row.className = `group flex items-center justify-between px-3 py-2.5 rounded-full cursor-pointer transition-all ${
    isActive ? 'bg-neutral-100 text-neutral-950 font-medium' : 'text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900'
  }`;
  row.innerHTML = `
    <div class="flex items-center gap-2.5 min-w-0 flex-1 justify-center md:justify-start">
      ${getGenericDocIcon()}
      <span class="collapsible-text text-[13px] truncate">${escapeHtml(doc.title || 'Sin título')}</span>
    </div>
    <button type="button" data-action="open-doc-menu" data-doc-id="${escapeHtml(doc.id)}" class="expanded-only opacity-0 group-hover:opacity-100 w-6 h-6 rounded-full hover:bg-neutral-200/70 flex items-center justify-center text-neutral-600 transition-opacity" title="Opciones">
      <svg class="w-3.5 h-3.5 pointer-events-none" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/><circle cx="5" cy="12" r="1.6"/>
      </svg>
    </button>
  `;
  return row;
}

function renderProjectsView(list, state) {
  const topBtn = document.createElement('button');
  topBtn.type = 'button';
  topBtn.dataset.action = 'new-project';
  topBtn.className = 'expanded-only w-full mb-2 px-3 py-2 rounded-full border border-dashed border-neutral-300 hover:border-neutral-900 text-[11px] font-medium text-neutral-600 hover:text-neutral-950 flex items-center justify-center gap-1.5 transition-all';
  topBtn.textContent = '+ Nuevo proyecto';
  list.appendChild(topBtn);

  const projectIds = new Set(state.projects.map((p) => p.id));

  for (const proj of state.projects) {
    const projDocs = state.documents.filter((d) => !d.archived && d.projectId === proj.id);
    const isSelectedProj = state.activeProjectId === proj.id;
    const wrap = document.createElement('div');
    wrap.className = 'mb-2';

    const header = document.createElement('div');
    header.className = `group flex items-center justify-between px-2.5 py-1.5 rounded-full transition-all ${
      isSelectedProj ? 'bg-neutral-100 text-neutral-950' : 'text-neutral-600 hover:bg-neutral-50'
    }`;
    header.innerHTML = `
      <button type="button" data-action="toggle-project" data-project-id="${escapeHtml(proj.id)}" class="flex-1 flex items-center gap-1.5 text-left text-[12px] font-medium min-w-0">
        <span class="collapsible-text truncate">${proj.open ? '▾' : '▸'} ${escapeHtml(proj.name)}</span>
      </button>
      <div class="expanded-only flex items-center gap-1 flex-shrink-0">
        <button type="button" data-action="rename-project" data-project-id="${escapeHtml(proj.id)}" class="opacity-0 group-hover:opacity-100 text-[10px] px-1.5 py-0.5 rounded hover:bg-neutral-200 text-neutral-600" title="Renombrar">✎</button>
        <button type="button" data-action="delete-project" data-project-id="${escapeHtml(proj.id)}" class="opacity-0 group-hover:opacity-100 text-[11px] px-1.5 py-0.5 rounded hover:bg-neutral-200 text-neutral-600" title="Eliminar proyecto">×</button>
        <span class="text-[10px] text-neutral-400 pl-0.5">${projDocs.length}</span>
      </div>
    `;
    wrap.appendChild(header);

    if (proj.open) {
      for (const doc of projDocs) {
        wrap.appendChild(createDocRow(doc, state.activeDocId));
      }
    }
    list.appendChild(wrap);
  }

  const unassignedDocs = state.documents.filter((d) => !d.archived && (!d.projectId || !projectIds.has(d.projectId)));
  if (unassignedDocs.length > 0) {
    const wrap = document.createElement('div');
    wrap.className = 'mt-2 pt-2 border-t border-neutral-100';
    wrap.innerHTML = `
      <div class="expanded-only flex items-center justify-between px-3 py-1 text-[11px] font-medium text-neutral-400">
        <span>Sin proyecto</span>
        <span>${unassignedDocs.length}</span>
      </div>
    `;
    for (const doc of unassignedDocs) {
      wrap.appendChild(createDocRow(doc, state.activeDocId));
    }
    list.appendChild(wrap);
  }
}

function renderTasksView(list, state) {
  const header = document.createElement('div');
  header.className = 'expanded-only px-1 pb-2';
  header.innerHTML = `
    <div class="text-[10px] font-medium text-neutral-400 mb-2 px-1">Rutinas programadas · Avisos a horario</div>
    <button type="button" data-action="new-routine" class="w-full px-3 py-2 rounded-full border border-dashed border-neutral-300 hover:border-neutral-900 text-[11px] font-medium text-neutral-600 hover:text-neutral-950 transition-all">
      + Nueva rutina
    </button>
  `;
  list.appendChild(header);

  if (!state.routines || state.routines.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'expanded-only text-[12px] text-neutral-400 text-center py-6 px-3';
    empty.textContent = 'No hay rutinas programadas todavía.';
    list.appendChild(empty);
    return;
  }

  for (const r of state.routines) {
    const card = document.createElement('div');
    card.className = `expanded-only p-3 rounded-2xl border mb-2 transition-all ${
      r.enabled ? 'bg-neutral-50 border-neutral-200/80' : 'bg-white border-neutral-100 opacity-70'
    }`;
    card.innerHTML = `
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="text-[13px] font-bold text-neutral-950 tabular-nums">${escapeHtml(r.time)}</span>
            <span class="text-[12px] font-semibold text-neutral-800 truncate">${escapeHtml(r.title)}</span>
          </div>
          ${r.note ? `<div class="text-[11px] text-neutral-500 truncate mt-0.5">${escapeHtml(r.note)}</div>` : ''}
          <div class="text-[10px] text-neutral-400 mt-1">${escapeHtml(formatScheduleSummary(r.schedule))}</div>
        </div>
        <button type="button" data-action="toggle-routine" data-routine-id="${escapeHtml(r.id)}" class="apex-switch ${r.enabled ? 'active' : ''}" title="Activar o desactivar"></button>
      </div>
      <div class="flex items-center justify-end gap-1.5 mt-2.5 pt-2 border-t border-neutral-200/60">
        <button type="button" data-action="test-routine" data-routine-id="${escapeHtml(r.id)}" class="px-2.5 py-1 rounded-full bg-neutral-950 text-white text-[10px] font-medium hover:bg-neutral-800">Probar</button>
        <button type="button" data-action="edit-routine" data-routine-id="${escapeHtml(r.id)}" class="px-2 py-1 rounded-full text-[10px] font-medium text-neutral-600 hover:bg-neutral-200/70">Editar</button>
        <button type="button" data-action="delete-routine" data-routine-id="${escapeHtml(r.id)}" class="px-2 py-1 rounded-full text-[10px] font-medium text-neutral-500 hover:bg-neutral-200/70">Borrar</button>
      </div>
    `;
    list.appendChild(card);
  }
}

export function renderSidebar() {
  const state = getState();
  const tabs = ['docs', 'projects', 'tasks', 'calendar'];
  const visualActiveTab = state.activeTab === 'archived' ? 'docs' : state.activeTab;

  for (const t of tabs) {
    const btn = document.getElementById('tab-' + t);
    if (!btn) continue;
    btn.className = t === visualActiveTab
      ? 'flex-1 py-1.5 text-[11px] font-medium rounded-full bg-white text-neutral-900 shadow-sm transition-all flex items-center justify-center'
      : 'flex-1 py-1.5 text-[11px] font-medium rounded-full text-neutral-500 hover:text-neutral-900 transition-all flex items-center justify-center';
  }

  const newBtn = document.getElementById('newDocBtn');
  const newLabel = document.getElementById('sidebarPrimaryCtaLabel');
  if (newBtn && newLabel) {
    if (state.activeTab === 'calendar') {
      newBtn.dataset.action = 'new-calendar-block';
      newBtn.title = 'Nuevo bloque (Ctrl+N)';
      newLabel.textContent = 'Nuevo bloque';
    } else {
      newBtn.dataset.action = 'new-doc';
      newBtn.title = 'Nuevo documento (Ctrl+N)';
      newLabel.textContent = 'Nuevo documento';
    }
  }

  const list = document.getElementById('sidebarList');
  if (!list) return;
  list.innerHTML = '';

  if (state.activeTab === 'projects') {
    renderProjectsView(list, state);
    return;
  }
  if (state.activeTab === 'tasks') {
    renderTasksView(list, state);
    return;
  }
  if (state.activeTab === 'calendar') {
    renderCalendarSidebar(list, state);
    return;
  }

  if (state.activeTab === 'archived') {
    const header = document.createElement('div');
    header.className = 'expanded-only flex items-center justify-between px-2 pb-2 mb-1 border-b border-neutral-100';
    header.innerHTML = `
      <span class="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Archivados</span>
      <button type="button" data-action="switch-tab" data-tab="docs" class="px-2.5 py-1 rounded-full text-[11px] font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 transition-all">← Docs</button>
    `;
    list.appendChild(header);

    const archivedDocs = state.documents.filter((d) => d.archived);
    if (archivedDocs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'expanded-only text-[12px] text-neutral-400 text-center py-6 px-3';
      empty.textContent = 'No hay documentos archivados.';
      list.appendChild(empty);
      return;
    }
    for (const doc of archivedDocs) {
      list.appendChild(createDocRow(doc, state.activeDocId));
    }
    return;
  }

  const activeDocs = state.documents.filter((d) => !d.archived);
  for (const doc of activeDocs) {
    list.appendChild(createDocRow(doc, state.activeDocId));
  }

  const archivedCount = state.documents.filter((d) => d.archived).length;
  const archiveBtn = document.createElement('button');
  archiveBtn.type = 'button';
  archiveBtn.dataset.action = 'switch-tab';
  archiveBtn.dataset.tab = 'archived';
  archiveBtn.className = 'expanded-only mt-2 pt-2 border-t border-neutral-100 w-full flex items-center justify-between px-3 py-2 rounded-full text-[11.5px] font-medium text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 transition-all';
  archiveBtn.innerHTML = `
    <span class="flex items-center gap-2">
      <svg class="w-3.5 h-3.5 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>
      </svg>
      <span>Archivados</span>
    </span>
    <span class="text-[10.5px] text-neutral-400 tabular-nums">${archivedCount}</span>
  `;
  list.appendChild(archiveBtn);
}

export function applySettingsUI() {
  const state = getState();
  document.body.classList.toggle('has-backdrop', Boolean(state.settings.hasBackdrop));
  document.getElementById('switchBackdrop')?.classList.toggle('active', Boolean(state.settings.hasBackdrop));
  document.getElementById('switchAlwaysOnTop')?.classList.toggle('active', Boolean(state.settings.alwaysOnTop));
  document.getElementById('switchAutostart')?.classList.toggle('active', Boolean(state.settings.autostart));
  document.getElementById('switchOverlaySound')?.classList.toggle('active', Boolean(state.settings.overlaySoundEnabled));

  const volInput = document.getElementById('rangeOverlayVolume');
  const volLabel = document.getElementById('overlayVolumeLabel');
  const vol = typeof state.settings.overlayVolume === 'number' ? state.settings.overlayVolume : 0.7;
  if (volInput) volInput.value = String(vol);
  if (volLabel) volLabel.textContent = `${Math.round(vol * 100)}%`;

  document.body.classList.remove('font-compact', 'font-large');
  if (state.settings.fontScale === 'compact') document.body.classList.add('font-compact');
  if (state.settings.fontScale === 'large') document.body.classList.add('font-large');

  for (const scale of ['compact', 'normal', 'large']) {
    const btn = document.getElementById('scale-' + scale);
    if (!btn) continue;
    btn.className = scale === state.settings.fontScale
      ? 'px-2.5 py-1 rounded-full text-[11px] font-medium bg-white text-neutral-950 shadow-sm transition-all'
      : 'px-2.5 py-1 rounded-full text-[11px] font-medium text-neutral-600 transition-all';
  }

  const calSettings = normalizeCalendarSettings(state.settings?.calendar);
  document.getElementById('switchCalSound')?.classList.toggle('active', calSettings.sound);
  document.getElementById('switchCalParticles')?.classList.toggle('active', calSettings.particles);
  document.getElementById('switchCalShowRoutines')?.classList.toggle('active', calSettings.showRoutines);

  for (const snap of [15, 30]) {
    const btn = document.getElementById('calSnap-' + snap);
    if (!btn) continue;
    btn.className = snap === calSettings.snap
      ? 'px-2.5 py-1 rounded-full text-[11px] font-medium bg-white text-neutral-950 shadow-sm transition-all'
      : 'px-2.5 py-1 rounded-full text-[11px] font-medium text-neutral-600 transition-all';
  }

  for (const scale of ['compact', 'normal', 'large']) {
    const btn = document.getElementById('calScale-' + scale);
    if (!btn) continue;
    btn.className = scale === calSettings.scale
      ? 'px-2.5 py-1 rounded-full text-[11px] font-medium bg-white text-neutral-950 shadow-sm transition-all'
      : 'px-2.5 py-1 rounded-full text-[11px] font-medium text-neutral-600 transition-all';
  }

  const startSel = document.getElementById('calSettingStartHour');
  const endSel = document.getElementById('calSettingEndHour');
  if (startSel && startSel.options.length > 0) startSel.value = String(calSettings.startHour);
  if (endSel && endSel.options.length > 0) endSel.value = String(calSettings.endHour);
}

export function applyWindowModeClasses(targetMode) {
  document.body.classList.toggle('mode-studio', targetMode === 'studio');
  document.body.classList.toggle('mode-mini', targetMode === 'mini');
  document.body.classList.toggle('mode-island', targetMode === 'island');
  document.body.classList.toggle('widget-mode', targetMode === 'mini');

  const btns = document.querySelectorAll('.widget-toggle-btn');
  btns.forEach((b) => b.classList.toggle('widget-toggle-active', targetMode === 'mini'));

  const frame = document.getElementById('appFrame');
  const fullView = document.getElementById('fullDocumentView');
  const widgetView = document.getElementById('widgetChecklistView');
  const islandView = document.getElementById('islandView');

  if (!frame || !fullView || !widgetView || !islandView) return;
  frame.classList.add('zooming-transition');

  if (targetMode === 'island') {
    frame.classList.add('hidden');
    islandView.classList.remove('hidden');
    islandView.classList.add('flex');
  } else {
    islandView.classList.add('hidden');
    islandView.classList.remove('flex');
    frame.classList.remove('hidden');
    if (targetMode === 'mini') {
      fullView.classList.add('hidden');
      widgetView.classList.remove('hidden');
      widgetView.classList.add('flex');
    } else {
      widgetView.classList.add('hidden');
      widgetView.classList.remove('flex');
      fullView.classList.remove('hidden');
    }
  }

  setTimeout(() => frame.classList.remove('zooming-transition'), 180);
  syncStudioCanvasVisibility();
}

export function syncStudioCanvasVisibility() {
  const state = getState();
  const fullView = document.getElementById('fullDocumentView');
  const calendarViewEl = document.getElementById('calendarView');
  const editorDock = document.getElementById('editorDockControls');
  const calendarDock = document.getElementById('calendarDockControls');

  if (state.windowMode !== 'studio') {
    calendarViewEl?.classList.add('hidden');
    calendarViewEl?.classList.remove('flex');
    editorDock?.classList.remove('hidden');
    editorDock?.classList.add('flex');
    calendarDock?.classList.add('hidden');
    calendarDock?.classList.remove('flex');
    stopCalendarClockRefresh();
    return;
  }

  const showCalendar = state.activeTab === 'calendar';
  fullView?.classList.toggle('hidden', showCalendar);
  calendarViewEl?.classList.toggle('hidden', !showCalendar);
  calendarViewEl?.classList.toggle('flex', showCalendar);

  editorDock?.classList.toggle('hidden', showCalendar);
  editorDock?.classList.toggle('flex', !showCalendar);
  calendarDock?.classList.toggle('hidden', !showCalendar);
  calendarDock?.classList.toggle('flex', showCalendar);

  if (showCalendar) {
    startCalendarClockRefresh();
    syncCalendarDockUI();
  } else {
    stopCalendarClockRefresh();
  }
}

// --- Context menu & modals ---

export function openDocContextMenu(e, docId) {
  e.stopPropagation();
  const state = getState();
  state.contextDocId = docId;
  const doc = state.documents.find((d) => d.id === docId);
  const menu = document.getElementById('docContextMenu');
  if (!menu) return;

  const archiveLabel = document.getElementById('archiveMenuLabel');
  if (archiveLabel) archiveLabel.textContent = doc?.archived ? 'Restaurar' : 'Archivar';

  const submenu = document.getElementById('moveProjectSubmenu');
  if (submenu) {
    submenu.classList.add('hidden');
    submenu.innerHTML = `
      <button type="button" data-action="move-doc-project" data-project-id="" class="w-full px-3 py-1.5 text-left text-[11px] hover:bg-neutral-100 rounded-lg ${!doc?.projectId ? 'font-semibold text-neutral-950' : 'text-neutral-600'}">
        Sin proyecto
      </button>
      ${state.projects.map((p) => `
        <button type="button" data-action="move-doc-project" data-project-id="${escapeHtml(p.id)}" class="w-full px-3 py-1.5 text-left text-[11px] hover:bg-neutral-100 rounded-lg truncate ${doc?.projectId === p.id ? 'font-semibold text-neutral-950' : 'text-neutral-600'}">
          ${escapeHtml(p.name)}
        </button>
      `).join('')}
    `;
  }

  menu.style.left = `${Math.min(window.innerWidth - 200, e.clientX)}px`;
  menu.style.top = `${Math.min(window.innerHeight - 200, e.clientY + 6)}px`;
  menu.classList.remove('hidden');
}

export function closeContextMenus() {
  document.getElementById('docContextMenu')?.classList.add('hidden');
}

export function exportDocumentAsMarkdown(doc) {
  if (!doc) return;
  const temp = document.createElement('div');
  temp.innerHTML = doc.content || '';
  const blob = new Blob([`# ${doc.title}\n_${doc.createdAt || ''}_\n\n${temp.innerText}`], { type: 'text/markdown' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${doc.title || 'documento'}.md`;
  a.click();
}

export function openConfirmDeleteModal(docId) {
  const state = getState();
  const targetId = docId || state.contextDocId;
  const doc = state.documents.find((d) => d.id === targetId);
  if (!doc || state.documents.length <= 1) return;

  pendingDeleteDocId = targetId;
  const target = document.getElementById('deleteDocTitleTarget');
  if (target) target.textContent = `"${doc.title || 'Sin título'}"`;
  const modal = document.getElementById('confirmDeleteModal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
  closeContextMenus();
}

export function closeConfirmDeleteModal() {
  pendingDeleteDocId = null;
  const modal = document.getElementById('confirmDeleteModal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function executeConfirmDelete() {
  if (pendingDeleteDocId) {
    deleteDocumentAction(pendingDeleteDocId);
  }
  closeConfirmDeleteModal();
}

function renderSettingsTabState() {
  const isCal = settingsTab === 'calendar';
  document.getElementById('settingsTabGeneral')?.classList.toggle('active', !isCal);
  document.getElementById('settingsTabCalendar')?.classList.toggle('active', isCal);
  document.getElementById('settingsPanelGeneral')?.classList.toggle('hidden', isCal);
  document.getElementById('settingsPanelCalendar')?.classList.toggle('hidden', !isCal);
}

function ensureCalendarHourSelectOptions() {
  const startSel = document.getElementById('calSettingStartHour');
  const endSel = document.getElementById('calSettingEndHour');
  if (startSel && startSel.options.length === 0) {
    const opts = [];
    for (let h = 0; h <= 12; h += 1) {
      opts.push(`<option value="${h}">${String(h).padStart(2, '0')}:00</option>`);
    }
    startSel.innerHTML = opts.join('');
  }
  if (endSel && endSel.options.length === 0) {
    const opts = [];
    for (let h = 16; h <= 24; h += 1) {
      opts.push(`<option value="${h}">${String(h).padStart(2, '0')}:00</option>`);
    }
    endSel.innerHTML = opts.join('');
  }
}

export function toggleSettingsModal(show) {
  const modal = document.getElementById('settingsModal');
  if (!modal) return;
  if (show) {
    settingsTab = isCalendarActive() ? 'calendar' : 'general';
    ensureCalendarHourSelectOptions();
    applySettingsUI();
    renderSettingsTabState();
  }
  modal.classList.toggle('hidden', !show);
  modal.classList.toggle('flex', Boolean(show));
}

export function openProjectModal(projectId = null) {
  const state = getState();
  editingProjectId = projectId;
  const existing = projectId ? state.projects.find((p) => p.id === projectId) : null;
  const titleEl = document.getElementById('projectModalTitle');
  const inputEl = document.getElementById('projectNameInput');
  const errorEl = document.getElementById('projectFormError');

  if (titleEl) titleEl.textContent = existing ? 'Renombrar proyecto' : 'Nuevo proyecto';
  if (inputEl) inputEl.value = existing ? existing.name : '';
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.classList.add('hidden');
  }

  const modal = document.getElementById('projectModal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
  setTimeout(() => inputEl?.focus(), 30);
}

export function closeProjectModal() {
  editingProjectId = null;
  const modal = document.getElementById('projectModal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function saveProjectModal() {
  const inputEl = document.getElementById('projectNameInput');
  const errorEl = document.getElementById('projectFormError');
  const name = inputEl?.value || '';

  const res = editingProjectId
    ? renameProjectAction(editingProjectId, name)
    : createProjectAction(name);

  if (res.error) {
    if (errorEl) {
      errorEl.textContent = res.error;
      errorEl.classList.remove('hidden');
    }
    return;
  }
  closeProjectModal();
}

function renderRoutineDayChips() {
  const wrap = document.getElementById('routineDayChips');
  if (!wrap) return;
  wrap.innerHTML = WEEK_CHIPS.map(({ day, label }) => `
    <button type="button" data-action="toggle-routine-day" data-day="${day}" class="day-chip w-8 h-8 rounded-full border border-neutral-200 text-[11px] font-semibold transition-all ${
      routineDraftDays.has(day) ? 'is-selected' : 'bg-white text-neutral-600 hover:border-neutral-400'
    }">${label}</button>
  `).join('');
}

function syncRoutineScheduleVisibility() {
  const weeklyBtn = document.getElementById('routineKindWeekly');
  const onceBtn = document.getElementById('routineKindOnce');
  const weeklyWrap = document.getElementById('routineWeeklyWrap');
  const onceWrap = document.getElementById('routineOnceWrap');

  const isWeekly = routineDraftScheduleKind === 'weekly';
  weeklyBtn?.classList.toggle('bg-white', isWeekly);
  weeklyBtn?.classList.toggle('text-neutral-950', isWeekly);
  weeklyBtn?.classList.toggle('shadow-sm', isWeekly);
  onceBtn?.classList.toggle('bg-white', !isWeekly);
  onceBtn?.classList.toggle('text-neutral-950', !isWeekly);
  onceBtn?.classList.toggle('shadow-sm', !isWeekly);

  weeklyWrap?.classList.toggle('hidden', !isWeekly);
  onceWrap?.classList.toggle('hidden', isWeekly);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseClockTimeInput(raw) {
  const clean = String(raw || '').trim();
  const colonMatch = /^(\d{1,2}):(\d{1,2})$/.exec(clean);
  if (colonMatch) {
    const h = Number(colonMatch[1]);
    const m = Number(colonMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return { h, m };
    return null;
  }
  const digitsMatch = /^(\d{2})(\d{2})$/.exec(clean);
  if (digitsMatch) {
    const h = Number(digitsMatch[1]);
    const m = Number(digitsMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return { h, m };
  }
  return null;
}

function syncClockStateFromInput() {
  const input = document.getElementById('routineTimeInput');
  const parsed = parseClockTimeInput(input?.value);
  if (parsed) {
    clockHour24 = parsed.h;
    clockMinute = parsed.m;
  }
}

function writeClockStateToInput() {
  const input = document.getElementById('routineTimeInput');
  if (input) {
    input.value = `${pad2(clockHour24)}:${pad2(clockMinute)}`;
  }
}

function buildHandPolygon(angleDeg, backLen, tipLen, baseHalfW, tipHalfW) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const px = -sin;
  const py = cos;
  const cx = 120;
  const cy = 120;

  const p1x = cx - cos * backLen + px * baseHalfW;
  const p1y = cy - sin * backLen + py * baseHalfW;
  const p2x = cx + cos * tipLen + px * tipHalfW;
  const p2y = cy + sin * tipLen + py * tipHalfW;
  const p3x = cx + cos * tipLen - px * tipHalfW;
  const p3y = cy + sin * tipLen - py * tipHalfW;
  const p4x = cx - cos * backLen - px * baseHalfW;
  const p4y = cy - sin * backLen - py * baseHalfW;

  return `${p1x.toFixed(2)},${p1y.toFixed(2)} ${p2x.toFixed(2)},${p2y.toFixed(2)} ${p3x.toFixed(2)},${p3y.toFixed(2)} ${p4x.toFixed(2)},${p4y.toFixed(2)}`;
}

function renderClockFace() {
  const mount = document.getElementById('clockFaceMount');
  const hourBtn = document.getElementById('clockStepHourBtn');
  const minBtn = document.getElementById('clockStepMinBtn');
  const amBtn = document.getElementById('clockAmBtn');
  const pmBtn = document.getElementById('clockPmBtn');
  const hint = document.getElementById('clockModeHint');

  const isPm = clockHour24 >= 12;
  if (hourBtn) {
    hourBtn.textContent = pad2(clockHour24);
    hourBtn.classList.toggle('is-active', clockMode === 'hour');
  }
  if (minBtn) {
    minBtn.textContent = pad2(clockMinute);
    minBtn.classList.toggle('is-active', clockMode === 'minute');
  }
  amBtn?.classList.toggle('is-active', !isPm);
  pmBtn?.classList.toggle('is-active', isPm);
  if (hint) {
    hint.textContent = clockMode === 'hour' ? '1. Elige la hora' : '2. Elige los minutos';
  }
  if (!mount) return;

  const hour12 = clockHour24 % 12;
  const outerTicks = [];
  for (let i = 0; i < 12; i += 1) {
    const rad = ((i * 30 - 90) * Math.PI) / 180;
    const x1 = 120 + Math.cos(rad) * 97;
    const y1 = 120 + Math.sin(rad) * 97;
    const x2 = 120 + Math.cos(rad) * 107;
    const y2 = 120 + Math.sin(rad) * 107;
    outerTicks.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#171717" stroke-width="3.2" stroke-linecap="butt" />`);
  }

  // Iconic inner ring of reloj.jpg: 36 dots every 10deg + 36 dashes between them
  const innerRing = [];
  for (let k = 0; k < 72; k += 1) {
    const rad = ((k * 5 - 90) * Math.PI) / 180;
    if (k % 2 === 0) {
      const cx = 120 + Math.cos(rad) * 53;
      const cy = 120 + Math.sin(rad) * 53;
      innerRing.push(`<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="2.0" fill="#171717" />`);
    } else {
      const x1 = 120 + Math.cos(rad) * 51;
      const y1 = 120 + Math.sin(rad) * 51;
      const x2 = 120 + Math.cos(rad) * 55;
      const y2 = 120 + Math.sin(rad) * 55;
      innerRing.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#171717" stroke-width="1.15" />`);
    }
  }

  const numbersSvg = [];
  for (let i = 0; i < 12; i += 1) {
    const rad = ((i * 30 - 90) * Math.PI) / 180;
    const nx = 120 + Math.cos(rad) * 79;
    const ny = 120 + Math.sin(rad) * 79;
    const label = clockMode === 'hour' ? String(i === 0 ? 12 : i) : pad2(i * 5);
    const isSelected = clockMode === 'hour'
      ? hour12 === i
      : clockMinute === i * 5;

    if (isSelected) {
      numbersSvg.push(`<circle cx="${nx.toFixed(2)}" cy="${ny.toFixed(2)}" r="12.5" fill="#0A0A0A" />`);
    }
    numbersSvg.push(
      `<text x="${nx.toFixed(2)}" y="${ny.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="11.5" font-weight="${isSelected ? '700' : '600'}" fill="${isSelected ? '#FFFFFF' : '#171717'}">${label}</text>`
    );
  }

  const hourAngle = clockMode === 'hour' ? hour12 * 30 : hour12 * 30 + clockMinute * 0.5;
  const minAngle = clockMinute * 6;
  const hourColor = clockMode === 'hour' ? '#0A0A0A' : '#A3A3A3';
  const minColor = clockMode === 'minute' ? '#0A0A0A' : '#A3A3A3';

  const hourPoly = buildHandPolygon(hourAngle, 14, clockMode === 'hour' ? 66 : 52, 2.3, 1.1);
  const minPoly = buildHandPolygon(minAngle, 16, 70, 1.9, 0.85);

  let activeTipDot = '';
  if (clockMode === 'minute' && clockMinute % 5 !== 0) {
    const mRad = ((minAngle - 90) * Math.PI) / 180;
    const mx = 120 + Math.cos(mRad) * 79;
    const my = 120 + Math.sin(mRad) * 79;
    activeTipDot = `<circle cx="${mx.toFixed(2)}" cy="${my.toFixed(2)}" r="4.5" fill="#0A0A0A" />`;
  }

  mount.innerHTML = `
    <svg viewBox="0 0 240 240" aria-label="Reloj analógico">
      <circle cx="120" cy="120" r="113" fill="#FFFFFF" stroke="#171717" stroke-width="6.5" />
      <circle cx="120" cy="120" r="109.2" fill="none" stroke="rgba(0,0,0,0.08)" stroke-width="1" />
      ${outerTicks.join('')}
      ${innerRing.join('')}
      ${numbersSvg.join('')}
      <polygon points="${hourPoly}" fill="${hourColor}" />
      <polygon points="${minPoly}" fill="${minColor}" />
      ${activeTipDot}
      <circle cx="120" cy="120" r="4.2" fill="#0A0A0A" />
      <circle cx="120" cy="120" r="1.4" fill="#FFFFFF" />
    </svg>
  `;
}

function applyClockPointer(clientX, clientY) {
  const mount = document.getElementById('clockFaceMount');
  if (!mount) return;
  const rect = mount.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = clientX - cx;
  const dy = clientY - cy;
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  if (deg < 0) deg += 360;

  if (clockMode === 'hour') {
    const step12 = Math.round(deg / 30) % 12;
    const isPm = clockHour24 >= 12;
    clockHour24 = isPm ? step12 + 12 : step12;
  } else {
    clockMinute = Math.round(deg / 6) % 60;
  }
  writeClockStateToInput();
  renderClockFace();
}

export function isClockPickerOpen() {
  return clockOpen;
}

export function closeClockPicker() {
  clockOpen = false;
  clockDragging = false;
  const pop = document.getElementById('routineClockPopover');
  pop?.classList.add('hidden');
  pop?.classList.remove('flex');
}

export function openClockPicker() {
  syncClockStateFromInput();
  clockMode = 'hour';
  clockOpen = true;
  renderClockFace();

  const pop = document.getElementById('routineClockPopover');
  const toggleBtn = document.getElementById('routineClockToggleBtn');
  if (!pop) return;

  pop.classList.remove('hidden');
  pop.classList.add('flex');

  const popW = 292;
  const popH = 356;
  const btnRect = toggleBtn?.getBoundingClientRect();
  let left = btnRect ? btnRect.left - popW / 2 + 16 : (window.innerWidth - popW) / 2;
  let top = btnRect ? btnRect.bottom + 8 : (window.innerHeight - popH) / 2;

  if (top + popH > window.innerHeight - 12) {
    top = Math.max(12, (window.innerHeight - popH) / 2);
  }
  left = Math.max(12, Math.min(window.innerWidth - popW - 12, left));
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

export function bindClockPickerEvents() {
  const mount = document.getElementById('clockFaceMount');
  const timeInput = document.getElementById('routineTimeInput');

  mount?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    clockDragging = true;
    mount.setPointerCapture?.(e.pointerId);
    applyClockPointer(e.clientX, e.clientY);
  });

  mount?.addEventListener('pointermove', (e) => {
    if (!clockDragging) return;
    applyClockPointer(e.clientX, e.clientY);
  });

  const finishDrag = (e) => {
    if (!clockDragging) return;
    clockDragging = false;
    mount?.releasePointerCapture?.(e.pointerId);
    if (clockMode === 'hour') {
      clockMode = 'minute';
      renderClockFace();
    }
  };

  mount?.addEventListener('pointerup', finishDrag);
  mount?.addEventListener('pointercancel', () => {
    clockDragging = false;
  });

  timeInput?.addEventListener('input', () => {
    const parsed = parseClockTimeInput(timeInput.value);
    if (parsed) {
      clockHour24 = parsed.h;
      clockMinute = parsed.m;
      if (clockOpen) renderClockFace();
    }
  });

  timeInput?.addEventListener('blur', () => {
    const parsed = parseClockTimeInput(timeInput.value);
    if (parsed) {
      clockHour24 = parsed.h;
      clockMinute = parsed.m;
      writeClockStateToInput();
      if (clockOpen) renderClockFace();
    }
  });
}

export function openRoutineModal(routineId = null) {
  const state = getState();
  editingRoutineId = routineId;
  const existing = routineId ? state.routines.find((r) => r.id === routineId) : null;

  const modalTitle = document.getElementById('routineModalTitle');
  const titleInput = document.getElementById('routineTitleInput');
  const noteInput = document.getElementById('routineNoteInput');
  const timeInput = document.getElementById('routineTimeInput');
  const dateInput = document.getElementById('routineDateInput');
  const errorEl = document.getElementById('routineFormError');

  if (modalTitle) modalTitle.textContent = existing ? 'Editar rutina' : 'Nueva rutina';
  if (titleInput) titleInput.value = existing ? existing.title : '';
  if (noteInput) noteInput.value = existing ? existing.note : '';
  if (timeInput) timeInput.value = existing ? existing.time : '09:00';

  if (existing?.schedule?.kind === 'once') {
    routineDraftScheduleKind = 'once';
    routineDraftDays = new Set([new Date().getDay()]);
    if (dateInput) dateInput.value = existing.schedule.date;
  } else {
    routineDraftScheduleKind = 'weekly';
    routineDraftDays = new Set(existing?.schedule?.days || [new Date().getDay()]);
    if (dateInput) dateInput.value = formatLocalDate(new Date());
  }

  if (errorEl) {
    errorEl.textContent = '';
    errorEl.classList.add('hidden');
  }

  renderRoutineDayChips();
  syncRoutineScheduleVisibility();

  const modal = document.getElementById('routineModal');
  modal?.classList.remove('hidden');
  modal?.classList.add('flex');
  setTimeout(() => titleInput?.focus(), 30);
}

export function closeRoutineModal() {
  closeClockPicker();
  editingRoutineId = null;
  const modal = document.getElementById('routineModal');
  modal?.classList.add('hidden');
  modal?.classList.remove('flex');
}

export function saveRoutineModal() {
  closeClockPicker();
  const titleInput = document.getElementById('routineTitleInput');
  const noteInput = document.getElementById('routineNoteInput');
  const timeInput = document.getElementById('routineTimeInput');
  const dateInput = document.getElementById('routineDateInput');
  const errorEl = document.getElementById('routineFormError');

  const parsedTime = parseClockTimeInput(timeInput?.value);
  const formattedTime = parsedTime ? `${pad2(parsedTime.h)}:${pad2(parsedTime.m)}` : (timeInput?.value || '');
  if (parsedTime && timeInput) {
    timeInput.value = formattedTime;
  }

  const schedule = routineDraftScheduleKind === 'once'
    ? { kind: 'once', date: dateInput?.value || '' }
    : { kind: 'weekly', days: [...routineDraftDays] };

  const payload = {
    title: titleInput?.value || '',
    note: noteInput?.value || '',
    time: formattedTime,
    schedule
  };

  const res = editingRoutineId
    ? updateRoutineAction(editingRoutineId, payload)
    : createRoutineAction(payload);

  if (res.error) {
    if (errorEl) {
      errorEl.textContent = res.error;
      errorEl.classList.remove('hidden');
    }
    return;
  }
  closeRoutineModal();
}

export function handleSidebarAndModalAction(action, targetEl, event) {
  const state = getState();
  switch (action) {
    case 'select-doc': {
      const id = targetEl.dataset.docId;
      if (id) selectDocument(id);
      return true;
    }
    case 'open-doc-menu': {
      const id = targetEl.dataset.docId;
      if (id) openDocContextMenu(event, id);
      return true;
    }
    case 'toggle-project': {
      const projId = targetEl.dataset.projectId;
      if (projId) {
        setActiveProject(projId);
        toggleProjectOpenAction(projId);
      }
      return true;
    }
    case 'new-project':
      openProjectModal(null);
      return true;
    case 'rename-project':
      openProjectModal(targetEl.dataset.projectId || null);
      return true;
    case 'delete-project':
      if (targetEl.dataset.projectId) deleteProjectAction(targetEl.dataset.projectId);
      return true;
    case 'toggle-move-submenu':
      document.getElementById('moveProjectSubmenu')?.classList.toggle('hidden');
      return true;
    case 'move-doc-project': {
      const projId = targetEl.dataset.projectId || null;
      if (state.contextDocId) {
        moveDocumentToProjectAction(state.contextDocId, projId);
      }
      closeContextMenus();
      return true;
    }
    case 'export-doc': {
      const doc = state.documents.find((d) => d.id === state.contextDocId);
      exportDocumentAsMarkdown(doc);
      closeContextMenus();
      return true;
    }
    case 'archive-doc':
      if (state.contextDocId) toggleArchiveDocAction(state.contextDocId);
      closeContextMenus();
      return true;
    case 'confirm-delete-doc':
      openConfirmDeleteModal();
      return true;
    case 'cancel-delete-doc':
      closeConfirmDeleteModal();
      return true;
    case 'execute-delete-doc':
      executeConfirmDelete();
      return true;
    case 'save-project':
      saveProjectModal();
      return true;
    case 'cancel-project':
      closeProjectModal();
      return true;
    case 'new-routine':
      openRoutineModal(null);
      return true;
    case 'edit-routine':
      openRoutineModal(targetEl.dataset.routineId || null);
      return true;
    case 'delete-routine':
      if (targetEl.dataset.routineId) deleteRoutineAction(targetEl.dataset.routineId);
      return true;
    case 'toggle-routine':
      if (targetEl.dataset.routineId) toggleRoutineEnabledAction(targetEl.dataset.routineId);
      return true;
    case 'test-routine':
      if (targetEl.dataset.routineId) triggerRoutineTest(targetEl.dataset.routineId);
      return true;
    case 'set-routine-kind':
      routineDraftScheduleKind = targetEl.dataset.kind === 'once' ? 'once' : 'weekly';
      syncRoutineScheduleVisibility();
      return true;
    case 'toggle-routine-day': {
      const day = Number(targetEl.dataset.day);
      if (routineDraftDays.has(day)) routineDraftDays.delete(day);
      else routineDraftDays.add(day);
      renderRoutineDayChips();
      return true;
    }
    case 'save-routine':
      saveRoutineModal();
      return true;
    case 'cancel-routine':
      closeRoutineModal();
      return true;
    case 'toggle-clock-picker':
      if (clockOpen) closeClockPicker();
      else openClockPicker();
      return true;
    case 'close-clock-picker':
      closeClockPicker();
      return true;
    case 'clock-set-mode':
      clockMode = targetEl.dataset.clockMode === 'minute' ? 'minute' : 'hour';
      renderClockFace();
      return true;
    case 'clock-set-meridiem': {
      const wantPm = targetEl.dataset.meridiem === 'PM';
      const h12 = clockHour24 % 12;
      clockHour24 = wantPm ? h12 + 12 : h12;
      writeClockStateToInput();
      renderClockFace();
      return true;
    }
    case 'export-active-quota':
      exportDocumentAsMarkdown(getActiveDoc());
      return true;
    case 'dismiss-quota-banner':
      document.getElementById('quotaWarningBanner')?.classList.add('hidden');
      return true;
    case 'switch-settings-tab':
      settingsTab = targetEl.dataset.settingsTab === 'calendar' ? 'calendar' : 'general';
      renderSettingsTabState();
      return true;
    case 'cal-setting-toggle': {
      const key = targetEl.dataset.calSetting;
      if (key === 'sound' || key === 'particles' || key === 'showRoutines') {
        const current = normalizeCalendarSettings(state.settings?.calendar);
        updateCalendarSetting(key, !current[key]);
      }
      return true;
    }
    case 'cal-setting-snap': {
      const snap = Number(targetEl.dataset.snap);
      if (snap === 15 || snap === 30) {
        updateCalendarSetting('snap', snap);
      }
      return true;
    }
    case 'cal-setting-scale': {
      const scale = targetEl.dataset.scale;
      if (scale === 'compact' || scale === 'normal' || scale === 'large') {
        updateCalendarSetting('scale', scale);
      }
      return true;
    }
    case 'cal-restore-demo':
      restoreDemoCalendarBlocksAction();
      toggleSettingsModal(false);
      showCalendarToast('Ejemplos cargados');
      return true;
    default:
      return false;
  }
}

export function bindQuotaBanner() {
  onQuotaError((res) => {
    const banner = document.getElementById('quotaWarningBanner');
    const msg = document.getElementById('quotaWarningText');
    if (msg) {
      msg.textContent = res.isQuotaExceeded
        ? 'Almacenamiento local lleno: exporta tus notas (.md) para evitar pérdida de cambios.'
        : 'No se pudo guardar en almacenamiento local. Exporta tus notas (.md).';
    }
    banner?.classList.remove('hidden');
  });
}

export function isAnyModalOpen() {
  const modalIds = ['settingsModal', 'confirmDeleteModal', 'projectModal', 'routineModal', 'calendarBlockModal'];
  return modalIds.some((id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains('hidden');
  });
}
