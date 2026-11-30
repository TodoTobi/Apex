# Apex Desktop

> Espacio de trabajo minimalista para notas, pensamiento crítico y gestión de prioridades, diseñado para integrarse de forma fluida en Windows como widget de escritorio o expandirse como estudio completo.

---

## 🌟 Modos de Operación

Apex opera en dos estados diseñados según la intención de uso:

### 1. Modo Widget Flotante (390 × 470)
- **Propósito:** Registro rápido y seguimiento de prioridades sin salir del flujo de trabajo.
- **Comportamiento:**
  - Desacoplado de la barra de tareas (`skipTaskbar: true`).
  - Sin márgenes ni bordes fantasma (`padding: 0`).
  - Transparencia nativa y esquinas redondeadas tipo cápsula (`border-radius: 28px`).
  - Vista compacta de tareas y progreso en tiempo real (`widgetChecklistView`).

### 2. Modo Estudio Completo (1180 × 780)
- **Propósito:** Escritura profunda, redacción de documentos y organización de proyectos.
- **Comportamiento:**
  - Animación fluida de **Zoom Radial** centrada en las coordenadas actuales (`transform-origin: center center`).
  - Reintegración instantánea a la barra de tareas de Windows.
  - Barra lateral retráctil, dock contextual, barra de anotaciones y personalización (fondo blanco opcional, escala tipográfica y modo Always on Top).

---

## 📐 Arquitectura del Sistema (4 Capas)

Apex sigue una separación estricta de responsabilidades:

```
┌────────────────────────────────────────────────────────┐
│  1. Capa de Presentación / UI                          │
│     - src/index.html (Tailwind CSS, Inter font)        │
│     - Cápsulas flotantes, animaciones y transiciones   │
├────────────────────────────────────────────────────────┤
│  2. Capa de Aplicación / Estado                        │
│     - Gestión reactiva del objeto `state`              │
│     - Transiciones de vista (applyWidgetModeUI)        │
│     - Manejo de documentos, proyectos y selección     │
├────────────────────────────────────────────────────────┤
│  3. Capa de Dominio / Lógica                           │
│     - Formateo de fechas y conteo de tareas completas │
│     - Sanitización de HTML y renderizado de checklist  │
├────────────────────────────────────────────────────────┤
│  4. Capa de Infraestructura / Persistencia             │
│     - Tauri v2 IPC (Ventanas, Centrado, SkipTaskbar)   │
│     - LocalStorage (`apex_workspace_v4`)               │
│     - Plugin de Autostart nativo del sistema operativo │
└────────────────────────────────────────────────────────┘
```

---

## 🤖 Sistema Operativo AI-First (`.agents/`)

Apex implementa una disciplina de desarrollo asistido por agentes con compuertas de seguridad (Hard Gates) y contratos estrictos:

- **Contrato Operativo Maestro (`.agents/agents.md`):** Regla de oro ("La IA propone, el humano decide"), prohibición de código prematuro (Gate 1) y bucle operativo `ANALIZAR -> PLANIFICAR -> ESPERAR -> EJECUTAR -> VERIFICAR`.
- **Fuente de Verdad (`.agents/specs.md`):** Especificación funcional de la iteración actual en formato BDD/Gherkin y matriz de control de calidad.
- **Protocolo de Nuevas Funcionalidades (`.agents/templates/FEATURE_TEMPLATE.md`):** Metodología de 5 fases (Especificación y capas, Cerco de seguridad con Plan Mode, Blindaje anti-regresiones, Quirófano en rama aislada y Bucle de validación triple).
- **Subagentes Especializados (`.agents/agents/`):**
  - `documentador`: Sincronización quirúrgica de especificaciones y contratos sin alterar código fuente.
  - `code-reviewer`: Auditor senior de arquitectura, límites de capas, seguridad y regresiones.

---

## 🚀 Atajos de Teclado y Control

| Atajo / Acción | Función |
|---|---|
| Botón Cápsula Superior / Icono Alternar | Conmutar entre Modo Widget y Modo Estudio |
| `Ctrl + B` | Ocultar / Mostrar barra lateral izquierda |
| Arrastre en cabecera | Mover la ventana por el escritorio (`data-tauri-drag-region`) |
| Icono de Engranaje | Abrir panel flotante de Ajustes y Apariencia |

---

## 🛠️ Tecnologías y Dependencias

- **Framework Nativo:** [Tauri v2](https://tauri.app/) (Rust 1.99+ / Wry / Tao)
- **Frontend:** Vanilla HTML5, CSS3 moderno con variables, JavaScript ES2022
- **Estilos:** Tailwind CSS CDN + diseño propio de cápsulas
- **Iconografía:** Lucide Icons vectoriales con branding oficial Apex

---

## System Overview
Apex Desktop (`apex-desktop`) is a Tauri v2 desktop application combining a transparent frameless Rust/Win32 host (`src-tauri`) with an unbundled 4-layer ES Module HTML5/CSS/ES2022 workspace and routine-overlay frontend (`src`). The application runs as a single-instance desktop process across three main window modes (`mini` `390x470`, `studio` `1180x780`, and `island` `210x80`) plus an on-demand fullscreen routine reminder window (`overlay`), backed by browser `localStorage` (`apex_workspace_v4`).

## Subdirectories & System Boundaries
- `src`: [./src/README.md](./src/README.md) - Modular 4-layer ES2022 frontend (`index.html`, `styles/apex.css`, `js/infra-*`, `js/domain-*`, `js/app-controller.js`, `js/ui-*`) plus the fullscreen routine overlay (`overlay.html`, `styles/overlay.css`, `js/overlay.js`, `js/overlay-audio.js`).
- `src-tauri`: [./src-tauri/README.md](./src-tauri/README.md) - Tauri v2 native host crate (`apex-desktop` / `apex_desktop_lib`), build script (`build.rs`), window capabilities (`capabilities/default.json`, `capabilities/overlay.json`), and packaging manifest (`tauri.conf.json`).
- `src-tauri/src`: [./src-tauri/src/README.md](./src-tauri/src/README.md) - Native Rust entry point (`main.rs`), single-instance/autostart/overlay IPC orchestration (`lib.rs`), and Win32/DWM FFI helpers for taskbar hiding, glass backdrop, and foreground restoration.
- `tests`: Pure Node unit tests (`tests/domain.test.mjs`) covering `domain-workspace.js` and `domain-routines.js`.

## Global Invariants
- `src-tauri/src/main.rs` sets `#![windows_subsystem = "windows"]` so no console window attaches.
- `src-tauri/tauri.conf.json` sets `frontendDist: "../src"`, `withGlobalTauri: true`, strict CSP (`script-src 'self'`), and shares `"main"` WebView2 `additionalBrowserArgs` with on-demand `"overlay"` windows via `OverlayState::main_browser_args` in `src-tauri/src/lib.rs`.
- Window sizing, multi-monitor bounds clamping, taskbar visibility (`set_widget_toolwindow`), and Z-order transitions in `src/js/app-controller.js:transitionWindowMode` rely on matching permissions in `src-tauri/capabilities/default.json` (including `core:window:allow-available-monitors`), while `"overlay"` IPC events (`routine:trigger`, `routine:dismissed`) are scoped via `src-tauri/capabilities/overlay.json`.
- `src/js/domain-workspace.js` guarantees at least one document remains in `state.documents`, sanitizes HTML on load/paste via a pure-JS allowlist, and deduplicates document titles via `getUniqueDocumentTitle()`.
- `src/js/domain-routines.js` enforces weekly weekday bounds (`0..6`), sleep-skip (`>120_000 ms`), startup-minute clamping, and the `400 ms` arming / `600 ms` hold-to-dismiss state machine.

## Global Side Effects
- Registers OS autostart on every launch via `tauri_plugin_autostart` (`app.autolaunch().enable()` in `src-tauri/src/lib.rs:run()`).
- Enforces an OS single-instance lock via `tauri_plugin_single_instance`, manipulates Win32/DWM window styles and foreground handles via `user32`/`kernel32`/`dwmapi` FFI, and spawns/destroys `"overlay"` `WebviewWindow` instances on demand.
- Persists workspace and routine state to `localStorage` (`apex_workspace_v4`), synthesizes multi-layer chime audio via Web Audio API (`overlay-audio.js`), downloads `.md` exports via `Blob`, and loads `Inter` fonts from `https://fonts.googleapis.com`.

## System Verification
- Run JS syntax check: `Get-ChildItem src/js/*.js | ForEach-Object { node --check $_.FullName }`
- Run domain unit tests: `node --test tests/domain.test.mjs`
- Run Rust unit tests: `cargo test --manifest-path src-tauri/Cargo.toml`
