import {
  createNewDocumentAction,
  getState,
  initAppState,
  initWindowLifecycle,
  isCalendarActive,
  onWindowModeChange,
  setFontScale,
  setOverlayVolume,
  startScheduler,
  subscribe,
  switchTab,
  toggleSetting,
  transitionWindowMode,
  updateCalendarSetting
} from './app-controller.js';
import { windowControl } from './infra-tauri.js';
import {
  addTaskFromWidget,
  applyBlockFormat,
  bindEditorListeners,
  closeCommentComposer,
  commitComment,
  execFormat,
  insertChecklistItem,
  insertDivider,
  loadActiveDocument,
  openCommentComposer,
  renderWidgetCalendarPill,
  renderWidgetChecklist,
  selectNodeContents
} from './ui-editor.js';
import {
  applySettingsUI,
  applyWindowModeClasses,
  bindClockPickerEvents,
  bindQuotaBanner,
  closeClockPicker,
  closeConfirmDeleteModal,
  closeContextMenus,
  closeProjectModal,
  closeRoutineModal,
  handleSidebarAndModalAction,
  isAnyModalOpen,
  isClockPickerOpen,
  renderSidebar,
  syncStudioCanvasVisibility,
  toggleSettingsModal
} from './ui-sidebar-modals.js';
import {
  bindCalendarListeners,
  cancelActiveCalendarGesture,
  closeCalendarBlockModal,
  handleCalendarAction,
  handleCalendarKeydown,
  openCalendarBlockModal,
  renderCalendarView,
  scrollCalendarToHour,
  syncCalendarDockUI
} from './ui-calendar.js';

function handleGlobalClick(e) {
  const backdrop = e.target;
  if (backdrop?.id === 'settingsModal') {
    toggleSettingsModal(false);
    return;
  }
  if (backdrop?.id === 'confirmDeleteModal') {
    closeConfirmDeleteModal();
    return;
  }
  if (backdrop?.id === 'projectModal') {
    closeProjectModal();
    return;
  }
  if (backdrop?.id === 'routineModal') {
    closeRoutineModal();
    return;
  }
  if (backdrop?.id === 'calendarBlockModal') {
    closeCalendarBlockModal();
    return;
  }

  const winBtn = e.target.closest('[data-window-action]');
  if (winBtn) {
    const state = getState();
    void windowControl(winBtn.dataset.windowAction, state.windowMode !== 'studio');
    return;
  }

  const actionEl = e.target.closest('[data-action]');
  if (!actionEl) return;

  const action = actionEl.dataset.action;
  if (handleSidebarAndModalAction(action, actionEl, e)) return;
  if (handleCalendarAction(action, actionEl, e)) return;

  switch (action) {
    case 'transition-mode': {
      const mode = actionEl.dataset.mode === 'last-non-island'
        ? (getState().lastNonIslandMode || 'mini')
        : actionEl.dataset.mode;
      if (mode) void transitionWindowMode(mode);
      break;
    }
    case 'toggle-sidebar':
      document.getElementById('leftSidebar')?.classList.toggle('is-collapsed');
      break;
    case 'new-doc': {
      createNewDocumentAction();
      setTimeout(() => {
        selectNodeContents(document.getElementById('docTitle'));
      }, 40);
      break;
    }
    case 'switch-tab':
      if (actionEl.dataset.tab) {
        switchTab(actionEl.dataset.tab);
        if (actionEl.dataset.tab === 'calendar') {
          setTimeout(() => scrollCalendarToHour(8), 20);
        }
      }
      break;
    case 'open-settings':
      toggleSettingsModal(true);
      break;
    case 'close-settings':
      toggleSettingsModal(false);
      break;
    case 'toggle-setting':
      if (actionEl.dataset.setting) void toggleSetting(actionEl.dataset.setting);
      break;
    case 'set-font-scale':
      if (actionEl.dataset.scale) setFontScale(actionEl.dataset.scale);
      break;
    case 'add-widget-task':
      addTaskFromWidget();
      break;
    case 'open-calendar-from-mini':
      switchTab('calendar');
      void transitionWindowMode('studio');
      break;
    case 'insert-checklist':
      insertChecklistItem();
      break;
    case 'block-format':
      if (actionEl.dataset.tag) applyBlockFormat(actionEl.dataset.tag);
      break;
    case 'exec-format':
      if (actionEl.dataset.cmd) execFormat(actionEl.dataset.cmd);
      break;
    case 'insert-divider':
      insertDivider();
      break;
    case 'open-comment-composer':
      openCommentComposer();
      break;
    case 'close-comment-composer':
      closeCommentComposer();
      break;
    case 'commit-comment':
      commitComment();
      break;
    default:
      break;
  }
}

function handleGlobalKeydown(e) {
  const state = getState();

  if (e.key === 'Escape') {
    cancelActiveCalendarGesture();
    if (isClockPickerOpen()) {
      closeClockPicker();
      return;
    }
    closeContextMenus();
    closeCommentComposer();
    toggleSettingsModal(false);
    closeConfirmDeleteModal();
    closeProjectModal();
    closeRoutineModal();
    closeCalendarBlockModal();
    return;
  }

  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
    const key = e.key.toLowerCase();
    if (key === 'b') {
      const editorEl = document.getElementById('docEditorBody');
      if (state.windowMode === 'studio' && !editorEl?.contains(document.activeElement) && !isAnyModalOpen()) {
        e.preventDefault();
        document.getElementById('leftSidebar')?.classList.toggle('is-collapsed');
      }
      return;
    }
    if (key === 'n') {
      if (!isAnyModalOpen()) {
        e.preventDefault();
        if (isCalendarActive()) {
          openCalendarBlockModal(null);
        } else {
          createNewDocumentAction();
          setTimeout(() => {
            selectNodeContents(document.getElementById('docTitle'));
          }, 40);
        }
      }
      return;
    }
  }

  handleCalendarKeydown(e);
}

window.addEventListener('DOMContentLoaded', async () => {
  initAppState();

  subscribe((_, reason) => {
    if (reason === 'sidebar') {
      renderSidebar();
      syncStudioCanvasVisibility();
      if (isCalendarActive()) renderCalendarView();
    }
    if (reason === 'settings') applySettingsUI();
    if (reason === 'document') loadActiveDocument();
    if (reason === 'calendar') {
      if (getState().windowMode === 'mini') {
        renderWidgetCalendarPill();
      } else if (isCalendarActive()) {
        renderCalendarView();
      } else {
        syncCalendarDockUI();
      }
    }
  });

  onWindowModeChange((mode) => {
    applyWindowModeClasses(mode);
    if (mode === 'mini') {
      renderWidgetChecklist();
    } else if (mode === 'studio') {
      loadActiveDocument();
      if (isCalendarActive()) {
        renderCalendarView();
        setTimeout(() => scrollCalendarToHour(8), 40);
      }
    }
  });

  bindQuotaBanner();
  bindClockPickerEvents();
  bindEditorListeners();
  bindCalendarListeners();

  document.addEventListener('click', handleGlobalClick);
  document.addEventListener('keydown', handleGlobalKeydown);
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#selectionCommentChip') && !e.target.closest('#commentComposerCard')) {
      document.getElementById('selectionCommentChip')?.classList.add('hidden');
    }
    if (!e.target.closest('#docContextMenu')) {
      closeContextMenus();
    }
    if (isClockPickerOpen() && !e.target.closest('#routineClockPopover') && !e.target.closest('#routineClockToggleBtn')) {
      closeClockPicker();
    }
  });

  const volInput = document.getElementById('rangeOverlayVolume');
  volInput?.addEventListener('input', (e) => {
    setOverlayVolume(e.target.value);
  });

  document.getElementById('calSettingStartHour')?.addEventListener('change', (e) => {
    updateCalendarSetting('startHour', Number(e.target.value));
  });
  document.getElementById('calSettingEndHour')?.addEventListener('change', (e) => {
    updateCalendarSetting('endHour', Number(e.target.value));
  });

  document.getElementById('projectNameInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('projectSaveBtn')?.click();
    }
  });

  applySettingsUI();
  renderSidebar();
  syncStudioCanvasVisibility();
  loadActiveDocument();
  if (isCalendarActive()) {
    renderCalendarView();
  }
  await startScheduler();
  try {
    await initWindowLifecycle();
  } catch (err) {
    console.error('Window lifecycle init error:', err);
  }
});
