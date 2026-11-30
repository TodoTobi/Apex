# src-tauri

## Overview
Tauri v2 native host crate (`apex-desktop` / `apex_desktop_lib`) packaging frontend assets from `../src`, enforcing strict `script-src 'self'` CSP on `"main"`, managing on-demand creation/destruction of the fullscreen `"overlay"` WebView2 window, and exposing Win32 desktop integration.

## Interface
- `src-tauri/build.rs:main()` — Invokes `tauri_build::build()` at compile time.
- `src-tauri/Cargo.toml` — Declares package `apex-desktop` (`0.1.0`, Rust edition `2024`), library target `apex_desktop_lib`, and dependencies (`tauri` v2, `tauri-plugin-opener`, `tauri-plugin-single-instance`, `tauri-plugin-autostart`, `serde`, `serde_json`).
- `src-tauri/tauri.conf.json` — Defines `"main"` window (`390x470`, `decorations: false`, `transparent: true`, `skipTaskbar: true`, `additionalBrowserArgs` for background timers & Web Audio autoplay) and non-null `csp` (`script-src 'self'`, `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`).
- `src-tauri/capabilities/default.json` — `"main"` window permissions including `core:window:allow-available-monitors`.
- `src-tauri/capabilities/desktop.json` — `"main"` autostart permissions (`autostart:default`).
- `src-tauri/capabilities/overlay.json` — Minimum-privilege `"overlay"` capability (`"identifier": "overlay"`, `core:event:allow-listen`, `core:event:allow-unlisten`).
- `./src/README.md` — Native Rust runtime, IPC commands, and Win32/DWM FFI helpers (`main.rs`, `lib.rs`).

## Invariants
- `tauri.conf.json` keeps `app.withGlobalTauri: true` and defines only `"main"` statically; `"overlay"` is constructed on demand by Rust reading `"main"`'s `additionalBrowserArgs` so both windows share identical `CoreWebView2Environment` flags.
- `"overlay"` capability grants only event listen/unlisten; window presentation/teardown runs via Rust commands gated by `window.label()`.

## Side Effects
- Generates Tauri build artifacts and capability schemas under `gen/schemas`.
- Targets Windows `nsis` installer bundling (`bundle.targets: ["nsis"]`).

## Verification
- Run: `cargo test`
