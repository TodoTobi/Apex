export const STORAGE_KEY = 'apex_workspace_v4';

/**
 * Loads and migrates persisted workspace state from a Storage-compatible backend.
 * @param {object} defaults
 * @param {Storage | undefined} storage
 * @returns {object}
 */
export function loadState(defaults, storage = globalThis.localStorage) {
  const base = structuredClone(defaults);
  if (!storage || typeof storage.getItem !== 'function') {
    return base;
  }

  let raw = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return base;
  }

  if (!raw) {
    return base;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return base;
    }

    const migratedMode = parsed.windowMode
      ? parsed.windowMode
      : (parsed.isWidgetMode === false ? 'studio' : 'mini');

    const validModes = new Set(['mini', 'studio', 'island']);
    const windowMode = validModes.has(migratedMode) ? migratedMode : 'mini';
    const lastNonIsland = (parsed.lastNonIslandMode === 'studio' || parsed.lastNonIslandMode === 'mini')
      ? parsed.lastNonIslandMode
      : (windowMode === 'island' ? 'mini' : windowMode);

    const merged = {
      ...base,
      ...parsed,
      windowMode,
      lastNonIslandMode: lastNonIsland,
      activeProjectId: parsed.activeProjectId ?? null,
      projects: Array.isArray(parsed.projects) ? parsed.projects : base.projects,
      documents: Array.isArray(parsed.documents) && parsed.documents.length > 0 ? parsed.documents : base.documents,
      routines: Array.isArray(parsed.routines) ? parsed.routines : [],
      calendarBlocks: Array.isArray(parsed.calendarBlocks)
        ? parsed.calendarBlocks
        : (Array.isArray(base.calendarBlocks) ? base.calendarBlocks : []),
      calendarTemplates: Array.isArray(parsed.calendarTemplates) && parsed.calendarTemplates.length > 0
        ? parsed.calendarTemplates
        : (Array.isArray(base.calendarTemplates) ? base.calendarTemplates : []),
      settings: {
        ...base.settings,
        ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
        calendar: {
          ...(base.settings?.calendar && typeof base.settings.calendar === 'object' ? base.settings.calendar : {}),
          ...(parsed.settings?.calendar && typeof parsed.settings.calendar === 'object' ? parsed.settings.calendar : {})
        }
      }
    };

    delete merged.isWidgetMode;
    return merged;
  } catch {
    return base;
  }
}

/**
 * Persists workspace state without redundant legacy flags.
 * @param {object} state
 * @param {Storage | undefined} storage
 * @returns {{ ok: true } | { ok: false, error: unknown, isQuotaExceeded: boolean }}
 */
export function saveState(state, storage = globalThis.localStorage) {
  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, error: new Error('Storage unavailable'), isQuotaExceeded: false };
  }

  const serializable = { ...state };
  delete serializable.isWidgetMode;

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(serializable));
    return { ok: true };
  } catch (error) {
    const isQuotaExceeded = Boolean(
      error && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error.code === 22)
    );
    return { ok: false, error, isQuotaExceeded };
  }
}
