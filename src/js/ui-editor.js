import {
  getActiveDoc,
  getState,
  isMiniMode,
  persist,
  updateActiveDocContent,
  updateActiveDocTitle
} from './app-controller.js';
import { sanitizeDocumentHtml } from './domain-workspace.js';
import { BLOCK_COLORS, getActiveOrNextBlockToday, minsToTime } from './domain-calendar.js';
import { escapeHtml } from './ui-sidebar-modals.js';

let savedSelectionRange = null;

/**
 * Selects the contents of a single target element cleanly without selecting the whole editor.
 * @param {HTMLElement | null} el
 */
export function selectNodeContents(el) {
  if (!el) return;
  el.focus();
  const range = document.createRange();
  const sel = window.getSelection();
  range.selectNodeContents(el);
  sel?.removeAllRanges();
  sel?.addRange(range);
}

export function setCaretToEnd(el) {
  if (!el) return;
  el.focus();
  const range = document.createRange();
  const sel = window.getSelection();
  range.selectNodeContents(el);
  range.collapse(false);
  sel?.removeAllRanges();
  sel?.addRange(range);
}

export function loadActiveDocument() {
  const doc = getActiveDoc();
  if (!doc) return;

  const dateEl = document.getElementById('docCreatedDate');
  const titleEl = document.getElementById('docTitle');
  const editorEl = document.getElementById('docEditorBody');

  if (dateEl) dateEl.innerText = doc.createdAt || '';
  if (titleEl) titleEl.innerText = doc.title || '';
  if (editorEl) {
    editorEl.innerHTML = sanitizeDocumentHtml(doc.content || '');
    editorEl.querySelectorAll('.checklist-row').forEach((row) => {
      row.removeAttribute('contenteditable');
      const btn = row.querySelector('button');
      if (btn) {
        btn.setAttribute('contenteditable', 'false');
        btn.classList.add('select-none');
      }
    });
  }

  renderCommentsUI();
  if (isMiniMode()) {
    renderWidgetChecklist();
  }
}

function syncEditorToState() {
  const editorEl = document.getElementById('docEditorBody');
  if (!editorEl) return;
  updateActiveDocContent(editorEl.innerHTML);
}

export function renderWidgetCalendarPill() {
  const pill = document.getElementById('widgetCalendarPill');
  if (!pill) return;

  const match = getActiveOrNextBlockToday(getState().calendarBlocks || [], new Date());
  if (!match) {
    pill.classList.add('hidden');
    pill.innerHTML = '';
    return;
  }

  const { status, block } = match;
  const pal = BLOCK_COLORS[block.color] || BLOCK_COLORS.toad;
  const statusLabel = status === 'active' ? 'Ahora' : 'Próximo';
  const timeLabel = status === 'active'
    ? `hasta ${minsToTime(block.end)}`
    : minsToTime(block.start);

  pill.innerHTML = `
    <div class="flex items-center gap-2 min-w-0 flex-1">
      <span class="w-2 h-2 rounded-full shrink-0" style="background:${pal.bg}"></span>
      <span class="text-[10px] font-bold uppercase tracking-wider text-neutral-500 shrink-0">${statusLabel}</span>
      <span class="text-[12px] font-semibold text-neutral-900 truncate">${escapeHtml(block.emoji || '⭐')} ${escapeHtml(block.title)}</span>
    </div>
    <span class="text-[11px] font-semibold text-neutral-500 tabular-nums shrink-0">${timeLabel}</span>
  `;
  pill.classList.remove('hidden');
}

export function renderWidgetChecklist() {
  renderWidgetCalendarPill();
  const doc = getActiveDoc();
  if (!doc) return;

  const titleEl = document.getElementById('widgetDocTitle');
  const container = document.getElementById('widgetTasksContainer');
  const badge = document.getElementById('widgetProgressBadge');
  if (!container) return;

  if (titleEl) titleEl.innerText = doc.title || 'Sin título';
  container.innerHTML = '';

  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = sanitizeDocumentHtml(doc.content || '');
  const rows = tempDiv.querySelectorAll('.checklist-row');

  if (rows.length === 0) {
    container.innerHTML = `
      <div class="text-[13px] text-neutral-400 py-8 text-center">
        No hay tareas en este documento.<br/>Toca "Añadir tarea" abajo para empezar.
      </div>
    `;
    if (badge) badge.innerText = '0/0';
    return;
  }

  let completedCount = 0;
  rows.forEach((row, idx) => {
    const span = row.querySelector('span');
    const btn = row.querySelector('button');
    const isChecked = Boolean(btn?.classList.contains('bg-neutral-950') || span?.classList.contains('line-through'));
    if (isChecked) completedCount += 1;

    const item = document.createElement('div');
    item.className = 'flex items-center gap-3 p-3 rounded-2xl bg-neutral-50/80 hover:bg-neutral-100/70 transition-all group';
    item.innerHTML = `
      <button type="button" data-action="widget-toggle-task" data-task-idx="${idx}" class="w-4 h-4 rounded-full border ${isChecked ? 'bg-neutral-950 border-neutral-950' : 'border-neutral-400'} flex items-center justify-center flex-shrink-0 transition-all">
        ${isChecked ? '<svg class="w-2.5 h-2.5 text-white pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
      </button>
      <span contenteditable="true" spellcheck="false" data-task-idx="${idx}" class="widget-task-text flex-1 text-[14px] ${isChecked ? 'line-through text-neutral-400' : 'text-neutral-900'}">${escapeHtml(span ? span.innerText : '')}</span>
      <button type="button" data-action="widget-delete-task" data-task-idx="${idx}" class="opacity-0 group-hover:opacity-100 text-neutral-400 hover:text-neutral-900 px-1 text-[14px] transition-opacity" title="Borrar tarea">×</button>
    `;
    container.appendChild(item);
  });

  if (badge) badge.innerText = `${completedCount}/${rows.length}`;
}

export function addTaskFromWidget() {
  const doc = getActiveDoc();
  if (!doc) return;
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = sanitizeDocumentHtml(doc.content || '');

  const newRow = document.createElement('div');
  newRow.className = 'checklist-row flex items-center gap-3 my-2';
  newRow.innerHTML = `
    <button contenteditable="false" class="w-4 h-4 rounded-full border border-neutral-400 flex items-center justify-center transition-all select-none flex-shrink-0"></button>
    <span class="flex-1 text-[15px] text-neutral-800 outline-none">Nueva tarea</span>
  `;
  tempDiv.appendChild(newRow);
  updateActiveDocContent(tempDiv.innerHTML);
  renderWidgetChecklist();

  setTimeout(() => {
    const inputs = document.querySelectorAll('#widgetTasksContainer .widget-task-text');
    const last = inputs[inputs.length - 1];
    selectNodeContents(last);
  }, 20);
}

function toggleWidgetTask(idx) {
  const doc = getActiveDoc();
  if (!doc) return;
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = sanitizeDocumentHtml(doc.content || '');
  const rows = tempDiv.querySelectorAll('.checklist-row');
  const targetRow = rows[idx];
  if (!targetRow) return;

  const btn = targetRow.querySelector('button');
  const span = targetRow.querySelector('span');
  if (!btn || !span) return;

  const checked = !btn.classList.contains('bg-neutral-950');
  btn.classList.toggle('bg-neutral-950', checked);
  btn.classList.toggle('border-neutral-950', checked);
  if (checked) {
    btn.innerHTML = '<svg class="w-2.5 h-2.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>';
    span.classList.add('line-through', 'text-neutral-400');
  } else {
    btn.innerHTML = '';
    span.classList.remove('line-through', 'text-neutral-400');
  }

  updateActiveDocContent(tempDiv.innerHTML);
  renderWidgetChecklist();
}

function updateWidgetTaskText(idx, newText) {
  const doc = getActiveDoc();
  if (!doc) return;
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = sanitizeDocumentHtml(doc.content || '');
  const rows = tempDiv.querySelectorAll('.checklist-row');
  if (rows[idx]?.querySelector('span')) {
    rows[idx].querySelector('span').innerText = newText;
    updateActiveDocContent(tempDiv.innerHTML);
  }
}

function deleteWidgetTask(idx) {
  const doc = getActiveDoc();
  if (!doc) return;
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = sanitizeDocumentHtml(doc.content || '');
  const rows = tempDiv.querySelectorAll('.checklist-row');
  if (rows[idx]) {
    rows[idx].remove();
    updateActiveDocContent(tempDiv.innerHTML);
    renderWidgetChecklist();
  }
}

export function execFormat(cmd, val = null) {
  const editor = document.getElementById('docEditorBody');
  if (!editor) return;
  editor.focus();

  const sel = window.getSelection();
  if (sel?.rangeCount && (cmd === 'insertUnorderedList' || cmd === 'insertOrderedList')) {
    const node = sel.anchorNode;
    const checkRow = node?.nodeType === Node.ELEMENT_NODE && node.classList.contains('checklist-row')
      ? node
      : (node?.parentElement?.closest?.('.checklist-row') || null);
    if (checkRow) {
      const span = checkRow.querySelector('span');
      const spanInner = span ? span.innerHTML.trim() : '';
      const p = document.createElement('p');
      p.innerHTML = (spanInner && spanInner !== '<br>') ? spanInner : '<br>';
      checkRow.replaceWith(p);
      setCaretToEnd(p);
    }
  }

  document.execCommand(cmd, false, val);
  syncEditorToState();
}

export function applyBlockFormat(tag) {
  document.getElementById('docEditorBody')?.focus();
  document.execCommand('formatBlock', false, tag);
  syncEditorToState();
}

export function insertDivider() {
  const editor = document.getElementById('docEditorBody');
  if (!editor) return;
  editor.focus();
  document.execCommand('insertHTML', false, '<hr class="my-5 border-neutral-200"/><p><br></p>');
  syncEditorToState();
}

export function insertChecklistItem() {
  const editor = document.getElementById('docEditorBody');
  if (!editor) return;
  const row = document.createElement('div');
  row.className = 'checklist-row flex items-center gap-3 my-2';
  row.innerHTML = `
    <button contenteditable="false" class="w-4 h-4 rounded-full border border-neutral-400 flex items-center justify-center transition-all select-none flex-shrink-0"></button>
    <span class="flex-1 text-[15px] text-neutral-800 outline-none">Nueva tarea</span>
  `;
  editor.appendChild(row);
  selectNodeContents(row.querySelector('span'));
  syncEditorToState();
}

function toggleCheck(btn) {
  const span = btn.nextElementSibling;
  if (!span) return;
  const checked = btn.classList.toggle('bg-neutral-950');
  btn.classList.toggle('border-neutral-950', checked);
  if (checked) {
    btn.innerHTML = '<svg class="w-2.5 h-2.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>';
    span.classList.add('line-through', 'text-neutral-400');
  } else {
    btn.innerHTML = '';
    span.classList.remove('line-through', 'text-neutral-400');
  }
  syncEditorToState();
}

function handleEditorKeydown(e) {
  const sel = window.getSelection();
  if (!sel?.rangeCount) return;
  const node = sel.anchorNode;
  const checkRow = node?.nodeType === Node.ELEMENT_NODE && node.classList.contains('checklist-row')
    ? node
    : (node?.parentElement?.closest?.('.checklist-row') || null);

  if (checkRow && e.key === 'Enter') {
    e.preventDefault();
    const span = checkRow.querySelector('span');
    const text = span ? span.innerText.trim() : '';

    if (text === '') {
      const p = document.createElement('p');
      p.innerHTML = '<br>';
      checkRow.replaceWith(p);
      setCaretToEnd(p);
      syncEditorToState();
      return;
    }

    const newRow = document.createElement('div');
    newRow.className = 'checklist-row flex items-center gap-3 my-2';
    newRow.innerHTML = `
      <button contenteditable="false" class="w-4 h-4 rounded-full border border-neutral-400 flex items-center justify-center transition-all select-none flex-shrink-0"></button>
      <span class="flex-1 text-[15px] text-neutral-800 outline-none"><br></span>
    `;
    checkRow.after(newRow);
    setCaretToEnd(newRow.querySelector('span'));
    syncEditorToState();
  } else if (checkRow && e.key === 'Backspace') {
    const span = checkRow.querySelector('span');
    const text = span ? span.innerText.trim() : '';
    if (text === '' || (sel.anchorOffset === 0 && sel.focusOffset === 0)) {
      e.preventDefault();
      const p = document.createElement('p');
      const spanInner = span ? span.innerHTML.trim() : '';
      p.innerHTML = (spanInner && spanInner !== '<br>') ? spanInner : '<br>';
      checkRow.replaceWith(p);
      setCaretToEnd(p);
      syncEditorToState();
    }
  } else if (e.key === 'Backspace') {
    const block = node?.nodeType === Node.ELEMENT_NODE && node.tagName === 'P'
      ? node
      : (node?.parentElement?.closest?.('p') || null);
    if (block && block.innerText.trim() === '' && block.previousElementSibling?.classList.contains('checklist-row')) {
      e.preventDefault();
      const prev = block.previousElementSibling;
      block.remove();
      setCaretToEnd(prev.querySelector('span') || prev);
      syncEditorToState();
    }
  }
}

function handleEditorPaste(e) {
  const clipboard = e.clipboardData;
  if (!clipboard) return;
  e.preventDefault();

  const html = clipboard.getData('text/html');
  const plain = clipboard.getData('text/plain') || '';
  const sel = window.getSelection();
  if (!sel?.rangeCount) return;

  const range = sel.getRangeAt(0);
  range.deleteContents();

  if (html) {
    const clean = sanitizeDocumentHtml(html);
    const tpl = document.createElement('template');
    tpl.innerHTML = clean;
    const frag = tpl.content;
    const lastNode = frag.lastChild;
    range.insertNode(frag);
    if (lastNode) {
      range.setStartAfter(lastNode);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  } else if (plain) {
    const textNode = document.createTextNode(plain);
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  syncEditorToState();
  updateGutterPositions();
}

// --- Comments ---

export function openCommentComposer() {
  const chip = document.getElementById('selectionCommentChip');
  const card = document.getElementById('commentComposerCard');
  const input = document.getElementById('commentInput');
  if (!chip || !card || !input) return;

  card.style.left = chip.style.left;
  card.style.top = chip.style.top;
  chip.classList.add('hidden');
  card.classList.remove('hidden');
  input.value = '';
  input.focus();
}

export function closeCommentComposer() {
  document.getElementById('commentComposerCard')?.classList.add('hidden');
}

export function commitComment() {
  const input = document.getElementById('commentInput');
  const note = input?.value.trim() || '';
  if (!note || !savedSelectionRange) return;

  const doc = getActiveDoc();
  if (!doc) return;
  if (!Array.isArray(doc.comments)) doc.comments = [];

  const commentId = 'c-' + Date.now();
  const span = document.createElement('span');
  span.className = 'comment-highlight';
  span.dataset.commentId = commentId;

  try {
    savedSelectionRange.surroundContents(span);
  } catch {
    span.textContent = savedSelectionRange.toString();
    savedSelectionRange.deleteContents();
    savedSelectionRange.insertNode(span);
  }

  doc.comments.push({ id: commentId, quote: span.textContent, note });
  closeCommentComposer();
  window.getSelection()?.removeAllRanges();
  syncEditorToState();
  renderCommentsUI();
}

export function focusComment(commentId) {
  const el = document.querySelector(`.comment-highlight[data-comment-id="${commentId}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('active-pulse');
  setTimeout(() => el.classList.remove('active-pulse'), 1400);
}

function removeComment(commentId) {
  const doc = getActiveDoc();
  if (!doc) return;
  doc.comments = (doc.comments || []).filter((c) => c.id !== commentId);
  const el = document.querySelector(`.comment-highlight[data-comment-id="${commentId}"]`);
  if (el?.parentNode) {
    const parent = el.parentNode;
    while (el.firstChild) parent.insertBefore(el.firstChild, el);
    parent.removeChild(el);
  }
  syncEditorToState();
  renderCommentsUI();
}

export function updateGutterPositions() {
  const doc = getActiveDoc();
  const gutter = document.getElementById('gutterContainer');
  const container = document.getElementById('fullDocumentView');
  if (!gutter || !container) return;
  gutter.innerHTML = '';
  if (!doc?.comments?.length) return;

  const containerRect = container.getBoundingClientRect();
  doc.comments.forEach((c, index) => {
    const highlightEl = document.querySelector(`.comment-highlight[data-comment-id="${c.id}"]`);
    if (!highlightEl) return;
    const rect = highlightEl.getBoundingClientRect();
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.dataset.action = 'focus-comment';
    badge.dataset.commentId = c.id;
    badge.className = 'gutter-marker pointer-events-auto';
    badge.style.top = `${rect.top - containerRect.top + container.scrollTop}px`;
    badge.textContent = String(index + 1);
    gutter.appendChild(badge);
  });
}

export function renderCommentsUI() {
  const doc = getActiveDoc();
  const chipsBar = document.getElementById('commentChipsBar');
  if (!chipsBar) return;
  chipsBar.innerHTML = '';
  if (!doc?.comments?.length) {
    updateGutterPositions();
    return;
  }

  doc.comments.forEach((c, index) => {
    const chip = document.createElement('div');
    chip.dataset.action = 'focus-comment';
    chip.dataset.commentId = c.id;
    chip.className = 'inline-flex items-center gap-2 bg-neutral-100 hover:bg-neutral-200/80 text-neutral-900 px-3 py-1 rounded-full text-[12px] cursor-pointer transition-all';
    chip.innerHTML = `
      <span class="w-4 h-4 rounded-full bg-neutral-950 text-white text-[10px] font-semibold flex items-center justify-center">${index + 1}</span>
      <span class="font-medium max-w-[200px] truncate">${escapeHtml(c.note)}</span>
      <button type="button" data-action="remove-comment" data-comment-id="${escapeHtml(c.id)}" class="text-neutral-400 hover:text-neutral-900 ml-1">×</button>
    `;
    chipsBar.appendChild(chip);
  });
  setTimeout(updateGutterPositions, 40);
}

export function bindEditorListeners() {
  const fullView = document.getElementById('fullDocumentView');
  const titleEl = document.getElementById('docTitle');
  const editorEl = document.getElementById('docEditorBody');
  const widgetTasks = document.getElementById('widgetTasksContainer');
  const chipsBar = document.getElementById('commentChipsBar');
  const gutter = document.getElementById('gutterContainer');

  fullView?.addEventListener('scroll', updateGutterPositions);

  titleEl?.addEventListener('input', () => {
    updateActiveDocTitle(titleEl.innerText, false);
  });
  titleEl?.addEventListener('blur', () => {
    const unique = updateActiveDocTitle(titleEl.innerText, true);
    if (unique !== null && titleEl.innerText !== unique) {
      titleEl.innerText = unique;
    }
  });
  titleEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const unique = updateActiveDocTitle(titleEl.innerText, true);
      if (unique !== null && titleEl.innerText !== unique) {
        titleEl.innerText = unique;
      }
      editorEl?.focus();
    }
  });

  editorEl?.addEventListener('input', () => {
    syncEditorToState();
    updateGutterPositions();
  });
  editorEl?.addEventListener('keydown', handleEditorKeydown);
  editorEl?.addEventListener('paste', handleEditorPaste);
  editorEl?.addEventListener('click', (e) => {
    const checkBtn = e.target.closest('.checklist-row button');
    if (checkBtn) {
      toggleCheck(checkBtn);
      return;
    }
    const highlight = e.target.closest('.comment-highlight[data-comment-id]');
    if (highlight?.dataset.commentId) {
      focusComment(highlight.dataset.commentId);
    }
  });

  widgetTasks?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const idx = Number(btn.dataset.taskIdx);
    if (btn.dataset.action === 'widget-toggle-task') toggleWidgetTask(idx);
    if (btn.dataset.action === 'widget-delete-task') deleteWidgetTask(idx);
  });
  widgetTasks?.addEventListener('input', (e) => {
    const span = e.target.closest('.widget-task-text');
    if (span) {
      updateWidgetTaskText(Number(span.dataset.taskIdx), span.innerText);
    }
  });
  widgetTasks?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.closest('.widget-task-text')) {
      e.preventDefault();
      addTaskFromWidget();
    }
  });

  chipsBar?.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('[data-action="remove-comment"]');
    if (removeBtn) {
      e.stopPropagation();
      if (removeBtn.dataset.commentId) removeComment(removeBtn.dataset.commentId);
      return;
    }
    const chip = e.target.closest('[data-action="focus-comment"]');
    if (chip?.dataset.commentId) focusComment(chip.dataset.commentId);
  });

  gutter?.addEventListener('click', (e) => {
    const badge = e.target.closest('[data-action="focus-comment"]');
    if (badge?.dataset.commentId) focusComment(badge.dataset.commentId);
  });

  document.addEventListener('mouseup', (e) => {
    if (isMiniMode()) return;
    if (e.target.closest('#selectionCommentChip') || e.target.closest('#commentComposerCard')) return;
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !editorEl?.contains(sel.anchorNode)) return;
      if (sel.toString().trim().length < 2) return;

      savedSelectionRange = sel.getRangeAt(0).cloneRange();
      const rect = savedSelectionRange.getBoundingClientRect();
      const chip = document.getElementById('selectionCommentChip');
      if (!chip) return;
      chip.style.left = `${Math.min(window.innerWidth - 130, Math.max(16, rect.left + rect.width / 2 - 55))}px`;
      chip.style.top = `${Math.max(16, rect.top - 42)}px`;
      chip.classList.remove('hidden');
      chip.classList.add('flex');
    }, 20);
  });

  persist();
}
