use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, Position, Size, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_autostart::ManagerExt;

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineOverlayPayload {
    pub id: String,
    pub title: String,
    pub note: String,
    pub scheduled_time: String,
    pub fired_at: String,
    pub sound_enabled: bool,
    pub volume: f64,
    pub is_preview: bool,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineTriggerEvent {
    pub generation_id: u64,
    #[serde(flatten)]
    pub payload: RoutineOverlayPayload,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineDismissedEvent {
    pub generation_id: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MonitorBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug)]
pub struct OverlayState {
    pub pending_payload: Option<RoutineTriggerEvent>,
    pub pending_monitor: Option<MonitorBounds>,
    pub generation_id: u64,
    pub overlay_visible: bool,
    pub main_is_toolwindow: bool,
    pub prev_fg_hwnd: Option<isize>,
}

impl Default for OverlayState {
    fn default() -> Self {
        Self {
            pending_payload: None,
            pending_monitor: None,
            generation_id: 0,
            overlay_visible: false,
            main_is_toolwindow: true,
            prev_fg_hwnd: None,
        }
    }
}

#[cfg(target_os = "windows")]
fn set_toolwindow_style(hwnd: isize, is_toolwindow: bool) {
    unsafe extern "system" {
        fn GetWindowLongPtrW(hWnd: isize, nIndex: i32) -> isize;
        fn SetWindowLongPtrW(hWnd: isize, nIndex: i32, dwNewLong: isize) -> isize;
        fn SetWindowPos(
            hWnd: isize,
            hWndInsertAfter: isize,
            X: i32,
            Y: i32,
            cx: i32,
            cy: i32,
            uFlags: u32,
        ) -> i32;
    }
    const GWL_EXSTYLE: i32 = -20;
    const WS_EX_TOOLWINDOW: isize = 0x0000_0080;
    const WS_EX_APPWINDOW: isize = 0x0004_0000;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOZORDER: u32 = 0x0004;
    const SWP_FRAMECHANGED: u32 = 0x0020;
    const SWP_NOACTIVATE: u32 = 0x0010;

    unsafe {
        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let new_style = if is_toolwindow {
            (ex_style | WS_EX_TOOLWINDOW) & !WS_EX_APPWINDOW
        } else {
            (ex_style & !WS_EX_TOOLWINDOW) | WS_EX_APPWINDOW
        };
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_style);
        SetWindowPos(
            hwnd,
            0,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED | SWP_NOACTIVATE,
        );
    }
}

#[cfg(target_os = "windows")]
fn force_foreground_window(hwnd: isize) {
    unsafe extern "system" {
        fn GetForegroundWindow() -> isize;
        fn GetWindowThreadProcessId(hWnd: isize, lpdwProcessId: *mut u32) -> u32;
        fn GetCurrentThreadId() -> u32;
        fn AttachThreadInput(idAttach: u32, idAttachTo: u32, fAttach: i32) -> i32;
        fn SetForegroundWindow(hWnd: isize) -> i32;
        fn BringWindowToTop(hWnd: isize) -> i32;
        fn ShowWindow(hWnd: isize, nCmdShow: i32) -> i32;
        fn SetWindowPos(
            hWnd: isize,
            hWndInsertAfter: isize,
            X: i32,
            Y: i32,
            cx: i32,
            cy: i32,
            uFlags: u32,
        ) -> i32;
    }

    const SW_RESTORE: i32 = 9;
    const HWND_TOPMOST: isize = -1;
    const HWND_NOTOPMOST: isize = -2;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_SHOWWINDOW: u32 = 0x0040;

    unsafe {
        let fg_hwnd = GetForegroundWindow();
        let fg_thread = GetWindowThreadProcessId(fg_hwnd, std::ptr::null_mut());
        let cur_thread = GetCurrentThreadId();

        if fg_thread != 0 && fg_thread != cur_thread {
            AttachThreadInput(cur_thread, fg_thread, 1);
            ShowWindow(hwnd, SW_RESTORE);
            SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
            SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);
            AttachThreadInput(cur_thread, fg_thread, 0);
        } else {
            ShowWindow(hwnd, SW_RESTORE);
            SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
            SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);
        }
    }
}

#[cfg(target_os = "windows")]
fn current_foreground_hwnd() -> Option<isize> {
    unsafe extern "system" {
        fn GetForegroundWindow() -> isize;
    }
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd != 0 { Some(hwnd) } else { None }
}

#[cfg(target_os = "windows")]
fn monitor_bounds_from_hwnd(hwnd: isize) -> Option<MonitorBounds> {
    #[repr(C)]
    #[derive(Default)]
    struct Rect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    #[repr(C)]
    struct MonitorInfo {
        cb_size: u32,
        rc_monitor: Rect,
        rc_work: Rect,
        dw_flags: u32,
    }

    unsafe extern "system" {
        fn MonitorFromWindow(hwnd: isize, dwFlags: u32) -> isize;
        fn GetMonitorInfoW(hMonitor: isize, lpmi: *mut MonitorInfo) -> i32;
    }

    const MONITOR_DEFAULTTONEAREST: u32 = 2;

    unsafe {
        let hmon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        if hmon == 0 {
            return None;
        }
        let mut info = MonitorInfo {
            cb_size: std::mem::size_of::<MonitorInfo>() as u32,
            rc_monitor: Rect::default(),
            rc_work: Rect::default(),
            dw_flags: 0,
        };
        if GetMonitorInfoW(hmon, &mut info) == 0 {
            return None;
        }
        let width = (info.rc_monitor.right - info.rc_monitor.left).max(1) as u32;
        let height = (info.rc_monitor.bottom - info.rc_monitor.top).max(1) as u32;
        Some(MonitorBounds {
            x: info.rc_monitor.left,
            y: info.rc_monitor.top,
            width,
            height,
        })
    }
}

#[cfg(target_os = "windows")]
fn apply_dwm_backdrop(hwnd: isize) {
    #[link(name = "dwmapi")]
    unsafe extern "system" {
        fn DwmSetWindowAttribute(
            hwnd: isize,
            dwAttribute: u32,
            pvAttribute: *const i32,
            cbAttribute: u32,
        ) -> i32;
    }

    const DWMWA_SYSTEMBACKDROP_TYPE: u32 = 38;
    const DWMSBT_TRANSIENTWINDOW: i32 = 3;

    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_SYSTEMBACKDROP_TYPE,
            &DWMSBT_TRANSIENTWINDOW,
            std::mem::size_of::<i32>() as u32,
        );
    }
}

#[cfg(target_os = "windows")]
fn present_topmost_overlay(hwnd: isize, bounds: Option<MonitorBounds>) {
    unsafe extern "system" {
        fn GetForegroundWindow() -> isize;
        fn GetWindowThreadProcessId(hWnd: isize, lpdwProcessId: *mut u32) -> u32;
        fn GetCurrentThreadId() -> u32;
        fn AttachThreadInput(idAttach: u32, idAttachTo: u32, fAttach: i32) -> i32;
        fn SetForegroundWindow(hWnd: isize) -> i32;
        fn BringWindowToTop(hWnd: isize) -> i32;
        fn ShowWindow(hWnd: isize, nCmdShow: i32) -> i32;
        fn SetWindowPos(
            hWnd: isize,
            hWndInsertAfter: isize,
            X: i32,
            Y: i32,
            cx: i32,
            cy: i32,
            uFlags: u32,
        ) -> i32;
    }

    const SW_SHOW: i32 = 5;
    const HWND_TOPMOST: isize = -1;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_SHOWWINDOW: u32 = 0x0040;

    let (x, y, cx, cy, pos_flags) = if let Some(b) = bounds {
        (b.x, b.y, b.width as i32, b.height as i32, SWP_SHOWWINDOW)
    } else {
        (0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW)
    };

    unsafe {
        let fg_hwnd = GetForegroundWindow();
        let fg_thread = GetWindowThreadProcessId(fg_hwnd, std::ptr::null_mut());
        let cur_thread = GetCurrentThreadId();

        if fg_thread != 0 && fg_thread != cur_thread {
            AttachThreadInput(cur_thread, fg_thread, 1);
            ShowWindow(hwnd, SW_SHOW);
            SetWindowPos(hwnd, HWND_TOPMOST, x, y, cx, cy, pos_flags);
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);
            AttachThreadInput(cur_thread, fg_thread, 0);
        } else {
            ShowWindow(hwnd, SW_SHOW);
            SetWindowPos(hwnd, HWND_TOPMOST, x, y, cx, cy, pos_flags);
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);
        }
    }
}

#[cfg(target_os = "windows")]
fn restore_previous_foreground(hwnd: isize) {
    unsafe extern "system" {
        fn IsWindow(hWnd: isize) -> i32;
        fn GetForegroundWindow() -> isize;
        fn GetWindowThreadProcessId(hWnd: isize, lpdwProcessId: *mut u32) -> u32;
        fn GetCurrentThreadId() -> u32;
        fn AttachThreadInput(idAttach: u32, idAttachTo: u32, fAttach: i32) -> i32;
        fn SetForegroundWindow(hWnd: isize) -> i32;
    }

    unsafe {
        if IsWindow(hwnd) == 0 {
            return;
        }
        let fg_hwnd = GetForegroundWindow();
        let fg_thread = GetWindowThreadProcessId(fg_hwnd, std::ptr::null_mut());
        let cur_thread = GetCurrentThreadId();

        if fg_thread != 0 && fg_thread != cur_thread {
            AttachThreadInput(cur_thread, fg_thread, 1);
            SetForegroundWindow(hwnd);
            AttachThreadInput(cur_thread, fg_thread, 0);
        } else {
            SetForegroundWindow(hwnd);
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn set_toolwindow_style(_hwnd: isize, _is_toolwindow: bool) {}
#[cfg(not(target_os = "windows"))]
fn force_foreground_window(_hwnd: isize) {}
#[cfg(not(target_os = "windows"))]
fn current_foreground_hwnd() -> Option<isize> {
    None
}
#[cfg(not(target_os = "windows"))]
fn monitor_bounds_from_hwnd(_hwnd: isize) -> Option<MonitorBounds> {
    None
}
#[cfg(not(target_os = "windows"))]
fn apply_dwm_backdrop(_hwnd: isize) {}
#[cfg(not(target_os = "windows"))]
fn present_topmost_overlay(_hwnd: isize, _bounds: Option<MonitorBounds>) {}
#[cfg(not(target_os = "windows"))]
fn restore_previous_foreground(_hwnd: isize) {}

fn resolve_main_browser_args(app: &tauri::AppHandle) -> Option<String> {
    app.config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .and_then(|w| w.additional_browser_args.clone())
}

fn fallback_monitor_bounds(app: &tauri::AppHandle) -> MonitorBounds {
    let monitor = app
        .get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());

    if let Some(m) = monitor {
        let pos = m.position();
        let size = m.size();
        return MonitorBounds {
            x: pos.x,
            y: pos.y,
            width: size.width.max(1),
            height: size.height.max(1),
        };
    }

    MonitorBounds {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    }
}

fn cleanup_and_emit_dismissed(app: &tauri::AppHandle, expected_gen_id: Option<u64>) {
    let (emit_gen, prev_fg) = {
        let state = app.state::<Mutex<OverlayState>>();
        let Ok(mut guard) = state.lock() else {
            return;
        };
        if let Some(expected) = expected_gen_id {
            if guard.generation_id != expected || guard.overlay_visible || guard.pending_payload.is_none() {
                return;
            }
        } else if !guard.overlay_visible && guard.pending_payload.is_none() {
            return;
        }
        guard.overlay_visible = false;
        guard.pending_payload = None;
        guard.pending_monitor = None;
        (guard.generation_id, guard.prev_fg_hwnd.take())
    };

    if let Some(ov) = app.get_webview_window("overlay") {
        let _ = ov.destroy();
    }
    if let Some(fg) = prev_fg {
        restore_previous_foreground(fg);
    }
    let _ = app.emit_to("main", "routine:dismissed", RoutineDismissedEvent { generation_id: emit_gen });
}

#[tauri::command]
async fn show_routine_overlay(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    payload: RoutineOverlayPayload,
    state: tauri::State<'_, Mutex<OverlayState>>,
) -> Result<u64, String> {
    if window.label() != "main" {
        return Err("Forbidden caller window".to_string());
    }

    if app.get_webview_window("overlay").is_some() {
        return Err("Overlay window is already active".to_string());
    }

    let fg_hwnd = current_foreground_hwnd();
    let target_monitor = if !payload.is_preview {
        fg_hwnd
            .and_then(monitor_bounds_from_hwnd)
            .unwrap_or_else(|| fallback_monitor_bounds(&app))
    } else {
        fallback_monitor_bounds(&app)
    };

    let gen_id = {
        let mut guard = state.lock().map_err(|_| "OverlayState lock poisoned".to_string())?;
        if guard.overlay_visible {
            return Err("Overlay is already visible".to_string());
        }
        guard.generation_id += 1;
        let next_id = guard.generation_id;
        guard.prev_fg_hwnd = fg_hwnd;
        guard.pending_monitor = Some(target_monitor);
        guard.pending_payload = Some(RoutineTriggerEvent {
            generation_id: next_id,
            payload,
        });
        next_id
    };

    let mut builder = WebviewWindowBuilder::new(&app, "overlay", WebviewUrl::App("overlay.html".into()))
        .title("Apex Aviso")
        .visible(false)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .inner_size(320.0, 240.0);

    if let Some(args) = resolve_main_browser_args(&app) {
        builder = builder.additional_browser_args(&args);
    }

    if let Err(err) = builder.build() {
        if let Ok(mut guard) = state.lock() {
            if guard.generation_id == gen_id {
                guard.pending_payload = None;
                guard.pending_monitor = None;
                guard.prev_fg_hwnd = None;
            }
        }
        return Err(format!("Failed to build overlay window: {err}"));
    }

    let app_handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(5000));
        cleanup_and_emit_dismissed(&app_handle, Some(gen_id));
    });

    Ok(gen_id)
}

#[tauri::command]
fn overlay_ready(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Mutex<OverlayState>>,
) -> Result<Option<RoutineTriggerEvent>, String> {
    if window.label() != "overlay" {
        return Err("Forbidden caller window".to_string());
    }
    let guard = state.lock().map_err(|_| "OverlayState lock poisoned".to_string())?;
    Ok(guard.pending_payload.clone())
}

#[tauri::command]
async fn overlay_presented(
    window: tauri::WebviewWindow,
    generation_id: u64,
    state: tauri::State<'_, Mutex<OverlayState>>,
) -> Result<(), String> {
    if window.label() != "overlay" {
        return Err("Forbidden caller window".to_string());
    }

    let bounds = {
        let mut guard = state.lock().map_err(|_| "OverlayState lock poisoned".to_string())?;
        if guard.generation_id != generation_id {
            return Err("Stale overlay generation".to_string());
        }
        guard.overlay_visible = true;
        guard.pending_payload = None;
        guard.pending_monitor.take()
    };

    if let Some(b) = bounds {
        let _ = window.set_position(Position::Physical(PhysicalPosition::new(b.x, b.y)));
        let _ = window.set_size(Size::Physical(PhysicalSize::new(b.width, b.height)));
    }

    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = window.hwnd() {
        let raw = hwnd.0 as isize;
        apply_dwm_backdrop(raw);
        present_topmost_overlay(raw, bounds);
    }

    let _ = window.show();
    let _ = window.set_focus();
    Ok(())
}

#[tauri::command]
async fn hide_routine_overlay(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    generation_id: u64,
    state: tauri::State<'_, Mutex<OverlayState>>,
) -> Result<(), String> {
    if window.label() != "overlay" {
        return Err("Forbidden caller window".to_string());
    }

    let prev_fg = {
        let mut guard = state.lock().map_err(|_| "OverlayState lock poisoned".to_string())?;
        if guard.generation_id != generation_id {
            return Ok(());
        }
        guard.overlay_visible = false;
        guard.pending_payload = None;
        guard.pending_monitor = None;
        guard.prev_fg_hwnd.take()
    };

    let _ = window.destroy();
    if let Some(fg) = prev_fg {
        restore_previous_foreground(fg);
    }
    let _ = app.emit_to("main", "routine:dismissed", RoutineDismissedEvent { generation_id });
    Ok(())
}

#[tauri::command]
async fn set_widget_toolwindow(
    window: tauri::WebviewWindow,
    is_toolwindow: bool,
    state: tauri::State<'_, Mutex<OverlayState>>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Forbidden caller window".to_string());
    }
    {
        let mut guard = state.lock().map_err(|_| "OverlayState lock poisoned".to_string())?;
        guard.main_is_toolwindow = is_toolwindow;
    }
    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = window.hwnd() {
        set_toolwindow_style(hwnd.0 as isize, is_toolwindow);
    }
    Ok(())
}

#[tauri::command]
fn get_autostart_enabled(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("Forbidden caller window".to_string());
    }
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn set_autostart_enabled(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    enabled: bool,
) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("Forbidden caller window".to_string());
    }
    let manager = app.autolaunch();
    if enabled {
        manager.enable().map_err(|e| e.to_string())?;
    } else {
        manager.disable().map_err(|e| e.to_string())?;
    }
    manager.is_enabled().map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Mutex::new(OverlayState::default()))
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let (overlay_active, is_toolwindow) = {
                let state = app.state::<Mutex<OverlayState>>();
                state
                    .lock()
                    .map(|g| (g.overlay_visible, g.main_is_toolwindow))
                    .unwrap_or((false, true))
            };

            if overlay_active {
                if let Some(ov) = app.get_webview_window("overlay") {
                    #[cfg(target_os = "windows")]
                    if let Ok(hwnd) = ov.hwnd() {
                        present_topmost_overlay(hwnd.0 as isize, None);
                    }
                    let _ = ov.set_focus();
                }
                return;
            }

            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                if !is_toolwindow {
                    let _ = w.center();
                }
                #[cfg(target_os = "windows")]
                if let Ok(hwnd) = w.hwnd() {
                    force_foreground_window(hwnd.0 as isize);
                }
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .on_window_event(|window, event| match event {
            WindowEvent::Destroyed if window.label() == "overlay" => {
                cleanup_and_emit_dismissed(window.app_handle(), None);
            }
            WindowEvent::CloseRequested { .. } if window.label() == "main" => {
                if let Some(ov) = window.app_handle().get_webview_window("overlay") {
                    let _ = ov.destroy();
                }
                window.app_handle().exit(0);
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            show_routine_overlay,
            overlay_ready,
            overlay_presented,
            hide_routine_overlay,
            set_widget_toolwindow,
            get_autostart_enabled,
            set_autostart_enabled
        ])
        .run(tauri::generate_context!())
        .expect("Error al ejecutar Apex Desktop");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overlay_state_defaults_match_startup_config() {
        let state = OverlayState::default();
        assert_eq!(state.generation_id, 0);
        assert!(!state.overlay_visible);
        assert!(state.main_is_toolwindow);
        assert!(state.pending_payload.is_none());
        assert!(state.pending_monitor.is_none());
        assert!(state.prev_fg_hwnd.is_none());
    }

    #[test]
    fn routine_trigger_event_serializes_flattened_camel_case() {
        let evt = RoutineTriggerEvent {
            generation_id: 7,
            payload: RoutineOverlayPayload {
                id: "r-1".to_string(),
                title: "Dibujo técnico".to_string(),
                note: "Lámina 4".to_string(),
                scheduled_time: "13:00".to_string(),
                fired_at: "2026-11-29T13:00:00-03:00".to_string(),
                sound_enabled: true,
                volume: 0.7,
                is_preview: false,
            },
        };
        let json = serde_json::to_value(&evt).expect("serialize trigger event");
        assert_eq!(json["generationId"], 7);
        assert_eq!(json["scheduledTime"], "13:00");
        assert_eq!(json["soundEnabled"], true);
        assert_eq!(json["isPreview"], false);
        assert_eq!(json["title"], "Dibujo técnico");
    }

    #[test]
    fn routine_dismissed_event_serializes_camel_case() {
        let evt = RoutineDismissedEvent { generation_id: 12 };
        let json = serde_json::to_value(&evt).expect("serialize dismissed event");
        assert_eq!(json["generationId"], 12);
    }
}
