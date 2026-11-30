# src-tauri/src

## Overview
Native Rust entry point, IPC command handlers, and Windows Win32/DWM integration for Apex Desktop (`apex-desktop`). Manages single-instance coordination, OS autostart, dynamic `WS_EX_TOOLWINDOW` toggling, and on-demand creation/presentation/teardown of the `"overlay"` routine alert window.

## Interface
- `src-tauri/src/main.rs:main()` — Desktop binary entry point (`#![windows_subsystem = "windows"]`), delegating to `apex_desktop_lib::run()`.
- `src-tauri/src/lib.rs:run()` (`pub fn run()`) — Registers `Mutex<OverlayState>`, `tauri_plugin_single_instance`, `tauri_plugin_autostart`, `WindowEvent` handlers (`Destroyed` on `"overlay"`, `CloseRequested` on `"main"`), and IPC command handlers.
- Data types: `RoutineOverlayPayload`, `RoutineTriggerEvent`, `RoutineDismissedEvent`, `MonitorBounds`, `OverlayState`.
- Tauri Commands (caller-label checked):
  - `show_routine_overlay` (from `"main"`) — Captures `prev_fg_hwnd`, resolves active display via `MonitorFromWindow` (for non-preview triggers) or `"main"`'s monitor, constructs hidden `"overlay"` via `WebviewWindowBuilder` inheriting `"main"`'s `additional_browser_args`, and arms a `2000 ms` startup watchdog.
  - `overlay_ready` (from `"overlay"`) — Returns `pending_payload` to initialize animation before presentation.
  - `overlay_presented` (from `"overlay"`) — Applies physical `MonitorBounds`, `apply_dwm_backdrop`, and `present_topmost_overlay` inside first-paint ACK.
  - `hide_routine_overlay` (from `"overlay"`) — Validates `generation_id`, calls `window.destroy()`, restores `prev_fg_hwnd` if `IsWindow != 0`, and emits `routine:dismissed` to `"main"`.
  - `set_widget_toolwindow` (from `"main"`) — Updates `main_is_toolwindow` and toggles `WS_EX_TOOLWINDOW` / `WS_EX_APPWINDOW` (`set_toolwindow_style`).
- Private Win32 helpers (`#[cfg(target_os = "windows")]`): `set_toolwindow_style`, `force_foreground_window`, `current_foreground_hwnd`, `monitor_bounds_from_hwnd`, `apply_dwm_backdrop` (`dwmapi` `DwmSetWindowAttribute` `DWMWA_SYSTEMBACKDROP_TYPE = 38`), `present_topmost_overlay`, `restore_previous_foreground`.

## Invariants
- Every IPC command enforces caller `window.label()` (`"main"` vs `"overlay"`).
- `"overlay"` stays `visible(false)` until `overlay_presented(generation_id)` arrives (or the `2000 ms` watchdog cleans up and emits `routine:dismissed`).
- `tauri_plugin_single_instance` re-presents `"overlay"` without touching `"main"` when `overlay_visible` is `true`, and skips `w.center()` when `main_is_toolwindow` is `true`.
- Closing `"main"` destroys `"overlay"` if present and calls `app.exit(0)`.

## Side Effects
- Enables OS autostart (`app.autolaunch().enable()`) and acquires OS single-instance lock.
- Mutates Win32 extended window styles, DWM system backdrop attributes, topmost Z-order, and foreground focus via `unsafe extern "system"` FFI.

## Verification
- Run: `cargo test` (includes 3 unit tests in `src-tauri/src/lib.rs::tests`).
