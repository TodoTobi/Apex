let browserPreviewFrame = null;
let browserPreviewGeneration = 0;

/** @returns {boolean} */
export function isTauriEnv() {
  return Boolean(window.__TAURI__?.window);
}

function getCurrentTauriWindow() {
  return window.__TAURI__?.window?.getCurrentWindow?.() ?? null;
}

/**
 * Executes window minimize/maximize/close controls.
 * @param {'minimize' | 'maximize' | 'close'} action
 * @param {boolean} isCompactMode
 */
export async function windowControl(action, isCompactMode = false) {
  const tauriWindow = getCurrentTauriWindow();
  if (tauriWindow) {
    if (action === 'minimize') {
      if (isCompactMode) return;
      await tauriWindow.minimize();
    } else if (action === 'maximize') {
      await tauriWindow.toggleMaximize();
    } else if (action === 'close') {
      await tauriWindow.close();
    }
    return;
  }

  if (action === 'maximize') {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  }
}

/** @returns {Promise<Array<{ position: { x: number, y: number }, size: { width: number, height: number }, scaleFactor?: number }>>} */
export async function getAvailableMonitors() {
  const fn = window.__TAURI__?.window?.availableMonitors;
  if (typeof fn !== 'function') return [];
  try {
    const monitors = await fn();
    return Array.isArray(monitors) ? monitors : [];
  } catch {
    return [];
  }
}

export async function getCurrentMonitor() {
  const win = getCurrentTauriWindow();
  if (!win?.currentMonitor) return null;
  try {
    return await win.currentMonitor();
  } catch {
    return null;
  }
}

export async function getOuterPosition() {
  const win = getCurrentTauriWindow();
  if (!win?.outerPosition) return null;
  try {
    return await win.outerPosition();
  } catch {
    return null;
  }
}

/**
 * Applies native window sizing, positioning, taskbar visibility and Z-order.
 * @param {object} opts
 */
export async function applyWindowGeometry(opts) {
  const tauriApi = window.__TAURI__;
  const win = getCurrentTauriWindow();
  if (!tauriApi?.window || !win) return;

  const LogicalSize = tauriApi.window.LogicalSize || tauriApi.dpi?.LogicalSize;
  const LogicalPosition = tauriApi.window.LogicalPosition || tauriApi.dpi?.LogicalPosition;
  const PhysicalPosition = tauriApi.window.PhysicalPosition || tauriApi.dpi?.PhysicalPosition;

  if (typeof opts.alwaysOnTop === 'boolean' && win.setAlwaysOnTop) {
    try { await win.setAlwaysOnTop(opts.alwaysOnTop); } catch {}
  }
  if (typeof opts.skipTaskbar === 'boolean' && win.setSkipTaskbar) {
    try { await win.setSkipTaskbar(opts.skipTaskbar); } catch {}
  }
  if (opts.logicalSize && LogicalSize && win.setSize) {
    await win.setSize(new LogicalSize(opts.logicalSize.width, opts.logicalSize.height));
  }
  if (opts.physicalPosition && PhysicalPosition && win.setPosition) {
    await win.setPosition(new PhysicalPosition(opts.physicalPosition.x, opts.physicalPosition.y));
  } else if (opts.logicalPosition && LogicalPosition && win.setPosition) {
    await win.setPosition(new LogicalPosition(opts.logicalPosition.x, opts.logicalPosition.y));
  } else if (opts.center && win.center) {
    await win.center();
  }
}

export async function setAlwaysOnTop(enabled) {
  const win = getCurrentTauriWindow();
  if (!win?.setAlwaysOnTop) return;
  try { await win.setAlwaysOnTop(Boolean(enabled)); } catch {}
}

export async function setSkipTaskbar(enabled) {
  const win = getCurrentTauriWindow();
  if (!win?.setSkipTaskbar) return;
  try { await win.setSkipTaskbar(Boolean(enabled)); } catch {}
}

export async function setWidgetToolwindow(isToolwindow) {
  const invoke = window.__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') return;
  try {
    await invoke('set_widget_toolwindow', { isToolwindow: Boolean(isToolwindow) });
  } catch {}
}

export async function getAutostartEnabled() {
  const invoke = window.__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') return null;
  try {
    return Boolean(await invoke('get_autostart_enabled'));
  } catch {
    return null;
  }
}

export async function setAutostartEnabled(enabled) {
  const invoke = window.__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') return null;
  try {
    return Boolean(await invoke('set_autostart_enabled', { enabled: Boolean(enabled) }));
  } catch {
    return null;
  }
}

export async function bindWindowMoved(handler) {
  const win = getCurrentTauriWindow();
  if (!win?.onMoved) return () => {};
  try {
    return await win.onMoved(handler);
  } catch {
    return () => {};
  }
}

function unmountBrowserPreviewFrame() {
  if (browserPreviewFrame) {
    browserPreviewFrame.remove();
    browserPreviewFrame = null;
  }
}

/**
 * Triggers the native overlay window (or mounts overlay.html in a fullscreen iframe in browser preview).
 * @param {object} payload
 * @returns {Promise<number>}
 */
export async function invokeShowOverlay(payload) {
  const invoke = window.__TAURI__?.core?.invoke;
  if (typeof invoke === 'function') {
    return invoke('show_routine_overlay', { payload });
  }

  unmountBrowserPreviewFrame();
  browserPreviewGeneration += 1;
  const generationId = browserPreviewGeneration;
  const triggerPayload = { generationId, ...payload };

  const iframe = document.createElement('iframe');
  iframe.src = 'overlay.html';
  iframe.title = 'Apex Routine Preview';
  iframe.className = 'fixed inset-0 w-screen h-screen z-[9999] border-0 bg-transparent';
  iframe.addEventListener('load', () => {
    iframe.contentWindow?.postMessage(
      { type: 'apex:routine-trigger', payload: triggerPayload },
      window.location.origin
    );
    iframe.focus();
    iframe.contentWindow?.focus?.();
  });
  document.body.appendChild(iframe);
  browserPreviewFrame = iframe;
  return generationId;
}

export async function invokeOverlayReady() {
  const invoke = window.__TAURI__?.core?.invoke;
  if (typeof invoke === 'function') {
    return invoke('overlay_ready');
  }
  return null;
}

export async function invokeOverlayPresented(generationId) {
  const invoke = window.__TAURI__?.core?.invoke;
  if (typeof invoke === 'function') {
    return invoke('overlay_presented', { generationId });
  }
}

export async function invokeHideOverlay(generationId) {
  const invoke = window.__TAURI__?.core?.invoke;
  if (typeof invoke === 'function') {
    return invoke('hide_routine_overlay', { generationId });
  }
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(
      { type: 'apex:routine-dismissed', generationId },
      window.location.origin
    );
  }
}

export async function listenRoutineTrigger(callback) {
  const listen = window.__TAURI__?.event?.listen;
  let unlistenTauri = null;
  if (typeof listen === 'function') {
    unlistenTauri = await listen('routine:trigger', (event) => {
      callback(event.payload);
    });
  }

  const onMessage = (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type === 'apex:routine-trigger' && event.data.payload) {
      callback(event.data.payload);
    }
  };
  window.addEventListener('message', onMessage);

  return () => {
    if (typeof unlistenTauri === 'function') unlistenTauri();
    window.removeEventListener('message', onMessage);
  };
}

export async function listenRoutineDismissed(callback) {
  const listen = window.__TAURI__?.event?.listen;
  let unlistenTauri = null;
  if (typeof listen === 'function') {
    unlistenTauri = await listen('routine:dismissed', (event) => {
      callback(event.payload);
    });
  }

  const onMessage = (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type === 'apex:routine-dismissed') {
      unlistenBrowserOverlay(callback, event.data.generationId);
    }
  };
  window.addEventListener('message', onMessage);

  return () => {
    if (typeof unlistenTauri === 'function') unlistenTauri();
    window.removeEventListener('message', onMessage);
  };
}

function unlistenBrowserOverlay(callback, generationId) {
  unmountBrowserPreviewFrame();
  callback({ generationId });
}
