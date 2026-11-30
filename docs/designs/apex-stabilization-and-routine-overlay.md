# Estabilización de Apex Desktop, Pestaña Tareas y Overlay Fullscreen de Rutinas

*   **Author:** TodoTobi
*   **Status:** Proposed
*   **Date:** 2026-11-29

--------------------------------------------------------------------------------

## Overview

Este diseño actualiza el borrador previo de esta especificación (a partir de `../../concepts_brief.md`) para ejecutar dos fases consecutivas sobre **Apex Desktop** (aplicación Tauri v2 en Windows):

1.  **Estabilización del workspace actual (Fase 1)**: dividir el monolito `src/index.html` (1.962 líneas) en ES Modules nativos sin bundler organizados en 4 capas con dependencias unidireccionales (`Presentación -> Aplicación -> Dominio -> Infraestructura`, conforme a `.agents/AGENTS.md`), habilitar CRUD y asignación real en la pestaña `Proyectos`, restaurar barras de scroll visibles (`.apex-scrollbar`), corregir los defectos verificados de edición, modo Mini, modo Isla, atajos de teclado, Rust/Win32 e IDs duplicados, y aplicar sanitización HTML por lista blanca junto con una CSP `script-src 'self'`.
2.  **Pestaña `Tareas` y overlay fullscreen de rutinas (Fase 2)**: incorporar una pestaña `Tareas` en la barra lateral para programar avisos recurrentes o únicos (por ejemplo, desactivar `12:00 — Practicar guitarra` y activar `13:00 — Dibujo técnico`). Al cumplirse el horario mientras Apex esté abierto (Estudio, Mini o Isla), Rust instancia bajo demanda una ventana secundaria translúcida monocroma en pantalla completa (`overlay`, `rgba(255, 255, 255, 0.80)` más blur DWM en Windows 11 22621+, tinta `#0A0A0A`, fuente `Inter`) siguiendo el diseño aprobado en `Apex-Carga.jpg` (emblema Apex animado por trazos con ondas concéntricas, hora protagonista, título/nota de rutina, cápsula líquida de progreso `Hold-to-Dismiss` de `600 ms` y botones `Silenciar` / `Cerrar aviso`), junto con audio multicapa sintetizado con Web Audio API (y control de volumen en Ajustes).

--------------------------------------------------------------------------------

## The Problem

Apex Desktop opera hoy como una aplicación local de notas y checklists en tres modos de ventana (**Estudio** `1180×780`, **Mini** `390×470` y **Isla** `145×38` dentro de un lienzo transparente `210×80` para alojar sombras sin recorte), pero acumula fallos estructurales en el workspace actual y carece de recordatorios activos en pantalla:

1.  **Defectos base del workspace (`src/index.html` y `src-tauri/`)**:
    *   **Pestaña `Proyectos` estática (sin CRUD ni asignación)**: solo muestra dos grupos fijos (`Objetivos Clave`, `Arquitectura`). No existe interfaz ni lógica para crear, renombrar o eliminar proyectos ni para mover documentos (`createNewDocument()` asigna `proj-1` fijo).
    *   **Barras de scroll ocultas**: `.no-scrollbar` fija `width: 0px` en los cuatro contenedores desplazables (`#fullDocumentView`, `#sidebarList`, `#widgetChecklistView`, `#widgetTasksContainer`), obligando a depender de la rueda del mouse en textos o listas largas.
    *   **Errores de edición, ventana, Rust y seguridad**:
        *   `insertChecklistItem`, `addTaskFromWidget` y `createNewDocument` ejecutan `document.execCommand('selectAll')`, seleccionando todo el editor al insertar filas.
        *   `.comment-highlight` pierde su manejador de clic al recargar HTML desde `localStorage` (`apex_workspace_v4`).
        *   En modo Mini se ignoran `alwaysOnTop` y `widgetPosition` (`DOMContentLoaded` fuerza `isWidgetMode = true`, puede registrar dos veces `onMoved`, y `transitionWindowMode('mini')` siempre centra la ventana); además, `isValidWidgetPos` rechaza coordenadas `< -100` rompiendo monitores secundarios a la izquierda o arriba, y el modo Isla no suma el origen del monitor.
        *   En Rust (`src-tauri/src/lib.rs`), `configure_widget_window` aplica `WS_EX_TOOLWINDOW` al arrancar incluso si inicia en Estudio (ocultando Estudio de `Alt+Tab`), y `tauri_plugin_single_instance` recentra o roba foco sin distinguir modos ni una ventana `overlay` activa.
        *   `Ctrl+B` y `Ctrl+N` figuran en tooltips sin listeners activos; `#winBtnMinimize` y `#winBtnMaximize` están duplicados en el DOM; `doc.content` y textos de usuario se inyectan con `innerHTML` sin sanitizar bajo `csp: null` (incluyendo atributos `onclick="toggleCheck(this)"` heredados en documentos y templates JS).
2.  **Falta de interrupciones activas para rutinas por horario**:
    *   Las listas dentro de un documento requieren que el usuario mire Apex activamente; cuando trabaja en otra aplicación, un cambio de bloque horario (como empezar *Dibujo técnico* a las `13:00`) pasa inadvertido.
    *   Un aviso fullscreen sin protección se cierra por accidente con una sola pulsación si el usuario estaba escribiendo en otra aplicación; por otro lado, mantener una segunda ventana WebView2 residente consume ~35–60 MB adicionales de memoria (rango estimado de proceso WebView2 secundario) incluso cuando no hay avisos próximos.

--------------------------------------------------------------------------------

## Goals

*   **Estabilización de Apex (Fase 1)**:
    *   Dividir `src/index.html` en ES Modules nativos consolidados por capa (`Presentación -> Aplicación -> Dominio -> Infraestructura`), manteniendo los módulos de Dominio puros y testeables en Node.js sin dependencias externas.
    *   Implementar CRUD de `Proyectos` (crear, renombrar, eliminar moviendo documentos huérfanos a `Sin proyecto`) y reasignación desde el menú contextual del documento.
    *   Reemplazar `.no-scrollbar` por barras de desplazamiento visibles y arrastrables (`.apex-scrollbar`) en los cuatro contenedores desplazables.
    *   Corregir selección `selectNodeContents` (en reemplazo de `selectAll`), delegación de clics en `.comment-highlight` y `.checklist-row`, `alwaysOnTop` y `widgetPosition` multi-monitor en Mini, offset escalado de monitor en Isla, `WS_EX_TOOLWINDOW` y `single_instance` en Rust, atajos `Ctrl+B` (alternar barra lateral en Estudio) y `Ctrl+N` (nuevo documento), eliminación de todos los atributos inline `on*`, IDs únicos, sanitización HTML con allowlist de clases y CSP `script-src 'self'`.
*   **Sección `Tareas` programables (Fase 2)**:
    *   Agregar una pestaña `Tareas` en `#leftSidebar` (independiente de las checklists dentro de documentos) para crear, editar, activar/desactivar, eliminar y probar rutinas con horario `HH:MM`, título, nota opcional y repetición (`weekly` días `0..6` o `once` fecha única).
    *   Persistir rutinas y configuración de audio en `apex_workspace_v4` con migración aditiva y retrocompatible, alertando al usuario ante `QuotaExceededError`.
*   **Overlay fullscreen translúcido bajo demanda con audio multicapa y cierre sostenido (Fase 2)**:
    *   Instanciar `"overlay"` bajo demanda al disparar una rutina o al pulsar `Probar` (reutilizando el `CoreWebView2Environment` vivo de `"main"` y destruyéndola al cerrar para mantener `0 MB` adicionales de segundo proceso WebView2 en reposo), mostrando la ventana recién tras confirmar `overlay_ready` y el primer pintado `rAF`.
    *   Presentar la ventana sobre el monitor activo del usuario (`MonitorFromWindow(prev_fg_hwnd)` en disparos reales) con fondo translúcido claro (`rgba(255, 255, 255, 0.88)` más blur DWM en Windows 11 22621+, con degradación legible sin blur en Windows 10), tinta `#0A0A0A`, animación monocroma autocontenida y audio multicapa sintetizado con Web Audio API + control de volumen en Ajustes.
    *   Exigir pulsación sostenida de `Space` o `Enter` durante `600 ms` tras `400 ms` de guardia inicial para cerrar el aviso, con detección de ausencia de foco por UIPI (*User Interface Privilege Isolation*) y botones clickables de un solo toque `Silenciar` y `Cerrar aviso`.

--------------------------------------------------------------------------------

## Non-Goals

*   **Residencia en bandeja del sistema (system tray)**: el botón `×` cierra todo el proceso de Apex; las rutinas solo disparan mientras Apex esté ejecutándose en Estudio, Mini o Isla.
*   **Posponer (`Snooze` `+5/+10 min`)**: fuera de alcance para v1.
*   **Carga de archivos de audio externos (`.mp3`/`.wav`)**: el sonido del overlay se sintetiza localmente con Web Audio API.
*   **Eliminación de `'unsafe-inline'` en `style-src` mediante extracción total de Tailwind**: en Fase 1 se mantiene `src/tailwind.js` bajo `script-src 'self'` y `style-src 'self' 'unsafe-inline'` junto con allowlist estricto de clases en el sanitizador.
*   **Soporte multi-monitor simultáneo (una ventana por monitor) o empaquetado NSIS**: fuera de alcance de esta iteración.

--------------------------------------------------------------------------------

## Open Questions

None.

--------------------------------------------------------------------------------

## Critical User Journeys (CUJs)

### CUJ 1: Gestionar proyectos y desplazarse por un documento largo

*   **Given**: Apex está en modo Estudio con un documento de más de 100 líneas y proyectos iniciales cargados en `apex_workspace_v4`.
*   **When**: El usuario abre la pestaña `Proyectos`, crea el proyecto `Facultad`, mueve un documento existente a `Facultad` desde el menú contextual, elimina un proyecto previo y arrastra la barra vertical de scroll del editor hasta el final del texto.
*   **Then**: `Facultad` y la asignación persisten tras reiniciar Apex; los documentos del proyecto eliminado pasan al grupo `Sin proyecto` sin pérdida de contenido; la barra `.apex-scrollbar` es visible y operable por arrastre en el editor, la barra lateral y la vista Mini.

### CUJ 2: Reemplazar una rutina previa y probar el aviso desde `Tareas`

*   **Given**: El usuario abre la pestaña `Tareas` en la barra lateral, donde existe la rutina `12:00 — Practicar guitarra`.
*   **When**: Desactiva `Practicar guitarra`, crea `13:00 — Dibujo técnico` (lunes a viernes) y pulsa `Probar`.
*   **Then**: `Practicar guitarra` queda inactiva; `Dibujo técnico` se guarda en `apex_workspace_v4`; `Probar` crea la ventana `overlay` bajo demanda en pantalla completa en modo vista previa (sin marcar `lastTriggeredKey`), ejecuta la animación monocroma de Apex y el audio multicapa Web Audio API, y al cerrarse destruye `"overlay"` liberando el segundo proceso WebView2.

### CUJ 3: Disparo a las 13:00 y cierre protegido por pulsación sostenida (incluyendo caso UIPI)

*   **Given**: Apex está abierto en modo Isla y el usuario escribe en otro programa (en el monitor A o B) cuando el reloj llega a `13:00:00`.
*   **When**: El overlay se crea, completa `overlay_ready` + primer `rAF` y aparece en primer plano sobre el monitor activo del usuario. El usuario pulsa o mantiene `Space` durante la guardia inicial (`400 ms`), luego mantiene presionado `Space` durante `600 ms` continuos (o si una ventana elevada bloqueó el foco por UIPI, lee el aviso de pie y hace clic en el overlay o en `Cerrar aviso`).
*   **Then**: Las teclas durante los primeros `400 ms` o un `repeat: true` previo no inician el cierre; al mantener `Space` con foco activo, la barra de progreso avanza de forma continua vía `rAF` de `0%` a `100%` en `600 ms` (reiniciándose si suelta antes o cambia de ventana); al completarse, `overlay` se oculta y destruye, el audio ejecuta el fade-out asíncrono y el foco regresa a la ventana previa sin alterar el modo Isla.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

La solución parte de tres decisiones estructurales: (1) modularizar `src/index.html` en ES Modules nativos sin bundler consolidados en ~8 archivos para `main` + 2 para `overlay` respetando las 4 capas de `.agents/AGENTS.md`, (2) mantener `src/tailwind.js` en Fase 1 bajo CSP `script-src 'self'` con sanitizador puro en JS y allowlist de clases, y (3) crear `"overlay"` bajo demanda mediante `WebviewWindowBuilder` y destruirlo al cerrar (`0 MB` extra en reposo, sin estado distribuido de pre-calentado).

### 1. Diagrama de Componentes y Flujo de Datos

```text
+----------------------------------------------------------------------------------------+
|                               Apex Desktop (Tauri v2)                                  |
|                                                                                        |
|  +------------------------------------------------+   IPC (invoke)   +---------------+ |
|  | WebView "main" (src/index.html +               | ---------------> | Rust Core     | |
|  | src/styles/apex.css + src/js/ui-main.js)       |                  | src-tauri/src | |
|  |                                                |                  | /lib.rs       | |
|  | [1. Presentación / UI]                         |                  |               | |
|  |  - ui-sidebar-modals.js (escapeHtml, 4 tabs,   |                  | Commands:     | |
|  |    CRUD Proy./Tareas, modales, alerta cuota)   |                  | - show_routi. | |
|  |  - ui-editor.js (editor, paste, comments, mini)|                  |   _overlay    | |
|  |  - ui-main.js (data-*, Ctrl+B/N, bootstrap)    |                  | - overlay_    | |
|  |       |                                        |                  |   ready       | |
|  |       v                                        |                  | - overlay_    | |
|  | [2. Aplicación / Estado]                       |                  |   presented   | |
|  |  - app-controller.js (store pub/sub, modes,    |                  | - hide_routi. | |
|  |    DPI/monitor pos, timer 1s + FIFO queue)     |                  |   _overlay    | |
|  |       |                                        |                  | - set_widget_ | |
|  |       v                                        |                  |   toolwindow  | |
|  | [3. Dominio (puro, sin DOM/storage/tauri)]     |                  |               | |
|  |  - domain-workspace.js (projects, fechas,      |                  | Win32 FFI:    | |
|  |    títulos únicos, sanitizer pure-JS allowlist)|                  | - set_toolwin | |
|  |  - domain-routines.js (rutinas, eval tick/DST, |                  | - MonitorFrom.| |
|  |    dismiss-fsm 400ms/600ms)                    |                  | - DwmSetW.A.  | |
|  |       |                                        |                  | - present_top.| |
|  |       v                                        |                  | - restore_fg  | |
|  | [4. Infraestructura / Persistencia]            |                  +-------+-------+ |
|  |  - infra-storage.js (localStorage + adapter)   |                          |         |
|  |  - infra-tauri.js (Window/Monitors/Overlay IPC)|                          | create  |
|  +------------------------------------------------+                          | on-dem. |
|                                                                              v         |
|                                                +-------------------------------------+ |
|                                                | WebView "overlay" (bajo demanda)    | |
|                                                | (src/overlay.html + overlay.css)    | |
|                                                |  - domain-routines.js (dismiss-fsm) | |
|                                                |  - overlay-audio.js (Web Audio 4-L) | |
|                                                |  - overlay.js (SVG + ECG + UIPI)    | |
|                                                +-------------------------------------+ |
+----------------------------------------------------------------------------------------+
```

### 2. Arquitectura Nativa Tauri v2 (`src-tauri/`)

*   **Configuración y CSP (`src-tauri/tauri.conf.json`)**:
    *   Mantiene únicamente la ventana `"main"` en `app.windows`, agregando `"additionalBrowserArgs": "--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding"`.
    *   Reemplaza `"csp": null` por `"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'self'"`.
*   **Creación bajo demanda y fuente única de Browser Args (`src-tauri/src/lib.rs`)**:
    *   Para evitar duplicación manual y el error `HRESULT 0x8007139F` en `CoreWebView2Environment`, `lib.rs` lee `additional_browser_args` de `"main"` directamente desde `app.config().app.windows` al construir `"overlay"` con `WebviewWindowBuilder::new(app, "overlay", WebviewUrl::App("overlay.html".into()))` (`visible(false)`, `transparent(true)`, `decorations(false)`, `shadow(false)`, `always_on_top(true)`, `skip_taskbar(true)`, `resizable(false)`).
    *   `OverlayState` (registrado con `.manage(Mutex::new(OverlayState::default()))`) contiene: `pending_payload: Option<RoutineTriggerEvent>`, `pending_monitor: Option<MonitorBounds>`, `generation_id: u64`, `overlay_visible: bool`, `main_is_toolwindow: bool` (inicia `true` coincidiendo con `tauri.conf.json`), y `prev_fg_hwnd: Option<isize>`.
*   **Handshake de presentación, Win32 FFI y ciclo de vida (`src-tauri/src/lib.rs`)**:
    *   **Aislamiento por ventana**: todo comando valida `window.label()` (`show_routine_overlay` y `set_widget_toolwindow` solo desde `"main"`; `overlay_ready`, `overlay_presented` y `hide_routine_overlay` solo desde `"overlay"`).
    *   `show_routine_overlay(app, window, payload, state)` -> `Result<u64, String>`:
        1.  Rechaza si `overlay_visible` o ya existe `"overlay"` activa. Captura `fg = GetForegroundWindow()`; guarda `prev_fg_hwnd` solo si `fg != 0` y no pertenece a `"overlay"`.
        2.  Resuelve monitor destino: si `payload.is_preview` es `false` y `prev_fg_hwnd` es válido, usa Win32 `MonitorFromWindow(prev_fg_hwnd, MONITOR_DEFAULTTONEAREST)` + `GetMonitorInfoW`; en vista previa o fallback usa el monitor actual de `"main"` o el primario.
        3.  Incrementa `generation_id`, guarda `pending_payload` + `pending_monitor`, y construye `"overlay"` con `visible(false)`. Inicia un watchdog en Rust (`2000 ms` en hilo/async spawn): si `overlay_presented` no llega para ese `generation_id`, destruye `"overlay"`, limpia `overlay_visible = false`, restaura `prev_fg_hwnd` y emite `routine:dismissed` hacia `"main"`.
    *   `overlay_ready(window, state)` -> `Option<RoutineTriggerEvent>`: llamado por `overlay.js` tras registrar listeners; devuelve `pending_payload` directamente (o vía evento) para iniciar el primer frame en `opacity: 0`.
    *   `overlay_presented(app, window, generation_id, state)`: llamado por `overlay.js` dentro de `requestAnimationFrame` tras pintar `body.overlay-active`. Posiciona/redimensiona `"overlay"` con las coordenadas físicas de `pending_monitor` (`WM_DPICHANGED`-safe), aplica `apply_dwm_backdrop(hwnd)` (`#[link(name = "dwmapi")] DwmSetWindowAttribute` con `DWMWA_SYSTEMBACKDROP_TYPE = 38` y `DWMSBT_TRANSIENTWINDOW = 3`, ignorando error en Windows 10), marca `overlay_visible = true` y llama a `present_topmost_overlay(hwnd)` (`SetWindowPos` con `HWND_TOPMOST` + `ShowWindow(SW_SHOW)` + `SetForegroundWindow`/`AttachThreadInput`, sin `SW_RESTORE` ni `HWND_NOTOPMOST`).
    *   `hide_routine_overlay(app, window, generation_id, state)`: valida `generation_id`, oculta y destruye `"overlay"` (`w.destroy()`, liberando el proceso WebView2), restaura foco a `prev_fg_hwnd` solo si `IsWindow(hwnd) != 0` mediante `SetForegroundWindow` (sin `SW_RESTORE` ni `HWND_NOTOPMOST`), marca `overlay_visible = false` y emite `routine:dismissed` `{ generationId }` hacia `"main"`.
    *   `set_widget_toolwindow(window, is_toolwindow, state)`: actualiza `state.main_is_toolwindow = is_toolwindow`; aplica `(ex_style | WS_EX_TOOLWINDOW) & !WS_EX_APPWINDOW` cuando `is_toolwindow == true`, y la máscara inversa `(ex_style & !WS_EX_TOOLWINDOW) | WS_EX_APPWINDOW` cuando es `false` (Estudio visible en `Alt+Tab`).
    *   **`.setup()`, eventos de ventana e instancia única**:
        *   En `.setup()`: se elimina la llamada incondicional a `w.center()`, `w.set_skip_taskbar(true)`, `w.show()` y `configure_widget_window` rígido; se registra `.invoke_handler(tauri::generate_handler![...])` y `.on_window_event(...)`.
        *   Ante `WindowEvent::Destroyed` en `"overlay"`: si `overlay_visible` seguía `true` o había `generation_id` activo, resetea `overlay_visible = false` y emite `routine:dismissed` hacia `"main"` para no trabar la cola FIFO.
        *   Ante `WindowEvent::CloseRequested` en `"main"`: si existe `"overlay"`, la destruye (`destroy()`) y ejecuta `app_handle.exit(0)`.
        *   En `tauri_plugin_single_instance`: si `state.overlay_visible` es `true`, omite por completo `unminimize`/`show`/`center`/`set_focus` sobre `"main"` y re-presenta `"overlay"`; si `state.main_is_toolwindow` es `true`, muestra/enfoca `"main"` sin llamar a `w.center()`.
*   **Capabilities (`src-tauri/capabilities/`)**:
    *   `default.json` (`"windows": ["main"]`) agrega `"core:window:allow-available-monitors"`.
    *   `desktop.json` (`"windows": ["main"]`, `"autostart:default"`) se conserva sin cambios para el arranque automático de `"main"`.
    *   `overlay.json` (`"$schema": "../gen/schemas/desktop-schema.json"`, `"identifier": "overlay"`, `"windows": ["overlay"]`) incluye únicamente `"core:event:allow-listen"` y `"core:event:allow-unlisten"`; los comandos propios están protegidos por validación explícita de `window.label()` en Rust.

### 3. Modelo de Datos y Migración Compatible (`src/js/infra-storage.js` + `src/js/app-controller.js`)

Se conserva `apex_workspace_v4` en `localStorage` con migración aditiva e idempotente en `loadState(defaults, storage)`:

*   **Campos nuevos en `state`**: `routines: Routine[]` (`[]`), `activeProjectId: string | null` (`null`), `settings.overlaySoundEnabled: boolean` (`true`), `settings.overlayVolume: number` (`0.7`).
*   **Migración de `windowMode`**: si un payload legado carece de `windowMode`, se calcula `isWidgetMode === false ? 'studio' : 'mini'` antes de descartar el campo redundante `isWidgetMode` (en runtime se deriva con `isMiniMode()`). `activeTab` admite `'docs' | 'projects' | 'tasks' | 'archived'`.
*   **Esquema `Routine`**: `{ id: string, title: string, note: string, time: "HH:MM", schedule: { kind: "weekly", days: number[] } | { kind: "once", date: "YYYY-MM-DD" }, enabled: boolean, lastTriggeredKey: string | null, createdAt: string }`.
*   **Codificación y reglas**:
    *   `weekly.days` usa `0..6` coincidente con `Date.prototype.getDay()` (`0 = Dom .. 6 = Sáb`); los botones `L M X J V S D` mapean a `[1, 2, 3, 4, 5, 6, 0]`.
    *   `title.trim().length > 0`, `HH:MM` válido (`00:00–23:59`), `days.length >= 1` en `weekly`; para `once`, fecha/hora combinada no puede ser anterior al minuto actual al crear/editar.
    *   `lastTriggeredKey = "YYYY-MM-DDTHH:MM±HH:MM"` incluye offset UTC local para cambios DST; se reinicia a `null` si cambia `time` o `schedule`.

### 4. Estabilización de Fase 1 (4 Capas en ~8 ES Modules para `main`)

*   **Infraestructura (`infra-storage.js`, `infra-tauri.js`)**:
    *   `infra-storage.js` acepta `storage = globalThis.localStorage` para pruebas en Node y devuelve `{ ok: false, error }` ante `QuotaExceededError` (sin pérdida silenciosa).
    *   `infra-tauri.js` encapsula `window.__TAURI__`: `isTauriEnv`, `windowControl`, `getAvailableMonitors`, `getCurrentMonitor`, `getOuterPosition`, `applyWindowGeometry`, `setAlwaysOnTop`, `setSkipTaskbar`, `setWidgetToolwindow`, `bindWindowMoved`, `invokeShowOverlay`, `invokeHideOverlay`, `invokeOverlayReady`, `invokeOverlayPresented`, `listenRoutineTrigger`, `listenRoutineDismissed`, y un fallback en navegador HTTP que monta `<iframe src="overlay.html">` en pantalla completa comunicándose vía `window.postMessage`.
*   **Dominio puro (`domain-workspace.js`, `domain-routines.js`)**: sin imports de DOM, `localStorage` ni Tauri.
    *   `domain-workspace.js`: `createProject`, `renameProject`, `deleteProject` (reasigna docs a `projectId: null` -> `Sin proyecto`, resetea `activeProjectId` si coincide), `moveDocumentToProject`, `toggleProjectOpen`, `formatCreationDate`, `getUniqueDocumentTitle`, y `sanitizeDocumentHtml(html)` implementado con un tokenizador/filtro HTML puro en JS (sin requerir `DOMParser` en Node). Conserva únicamente etiquetas permitidas (`h1–h3, p, div, span, button, b, strong, i, em, u, ul, ol, li, blockquote, hr, br, svg, polyline`), compara atributos en minúsculas (`viewbox` normalizado a `viewBox` al reconstruir SVG con `createElementNS('http://www.w3.org/2000/svg', ...)`), elimina todo `on*`, `<script>`, `<style>`, `<iframe>` y URLs no permitidas, y restringe el atributo `class` a una lista blanca exacta de clases de editor/checklist/comentario (`checklist-row`, `flex`, `items-center`, `gap-3`, `my-2`, `my-5`, `w-4`, `h-4`, `w-2.5`, `h-2.5`, `rounded-full`, `border`, `border-neutral-200`, `border-neutral-400`, `border-neutral-950`, `bg-neutral-950`, `justify-center`, `transition-all`, `select-none`, `flex-shrink-0`, `text-white`, `flex-1`, `text-[15px]`, `text-neutral-800`, `text-neutral-400`, `line-through`, `outline-none`, `comment-highlight`, `active-pulse`).
    *   `domain-routines.js`: CRUD y validación de rutinas, `disableExpiredOnceRoutines(routines, nowWall)`, `evaluateRoutinesTick({ routines, nowWall, lastTickWall, appStartedAtMinute })` (retorna `{ dueRoutines, updatedRoutines }`), `premarkRoutineIfCurrentMinute`, y `createDismissFsm({ armingMs: 400, holdMs: 600 })`.
*   **Aplicación (`app-controller.js`)**:
    *   Store central (`subscribe`, `notify`, `persist` mostrando alerta visual/exportación ante `QuotaExceededError`). Al iniciar limpia rutinas `once` ya vencidas mientras Apex estuvo cerrado.
    *   Controlador de modos: registra `onMoved` una sola vez (ignorado durante transiciones y fuera de `'mini'`), valida `widgetPosition` contra rectángulos físicos de `availableMonitors()` exigiendo solapamiento mínimo `>= 80×40` px físicos (soporta coordenadas negativas), aplica `state.settings.alwaysOnTop` en Estudio y Mini (y fuerza `true` en Isla), divide `monitor.position` por `monitor.scaleFactor` al posicionar Isla en `LogicalPosition`, sincroniza `set_widget_toolwindow`, y elimina `_legacyApplyWidgetModeUI`.
    *   Coordinador de scheduler: ejecuta tick de `1000 ms` + `visibilitychange`, administra `pendingOverlayQueue` FIFO (purgando entradas deshabilitadas/borradas en espera) y aplica watchdog de `2000 ms` exclusivamente al rechazo/cuelgue de la invocación `invokeShowOverlay()` (no al tiempo que el aviso permanece abierto).
*   **Presentación (`ui-sidebar-modals.js`, `ui-editor.js`, `ui-main.js`, `styles/apex.css`)**:
    *   `escapeHtml` vive en la capa de Presentación (`ui-sidebar-modals.js`) y escapa títulos, nombres de proyectos, notas de comentarios (`renderCommentsUI`), ítems de widget (`renderWidgetChecklist`) y rutinas.
    *   Retira **todos** los manejadores inline (`onclick`, `onscroll`, `oninput`, `onblur`, `onkeydown`) tanto del HTML estático (`src/index.html:694, 698, 700, 800, 826`) como de los templates dinámicos JS (`renderWidgetChecklist`, `renderSidebar`, `createNewDocument`, `insertChecklistItem`, `handleEditorKeydown`, `renderCommentsUI`), reemplazándolos por `data-*` y delegación `addEventListener` en `#sidebarList`, `#widgetTasksContainer`, `#commentChipsBar`, `#docEditorBody`, `#docTitle`, `#fullDocumentView` y backdrops modales; elimina IDs duplicados (`#winBtnMinimize`, `#winBtnMaximize`).
    *   `activeProjectId`: al seleccionar/crear un proyecto en `Proyectos` actualiza `activeProjectId`; `createNewDocument()` asigna `activeProjectId` si está en la pestaña `Proyectos`, o `null` (`Sin proyecto`) en otro caso.
    *   `ui-editor.js`: reemplaza `document.execCommand('selectAll')` por `selectNodeContents(el)` (seleccionando el `<span>` de la fila nueva o `#docTitle` en documento nuevo) y sanitiza pegado (`paste`) insertando un fragmento limpio en la selección (con fallback `text/plain`).
    *   `ui-main.js`: enlaza `Ctrl+B` (alternar `#leftSidebar` en Estudio solo fuera de `#docEditorBody`) y `Ctrl+N` (crear nuevo documento solo sin modales abiertos).
    *   `styles/apex.css`: reemplaza `.no-scrollbar` por `.apex-scrollbar` (`6px` de ancho, track transparente, thumb `rgba(10,10,10,0.18)` y `0.36` en hover, `scrollbar-width: thin`) y añade `input, textarea` a `user-select: text`.

### 5. Scheduler de Rutinas (`domain-routines.js` + `app-controller.js`)

*   Mide delta de tiempo de pared (`nowWall - lastTickWall`, inmune al avance inconsistente de `performance.now()` en Modern Standby).
*   Si `nowWall - lastTickWall > 120_000` (suspensión del sistema), salta las ocurrencias vencidas (`<= currentMinuteKey`) hasta la siguiente fecha válida y desactiva rutinas `once` vencidas.
*   Si `<= 120_000`, evalúa el minuto actual y el inmediato anterior solo si es `>= appStartedAtMinute` (impidiendo disparar alarmas anteriores al arranque de Apex). Al dispararse normalmente una rutina `once`, fija `enabled = false`.
*   Al crear o editar una rutina habilitada coincidente con el minuto en curso, `premarkRoutineIfCurrentMinute` marca `lastTriggeredKey` para no disparar inmediatamente al guardar.

### 6. Especificación Visual Autocontenida (`Apex-Carga.jpg`) y FSM Hold-to-Dismiss (`src/overlay.html`, `src/js/overlay.js`, `src/styles/overlay.css`)

*   **Superficie y render sin destello**: `overlay.html` inicia en `opacity: 0` (`body:not(.overlay-active)`), carga `styles/overlay.css` (con `<link>` a Google Fonts `Inter` y fallback `system-ui`), y al recibir `routine:trigger` espera `requestAnimationFrame` para activar `body.overlay-active` e invocar `overlay_presented(generationId)`. Fondo translúcido claro `rgba(255, 255, 255, 0.80)` + blur DWM en Windows 11 22621+ (con fallback legible `rgba(255, 255, 255, 0.88)` si no hay DWM blur en Windows 10), tinta `#0A0A0A`. Si llega un nuevo `routine:trigger` con distinta `generationId`, reinicia timers, `rAF` y barra de progreso.
*   **Composición y coreografía monocroma centrada (fiel a `Apex-Carga.jpg`)**:
    1.  *Marca superior*: etiqueta centrada `"APEX"` en mayúsculas (`13px`, `letter-spacing: 0.16em`, `#525252`) en la parte superior de la pantalla.
    2.  *Emblema Apex animado*: contenedor circular (`circle cx="512" cy="512" r="450"`, borde `#525252`/`#0A0A0A`) con la nube de `src/app-icon.svg` dividida en 2 trazos (`M9 19A7 7 0 1 1 15.71 10` y `M15.71 10H17.5A4.5 4.5 0 1 1 17.5 19H9`, `viewBox="0 0 1024 1024"`, `stroke="#0A0A0A"`). Entrada vía Web Animations API: `draw` (`stroke-dashoffset: 100 -> 0`, `800 ms`, `cubic-bezier(.5,0,.3,1)`) y `pop` (`scale(0) -> scale(1.18) -> scale(1)`, `380 ms`), seguidos de latido rítmico (`apex-wait-beat`, `2.4 s`, `scale 1 -> 1.035 -> 1 -> 1.022 -> 1`) y **3 aros/ondas concéntricas** alrededor del círculo (`apex-wait-wave`, `2.4 s`, retrasos `0s / 0.18s / 0.36s`, `scale(0.85 -> 1.65)`).
    3.  *Hora protagonista (`scheduledTime`)*: tipografía `Inter` `80px`, `font-weight: 800`, `font-variant-numeric: tabular-nums`, `#0A0A0A` (ej. `"13:00"`), con entrada `pop` elástica.
    4.  *Título y nota de la rutina*: título (`"Dibujo técnico"`, `36px`, `font-weight: 600`, `#525252`) animado letra por letra en entrada escalonada (`420 ms`, `+45 ms/letra`) con onda sutil periódica cada `6.4 s`; debajo `Routine.note` (`16px`, `#525252`, centrado, `max-width: 480px`) si no está vacío.
    5.  *Indicadores de teclas y cápsula líquida `Hold-to-Dismiss`*:
        *   Encima de la cápsula, micro-íconos SVG de tecla `[ _ ]` + `"o"` + `[ ↵ ]` (`#525252`).
        *   Cápsula centrada (`max-width: 500px`, `height: 54px`, `border-radius: 9999px`, borde `2px solid #0A0A0A`) con texto `"Mantén pulsado Espacio o Enter para continuar"`. Al avanzar el hold (`0% -> 100%` en `600 ms` vía `rAF`), un relleno negro `#0A0A0A` con **borde derecho de ola líquida SVG animada** avanza de izquierda a derecha invirtiendo el contraste del texto a `#FFFFFF` sobre la zona cubierta (doble capa sincronizada con `clip-path`).
        *   Debajo de la cápsula, texto contextual `"¿El teclado no responde? Haz clic en el aviso o pulsa 'Cerrar aviso'"` (`12px`, `#525252`, resaltado cuando `!document.hasFocus()` por UIPI).
    6.  *Botones inferiores*: fila centrada con dos píldoras blancas con sombra sutil (`rounded-full`, `bg-white/90`, `box-shadow: 0 8px 24px rgba(0,0,0,0.08)`): `[ 🔊 Silenciar ]` (silencia solo la sesión actual de `overlay`) y `[ × Cerrar aviso ]` (cierra inmediatamente en un clic en todo momento). Ambos botones usan `tabindex="-1"`, `e.preventDefault()` en `mousedown` y `.blur()` tras clic para no retener foco de `Space`/`Enter`.
*   **FSM Hold-to-Dismiss (`domain-routines.js`)**: `hidden -> arming (400 ms, ignora teclado) -> active -> holding (solo con keydown !e.repeat, Space|Enter y focused === true) -> dismissing (al alcanzar 600 ms por performance.now())`. Ignora `repeat: true` dentro de `holding` y reinicia a `active` (`progress = 0`) ante `keyup(heldCode)`, otra tecla, `blur` o `visibilitychange === 'hidden'`.

### 7. Sintetizador de Audio Multicapa (`src/js/overlay-audio.js`)

*   Web Audio API (`AudioContext`) controlado por `settings.overlaySoundEnabled` y `settings.overlayVolume` (`0..1`):
    1. Cama armónica de dos osciladores (`110 Hz` sine + `164.81 Hz` triangle con leve detune).
    2. Filtro pasa-bajos con barrido progresivo (`280 Hz -> 850 Hz`).
    3. Arpegio inicial de frecuencias agudas con `DelayNode` corto.
    4. Pulso armónico sutil sincronizado cada `2.4 s` al latido del emblema.
*   Envuelve `audioCtx.resume()` en `Promise.race` con timeout de `400 ms` dentro de `try/catch` tras suspensión de audio.
*   **Fade-out asíncrono sin cortes**: al pasar a `dismissing`, el overlay invoca `hide_routine_overlay` de inmediato mientras `stopOverlayAudio(fadeMs = 180)` fija `Math.max(currentGain, 0.0001)` y programa la rampa exponencial; un timer aislado por `generationId` cierra los osciladores y el `AudioContext` al concluir la rampa (o si `overlay` se destruye antes, el cierre de WebView2 libera el contexto automáticamente).

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Descarte con un toque o doble pulsación de `Space`/`Enter`

*   **Pros**: Un toque cierra al instante; la doble pulsación no requiere timer continuo de barra de progreso.
*   **Cons**: Un toque provoca descartes involuntarios si el usuario está escribiendo en otra app al disparar el aviso; la doble pulsación puede confundir o fallar con pulsaciones rápidas.
*   **Reason for Rejection**: Se priorizó la pulsación sostenida (`600 ms` tras `400 ms` de guardia) con barra de progreso continua y guardias explícitas contra `e.repeat`, `blur` y bloqueo de foco UIPI.

### Alternative B: Pre-calentado condicional de `overlay` o reutilizar `main` redimensionándolo

*   **Pros**: Pre-calentar oculto reduce la latencia inicial en frío (~150–400 ms -> <100 ms); reutilizar `main` evita un segundo WebView2.
*   **Cons**: Redimensionar `main` transparente desde `145×38` o `390×470` a pantalla completa genera parpadeo y altera la selección/scroll del editor; pre-calentar consume ~35–60 MB constantes y exige sincronización entre ventanas (`sync_overlay_prewarm`, interceptación de `CloseRequested`, re-sincronización tras `Probar` o rutinas `once`).
*   **Reason for Rejection**: Se eligió la creación bajo demanda (`WebviewWindowBuilder` al disparar + `destroy()` al cerrar) porque `"main"` mantiene vivo el `CoreWebView2Environment`, entregando `0 MB` adicionales en reposo con un ciclo de vida más simple.

### Alternative C: Extraer todas las utilidades de `src/tailwind.js` a CSS estático ahora

*   **Pros**: Permite `style-src 'self'` sin `'unsafe-inline'`, elimina 407 KB de JIT runtime.
*   **Cons**: Requiere migrar o configurar tooling adicional en un proyecto sin bundler, aumentando riesgo de regresiones visuales en Fase 1.
*   **Reason for Rejection**: Se mantiene `src/tailwind.js` en Fase 1 cerrando ejecución de JS (`script-src 'self'`) y restringiendo el atributo `class` a un allowlist explícito en el sanitizador.

### Alternative D: Mantener `src/index.html` monolítico con parches puntuales

*   **Pros**: Menor cantidad de archivos tocados al conservar los manejadores inline.
*   **Cons**: Superaría las 2.000 líneas mezclando capas, impediría `script-src 'self'` y violaría `.agents/AGENTS.md`.
*   **Reason for Rejection**: La separación en ~8 ES Modules cohesivos por capa habilita pruebas puras en Node.js y CSP sin scripts inline.

### Alternative E: Scheduler en hilo nativo de Rust (`src-tauri/src/lib.rs`)

*   **Pros**: Evalúa horarios en hilo nativo inmune al throttling de JS.
*   **Cons**: Duplica reglas `weekly`/`once` y zona horaria local en Rust, exige dependencias de fechas en `Cargo.toml` y sincronización bidireccional.
*   **Reason for Rejection**: Mantener la evaluación en JS puro (`domain-routines.js`) evita duplicar lógica de calendario; `additionalBrowserArgs` + delta de pared `<= 120 s` mitigan throttling de renderer.

### Alternative F: Residencia en bandeja del sistema (system tray) al cerrar con `×`

*   **Pros**: Permite disparar avisos aun tras cerrar la ventana con `×`.
*   **Cons**: Suma infraestructura de `tray-icon`/menú en Rust y cambia el significado esperado de `×`.
*   **Reason for Rejection**: El Modo Isla cumple el rol residente durante la jornada; `×` debe finalizar el proceso completo.

### Alternative G: Carga de archivos de audio externos (`.mp3` / `.wav`)

*   **Pros**: Permite pistas pregrabadas desde disco.
*   **Cons**: Suma peso al bundle, manejo de rutas y errores de decodificación.
*   **Reason for Rejection**: La síntesis multicapa en Web Audio API ofrece el timbre deseado con control directo de volumen y fade-out sin assets externos.

--------------------------------------------------------------------------------

## Risks & Mitigations

| Riesgo / Modo de fallo | Impacto | Mitigación en el diseño |
| :--- | :--- | :--- |
| **`QuotaExceededError` al guardar en `localStorage`** | Pérdida silenciosa de documentos o rutinas al cerrar Apex | `infra-storage.js` retorna `{ ok: false, error }`; `app-controller.js` muestra un aviso persistente en UI ofreciendo exportar documentos (`.md`) en lugar de fallback silencioso en memoria |
| **Inyección de clases Tailwind (`fixed inset-0 z-50`) vía HTML pegado** | Contenido pegado puede cubrir la interfaz bajo `tailwind.js` + `style-src 'unsafe-inline'` | `domain-workspace.js:sanitizeDocumentHtml` aplica un allowlist estricto de tokens `class` permitidos (solo clases de checklist, texto y comentario) |
| **Desajuste de `additionalBrowserArgs` en WebView2** | Error fatal `HRESULT 0x8007139F` al crear `"overlay"` | `lib.rs` lee `additional_browser_args` de `"main"` desde `app.config().app.windows` (única fuente de verdad) |
| **Windows UIPI bloquea foco sobre ventanas elevadas (Admin)** | `Space`/`Enter` no llegan al overlay mientras está en primer plano | `present_topmost_overlay` mantiene `HWND_TOPMOST`; `overlay.js` vigila `document.hasFocus()` y cambia el pie a `"Haz clic en el aviso o pulsa 'Cerrar aviso'"` |
| **Cierre o falla de arranque de `"overlay"` bloqueando cola FIFO** | Pantalla trabada invisible o `pendingOverlayQueue` congelada | Watchdog de `2000 ms` en Rust si no llega `overlay_presented`; hook `WindowEvent::Destroyed` en `lib.rs` que limpia `overlay_visible` y emite `routine:dismissed` |
| **Throttling agresivo por Windows EcoQoS o suspensión S0ix** | Salto o retraso del minuto exacto `HH:MM` | `additionalBrowserArgs` compartido + evaluación de minuto actual/anterior (`<= 120 s` delta de pared) + descarte tras suspensión (`> 120 s`); despertador Rust reservado a *Future Improvements* |
| **Juegos fullscreen exclusivos (DirectX/Vulkan) y multi-monitor simultáneo** | El overlay cubre un único monitor (el del foco activo) y no interrumpe modo fullscreen exclusivo | Documentado como límite de alcance v1: usa `MonitorFromWindow(prev_fg_hwnd)` para cubrir la pantalla activa; multi-monitor simultáneo queda en *Future Improvements* |

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Performance & Latency**:
    *   *Memoria*: mientras no hay ningún aviso activo, no existe segundo proceso WebView2 (`0 MB` adicionales de segundo renderer). Al disparar o probar un aviso, `"overlay"` consume ~35–60 MB temporales durante su visualización y se destruye al cerrarse.
    *   *Latencia de apertura*: creación bajo demanda sobre el `CoreWebView2Environment` ya activo de `"main"` (~150–400 ms en primer pintado hasta `overlay_presented`), manteniendo `visible(false)` + `opacity: 0` hasta completar el primer `rAF` para evitar destello blanco.
    *   *Limpieza*: cada cierre cancela `rAF`, timers y programa la liberación del `AudioContext` tras el fade-out asíncrono (`~180 ms`).
*   **Security & Privacy**:
    *   *CSP y sanitización*: `script-src 'self'` sin scripts ni atributos `on*` inline; sanitización pura en JS por lista blanca de etiquetas, atributos y clases; `escapeHtml` / `textContent` para texto plano; `overlay.json` restringido a `core:event:allow-listen`/`unlisten` y comandos validados en Rust por `window.label()`.
    *   *Privacidad*: persistencia local en `localStorage` (`apex_workspace_v4`); sin telemetría ni tráfico de red saliente, excepto la descarga opcional de `Inter` desde Google Fonts (con fallback `system-ui`).
*   **Rollout & Rollback**:
    *   *Migración compatible*: la migración sobre `apex_workspace_v4` conserva `documents`, `projects` y ajustes previos, migrando `isWidgetMode` -> `windowMode` de forma idempotente.
    *   *Contrato `.agents/specs.md`*: esta iteración reemplaza el arranque fijo en Widget (`FEATURE-02`) y levanta la restricción `Intocable` sobre `src-tauri/capabilities/default.json` en `.agents/specs.md`.
    *   *Rollback*: revertir el commit devuelve Apex a su estado previo sin dañar documentos ni proyectos previos en `apex_workspace_v4`.

--------------------------------------------------------------------------------

## Additional Resources

*   [Especificación actual de Apex](../../.agents/specs.md)
*   [Contrato operativo del repositorio](../../.agents/AGENTS.md)
*   [Brief de ideación de esta iteración](../../concepts_brief.md)
*   [Vector base del emblema de Apex](../../src/app-icon.svg)

--------------------------------------------------------------------------------

## Future Improvements

*   **Pre-calentado Just-in-Time (`<= 2 min` antes del disparo)**: si las pruebas en Windows mostraran latencia perceptible al crear `"overlay"` bajo demanda, pre-crearlo oculto solo minutos antes del próximo disparo.
*   **Extracción a CSS estático**: migrar utilidades de `src/tailwind.js` a `src/styles/apex.css` para retirar `'unsafe-inline'` de `style-src` y ahorrar 407 KB de JS.
*   **Posponer (`Snooze` `+5 min` / `+10 min`)**: botón secundario en el overlay para reprogramar una instancia temporal sin modificar la rutina base.
*   **Soporte multi-monitor simultáneo**: instanciar una ventana `overlay` por cada monitor activo respetando escalas DPI heterogéneas.
*   **Despertador de timestamp único en Rust**: si Windows EcoQoS suspendiera timers JS de `main` pese a `additionalBrowserArgs`, esperar el próximo `epoch_ms` en Rust manteniendo las reglas de calendario en JS.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

La implementación se divide en **3 fases incrementales**, cada una verificable antes de avanzar a la siguiente. Se conservan sin eliminar archivos heredados no cargados (`src/styles.css`, `src/main.js`) conforme a `.agents/AGENTS.md`.

### Fase 0: Host Nativo Tauri v2 & Capabilities (`src-tauri/`)

#### 1. `src-tauri/tauri.conf.json` (Modify)
*   **Type / Scope**: Tauri v2 App Configuration
*   **Proposed Changes**: Mantener únicamente `"main"` en `app.windows` con `"additionalBrowserArgs": "--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding"`. Reemplazar `"csp": null` por `"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'self'"`.
*   **Rationale**: Habilita audio sin gesto previo, mitiga throttling de timers y bloquea ejecución de JS inline manteniendo `src/tailwind.js`.

#### 2. `src-tauri/capabilities/default.json` (Modify) & `src-tauri/capabilities/desktop.json` (Verify unchanged)
*   **Type / Scope**: Tauri v2 Security Capabilities (`main`)
*   **Proposed Changes**: Añadir `"core:window:allow-available-monitors"` a `default.json`; conservar `desktop.json` (`autostart:default` en `"main"`).
*   **Rationale**: Habilita validación multi-monitor física en `"main"`.

#### 3. `src-tauri/capabilities/overlay.json` (Create)
*   **Type / Scope**: Tauri v2 Security Capability (`overlay`)
*   **Proposed Changes**: Crear capability con `"$schema": "../gen/schemas/desktop-schema.json"`, `"identifier": "overlay"`, `"windows": ["overlay"]`, `"permissions": ["core:event:allow-listen", "core:event:allow-unlisten"]`.
*   **Rationale**: Aplica principio de mínimo privilegio para `"overlay"`.

#### 4. `src-tauri/src/lib.rs` (Modify)
*   **Type / Scope**: Rust Native Core, Win32 FFI, IPC Commands & Unit Tests
*   **Proposed Changes**:
    *   Definir `RoutineOverlayPayload` (`#[serde(rename_all = "camelCase")]`: `id: String`, `title: String`, `note: String`, `scheduled_time: String`, `fired_at: String`, `sound_enabled: bool`, `volume: f64`, `is_preview: bool`), `RoutineTriggerEvent { generation_id: u64, #[serde(flatten)] payload: RoutineOverlayPayload }`, `RoutineDismissedEvent { generation_id: u64 }`, `MonitorBounds { x: i32, y: i32, width: u32, height: u32 }`, y `OverlayState` bajo `Mutex<OverlayState>` (`pending_payload`, `pending_monitor`, `generation_id`, `overlay_visible`, `main_is_toolwindow: true`, `prev_fg_hwnd`).
    *   Leer `additional_browser_args` de `"main"` desde `app.config().app.windows` al construir `"overlay"` con `WebviewWindowBuilder::new(app, "overlay", WebviewUrl::App("overlay.html".into()))`.
    *   Declarar `#[link(name = "dwmapi")] unsafe extern "system" { fn DwmSetWindowAttribute(hwnd: isize, dwAttribute: u32, pvAttribute: *const i32, cbAttribute: u32) -> i32; }` (`DWMWA_SYSTEMBACKDROP_TYPE = 38`, `DWMSBT_TRANSIENTWINDOW = 3`) y Win32 `MonitorFromWindow` (`MONITOR_DEFAULTTONEAREST = 2`), `GetMonitorInfoW`, `IsWindow`, `SetForegroundWindow`, `ShowWindow(SW_SHOW)`.
    *   Implementar y registrar en `.manage(...)` + `.invoke_handler(tauri::generate_handler![show_routine_overlay, overlay_ready, overlay_presented, hide_routine_overlay, set_widget_toolwindow])`:
        *   Validar `window.label()` en cada comando (`"main"` vs `"overlay"`).
        *   `show_routine_overlay`: valida `!overlay_visible`, captura `prev_fg_hwnd` (solo si `fg != overlay_hwnd`), resuelve monitor (`MonitorFromWindow` cuando `!is_preview`, else monitor de `"main"` o primario), crea `"overlay"` (`visible(false)`), arma watchdog de `2000 ms`.
        *   `overlay_ready`: retorna `pending_payload`.
        *   `overlay_presented`: verifica `generation_id`, aplica geometría física + `apply_dwm_backdrop`, fija `overlay_visible = true`, llama `present_topmost_overlay` (`HWND_TOPMOST`, sin `SW_RESTORE`/`HWND_NOTOPMOST`).
        *   `hide_routine_overlay`: verifica `generation_id`, llama `w.destroy()`, restaura `prev_fg_hwnd` si `IsWindow != 0` (`SetForegroundWindow`), limpia `overlay_visible = false` y emite `routine:dismissed`.
        *   `set_widget_toolwindow`: actualiza `main_is_toolwindow` y alterna `WS_EX_TOOLWINDOW` / `WS_EX_APPWINDOW`.
    *   Actualizar `.setup()` (quitar `w.center()`, `w.set_skip_taskbar(true)`, `w.show()` y `configure_widget_window` incondicional; registrar `.on_window_event(...)` para `WindowEvent::Destroyed` en `"overlay"` y `WindowEvent::CloseRequested` en `"main"` llamando `destroy()` en `"overlay"` + `app.exit(0)`).
    *   Actualizar `tauri_plugin_single_instance`: si `overlay_visible` es `true`, re-presenta `"overlay"` sin tocar `"main"`; si `main_is_toolwindow` es `true`, muestra `"main"` sin `center()`.
    *   Añadir módulo `#[cfg(test)] mod tests` validando serialización `RoutineOverlayPayload`/`RoutineTriggerEvent` y transiciones de `OverlayState`.
*   **Rationale**: Cumple la regla de cero decisiones pendientes en Rust, corrige `Alt+Tab` en Estudio, resuelve el monitor activo y elimina el destello blanco y fugas de estado.
*   *Checkpoint Fase 0*: `cargo test --manifest-path src-tauri/Cargo.toml` en verde (`0` errores).

### Fase 1: Modularización en 4 Capas y Estabilización de Workspace (`src/`)

#### 5. `src/styles/apex.css` (Create)
*   **Type / Scope**: Presentation Layer — Main Stylesheet
*   **Proposed Changes**: Extraer el bloque `<style>` de `src/index.html`, reemplazar `.no-scrollbar` por `.apex-scrollbar` (`width: 6px`, `scrollbar-width: thin`, track transparente, thumb `rgba(10,10,10,0.18)` y `0.36` en hover, `border-radius: 999px`), agregar `input, textarea` a `user-select: text`, y añadir estilos para `Tareas`, chips `L–D`, errores inline, banner de cuota y submenú `Mover a proyecto`.
*   **Rationale**: Restaura barras de scroll visibles y arrastrables y habilita edición en inputs modales.

#### 6. `src/js/infra-storage.js` (Create)
*   **Type / Scope**: Infrastructure Layer — Persistence Adapter
*   **Proposed Changes**: Exportar `STORAGE_KEY` (`'apex_workspace_v4'`), `loadState(defaults, storage = globalThis.localStorage)` (migración idempotente `isWidgetMode -> windowMode`, `routines`, `activeProjectId`, `overlaySoundEnabled`, `overlayVolume`) y `saveState(state, storage = globalThis.localStorage)` retornando `{ ok: true } | { ok: false, error }` ante `QuotaExceededError`.
*   **Rationale**: Permite probar migración y errores de cuota en Node.js sin navegador y evita pérdida silenciosa de datos.

#### 7. `src/js/infra-tauri.js` (Create)
*   **Type / Scope**: Infrastructure Layer — Tauri IPC & Browser Preview Bridge
*   **Proposed Changes**: Exportar `isTauriEnv()`, `windowControl(action)`, `getAvailableMonitors()`, `getCurrentMonitor()`, `getOuterPosition()`, `applyWindowGeometry()`, `setAlwaysOnTop()`, `setSkipTaskbar()`, `setWidgetToolwindow()`, `bindWindowMoved()`, `invokeShowOverlay(payload)`, `invokeHideOverlay(generationId)`, `invokeOverlayReady()`, `invokeOverlayPresented(generationId)`, `listenRoutineTrigger(cb)`, `listenRoutineDismissed(cb)`, y fallback en navegador HTTP montando `<iframe src="overlay.html">` en pantalla completa vía `window.postMessage`.
*   **Rationale**: Aísla `window.__TAURI__` en un módulo único y reutiliza la misma vista `overlay.html` fuera de Tauri.

#### 8. `src/js/domain-workspace.js` (Create)
*   **Type / Scope**: Domain Layer — Pure Workspace & HTML Sanitizer
*   **Proposed Changes**: Exportar funciones puras `createProject(state, name)`, `renameProject(state, id, name)`, `deleteProject(state, id)` (reasigna docs a `projectId: null` -> `Sin proyecto` y resetea `activeProjectId` si coincide), `moveDocumentToProject(state, docId, projectId)`, `toggleProjectOpen(state, id)`, `formatCreationDate(date)`, `getUniqueDocumentTitle(docs, baseTitle, excludeId)`, y `sanitizeDocumentHtml(html)` mediante tokenizador/filtro HTML puro en JS (normalizando nombres de atributos en minúsculas, preservando `viewBox` al hidratar SVG en DOM, eliminando `on*`/`<script>`/`<style>`/`<iframe>`/URLs inseguras, y validando el atributo `class` contra el allowlist explícito de clases de editor/checklist/comentario).
*   **Rationale**: Mantiene Dominio 100% puro y verificable en `node --test` sin `DOMParser` ni mocks triviales.

#### 9. `src/js/domain-routines.js` (Create)
*   **Type / Scope**: Domain Layer — Pure Routines, Scheduler Evaluator & Hold-to-Dismiss FSM
*   **Proposed Changes**: Exportar `createRoutine(state, input)`, `updateRoutine(state, id, patch)`, `deleteRoutine(state, id)`, `toggleRoutineEnabled(state, id)`, `validateRoutineInput(input)` (`days` en `0..6` `Date.getDay()`, `once` rechaza fecha/hora pasada del mismo día), `formatScheduleSummary(schedule)`, `disableExpiredOnceRoutines(routines, nowWall)`, `evaluateRoutinesTick({ routines, nowWall, lastTickWall, appStartedAtMinute })` -> `{ dueRoutines, updatedRoutines }` (`> 120_000 ms` salta ocurrencias `<= currentMinuteKey`; `<= 120_000 ms` evalúa actual y anterior `>= appStartedAtMinute`; desactiva `once` al disparar; formato `lastTriggeredKey = "YYYY-MM-DDTHH:MM±HH:MM"`), `premarkRoutineIfCurrentMinute(routine, nowWall)`, y `createDismissFsm({ armingMs: 400, holdMs: 600 })` (`hidden -> arming -> active -> holding -> dismissing`, `!repeat && focused`, reset en `keyup`/`blur`/otra tecla).
*   **Rationale**: Centraliza toda la lógica temporal y la FSM de cierre sostenido en funciones puras testeables.

#### 10. `src/js/app-controller.js` (Create)
*   **Type / Scope**: Application Layer — Store, Window Modes & Scheduler Coordinator
*   **Proposed Changes**: Exportar store reactivo (`getState`, `subscribe`, `notify`, `persist` con handler de error de cuota), `isMiniMode()`, `getActiveDoc()`, controlador de modos (`transitionWindowMode`, `toggleWidgetMode`, `applySettingsUI`, `initWindowLifecycle` registrando `onMoved` una sola vez fuera de transiciones, `isValidWidgetPos` con solapamiento físico `>= 80×40` contra `availableMonitors()`, `alwaysOnTop` en Estudio/Mini y forzado `true` en Isla, `monitor.position / scaleFactor` en Isla, `setWidgetToolwindow`, eliminando `_legacyApplyWidgetModeUI`), y coordinador de scheduler (`startScheduler`, `stopScheduler`, `triggerRoutineTest`, `handleOverlayDismissed`, cola FIFO `pendingOverlayQueue` purgando entradas deshabilitadas/borradas y watchdog de `2000 ms` acotado únicamente a `invokeShowOverlay()`).
*   **Rationale**: Mantiene estado, IPC de ventana y cola FIFO en la capa de Aplicación sin manipular el DOM directamente.

#### 11. `src/js/ui-sidebar-modals.js` (Create)
*   **Type / Scope**: Presentation Layer — Escape Helper, Sidebar (4 Tabs) & Modals
*   **Proposed Changes**: Exportar `escapeHtml(text)` y renderizar las 4 pestañas compactas (`Docs`, `Proy.`, `Tareas`, icono `Archivados`). En `Proyectos`: `+ Nuevo proyecto`, renombrar/borrar inline o modal, grupo `Sin proyecto`, `activeProjectId`, y submenú expandible por clic `Mover a proyecto` dentro de `#docContextMenu`. En `Tareas`: subtítulo `"Rutinas programadas · Avisos a horario"`, tarjetas de rutinas con toggle, `Probar`, editar, borrar y `+ Nueva rutina`. Gestionar `#settingsModal` (actualizando la etiqueta de versión a `Apex v1.0.0`, quitando `"RAM activa: ~32.4 MB"` estático, agregando `#switchOverlaySound` y `#rangeOverlayVolume` `min="0" max="1" step="0.05"`), `#confirmDeleteModal`, `#routineModal` (defaults `"09:00"`, `weekly`, día actual, contenedor `#routineFormError`), `#projectModal` y banner de error/exportación ante `QuotaExceededError`.
*   **Rationale**: Agrupa sidebar y modales sin handlers inline y con escape HTML sistemático.

#### 12. `src/js/ui-editor.js` (Create)
*   **Type / Scope**: Presentation Layer — Editor, Widget Checklist, Paste & Comments
*   **Proposed Changes**: Hidratar `doc.content` pasando por `sanitizeDocumentHtml` (reconstruyendo SVG con `createElementNS` y preservando `viewBox`), reemplazar `selectAll` por `selectNodeContents(el)` (`<span>` en `insertChecklistItem` / `addTaskFromWidget`, `#docTitle` en `createNewDocument`), asignar `activeProjectId` si está en `Proyectos` o `null`, manejar `paste` insertando el fragmento sanitizado en el rango activo (fallback `text/plain`), escapar `c.note` en `renderCommentsUI` y tareas en `renderWidgetChecklist`, y vincular todos los listeners vía `addEventListener` / delegación (`#docTitle`, `#docEditorBody`, `#fullDocumentView`, `#widgetTasksContainer`, `#commentChipsBar`).
*   **Rationale**: Corrige los defectos de selección, pegado, XSS y pérdida de clics en comentarios bajo `script-src 'self'`.

#### 13. `src/js/ui-main.js` (Create) & `src/index.html` (Modify)
*   **Type / Scope**: Presentation Layer — Main Entry & Declarative Shell
*   **Proposed Changes**: En `src/index.html`, retirar `<style>` y `<script>` inline, enlazar `styles/apex.css` y `<script type="module" src="js/ui-main.js">`, cambiar `.no-scrollbar` por `.apex-scrollbar` en `#sidebarList`, `#fullDocumentView`, `#widgetChecklistView` y `#widgetTasksContainer`, eliminar IDs duplicados (`#winBtnMinimize`, `#winBtnMaximize`) y **todos** los atributos `on*` (`onclick`, `onscroll`, `oninput`, `onblur`, `onkeydown`), agregar pestaña `Tareas` y markup de nuevos modales/submenús. En `ui-main.js`, cargar estado, ejecutar `disableExpiredOnceRoutines`, iniciar `initWindowLifecycle`, delegar `data-action` / `data-window-action`, enlazar `Ctrl+B` (alternar `#leftSidebar` en Estudio fuera de `#docEditorBody`) y `Ctrl+N` (crear documento sin modales abiertos), y arrancar `startScheduler()`.
*   **Rationale**: Completa la separación declarativa compatible con CSP estricta.
*   *Checkpoint Fase 1*: Verificación sintáctica (`node --check`), prueba de Fase 1 en HTTP local y `npm run tauri dev` sin errores de consola/CSP.

### Fase 2: Overlay Fullscreen, Audio Multicapa, Tests y Documentación

#### 14. `src/styles/overlay.css` (Create)
*   **Type / Scope**: Presentation Layer — Overlay Stylesheet
*   **Proposed Changes**: Fijar `opacity: 0` en `body:not(.overlay-active)` y transición en `body.overlay-active`, scrim `rgba(255, 255, 255, 0.80)` (con fallback `0.88`), tinta `#0A0A0A`, composición vertical centrada fiel a `Apex-Carga.jpg`, `@keyframes` autocontenidos (`apex-wait-beat`, `apex-wait-wave`, `apex-liquid-shift`), cápsula de progreso líquida (`clip-path` + ola SVG), texto de ayuda UIPI, botones pill con sombra sutil y `@media (prefers-reduced-motion: reduce)`.
*   **Rationale**: Evita destello blanco inicial, replica con precisión la visual aprobada y mantiene contraste `#0A0A0A` con o sin blur DWM.

#### 15. `src/overlay.html` (Create)
*   **Type / Scope**: Presentation Layer — Fullscreen Overlay HTML Shell
*   **Proposed Changes**: Enlazar `styles/overlay.css`, Google Fonts `Inter` (con fallback `system-ui`) y `<script type="module" src="js/overlay.js">`. Incluir marca superior `"APEX"`, emblema SVG de `src/app-icon.svg` segmentado en aro + 2 trazos de nube + 3 ondas concéntricas, hora grande `13:00` (`scheduledTime`), título y nota de rutina, micro-íconos `[ _ ] o [ ↵ ]`, cápsula `Hold-to-Dismiss` con relleno de ola líquida y texto `"Mantén pulsado Espacio o Enter para continuar"`, aviso `"¿El teclado no responde? Haz clic en el aviso o pulsa 'Cerrar aviso'"`, y botones `Silenciar` / `Cerrar aviso` con `tabindex="-1"`.
*   **Rationale**: Define la vista monocroma autocontenida del aviso fullscreen según `Apex-Carga.jpg`.

#### 16. `src/js/overlay-audio.js` (Create)
*   **Type / Scope**: Audio Synthesizer Service (`overlay`)
*   **Proposed Changes**: Exportar `startOverlayAudio({ volume, muted, generationId })`, `setOverlayMuted(muted)` y `stopOverlayAudio(generationId, fadeMs = 180)`. Sintetizar las 4 capas Web Audio API (`110 Hz` + `164.81 Hz`, filtro `280 -> 850 Hz`, arpegio con `DelayNode`, pulso cada `2.4 s`), ejecutar `audioCtx.resume()` bajo `Promise.race` con timeout de `400 ms` en `try/catch`, y en `stopOverlayAudio` aplicar `Math.max(gain, 0.0001)` + rampa exponencial dejando que un timer aislado por `generationId` libere el `AudioContext` de forma asíncrona tras la rampa.
*   **Rationale**: Entrega el audio multicapa solicitado evitando bloqueos post-suspensión y cortes por cierre síncrono.

#### 17. `src/js/overlay.js` (Create)
*   **Type / Scope**: Presentation/Controller — Overlay Animation & Hold Controller
*   **Proposed Changes**: Registrar `listenRoutineTrigger` (y `window.addEventListener('message', ...)` para preview en `<iframe>`), invocar `invokeOverlayReady()` para recibir payload inicial, activar `body.overlay-active` y llamar `invokeOverlayPresented(generationId)` dentro de `rAF`. Ejecutar animaciones (`draw`/`pop`/ondas/título letra por letra + actualización continua de `--hold-progress` y ola líquida vía `rAF`), reiniciar estado limpio si llega nueva `generationId`, conectar teclado/foco a `createDismissFsm` (`preventDefault()` en `Space`/`Enter`), resaltar aviso de UIPI cuando `!document.hasFocus()`, evitar retención de foco en botones (`mousedown` `preventDefault()` + `.blur()`), mutear solo la sesión actual con `Silenciar`, cerrar inmediatamente con `Cerrar aviso`, y disparar `stopOverlayAudio` + `invokeHideOverlay(generationId)` al completar `600 ms`.
*   **Rationale**: Coordina animación, sonido y cierre protegido bajo UIPI.

#### 18. `tests/domain.test.mjs` (Create)
*   **Type / Scope**: Automated Unit Tests (`node:test`)
*   **Proposed Changes**: Probar en Node.js (sin dependencias externas):
    1. `infra-storage.js`: migración `isWidgetMode -> windowMode`, preservación de `documents`/`projects`, y retorno `{ ok: false }` ante `QuotaExceededError` usando adapter in-memory.
    2. `domain-workspace.js`: CRUD de `projects` (documentos huérfanos a `null`, reset de `activeProjectId`), títulos únicos y `sanitizeDocumentHtml` (remoción de `on*`, `<script>`, `javascript:`, clases Tailwind arbitrarias como `fixed inset-0 z-50`, preservación de checklists, `viewBox` SVG y `.comment-highlight`).
    3. `domain-routines.js`: codificación `0..6` en `weekly`, rechazo de `once` pasado en el mismo día, `disableExpiredOnceRoutines`, `evaluateRoutinesTick` (clamp `>= appStartedAtMinute`, salto `> 120_000 ms`, `once` desactivada al disparar, DST `±HH:MM` en `lastTriggeredKey`), `premarkRoutineIfCurrentMinute`, y todas las transiciones de `createDismissFsm` (`arming 400 ms`, `!repeat`, `hold 600 ms`, cancelación por `keyup`/`blur`/otra tecla/`!focused`).
*   **Rationale**: Verifica todo el dominio y la FSM de forma determinista.

#### 19. `.agents/specs.md` & Contratos EGM (`README.md`, `src/README.md`, `src-tauri/README.md`, `src-tauri/src/README.md`) (Modify)
*   **Type / Scope**: Project Specifications & Directory Contracts
*   **Proposed Changes**: Actualizar `.agents/specs.md` (`[FEATURE-06]` Estabilización, `[FEATURE-07]` `Tareas` y Overlay, reemplazando `FEATURE-02` y la restricción `Intocable` sobre `default.json`), y actualizar los `README.md` raíz y de subdirectorios con los nuevos módulos JS/CSS, comandos Rust, tests y `overlay.json`.
*   **Rationale**: Mantiene la documentación sincronizada según `.agents/AGENTS.md`.
*   *Checkpoint Fase 2*: `cargo test`, `node --test tests/domain.test.mjs`, `node --check` y pruebas E2E en `npm run tauri dev` en verde.

### Verification Plan

*   **Compilation & Rust Unit Tests**:
    *   `cargo check --manifest-path src-tauri/Cargo.toml` y `cargo test --manifest-path src-tauri/Cargo.toml` (`0` errores; pruebas unitarias de `OverlayState`, `generation_id` y serde en verde).
*   **Static Analysis (PowerShell)**:
    *   `Get-ChildItem src/js/*.js | ForEach-Object { node --check $_.FullName }` con código de salida `0`.
*   **Unit Tests (`node:test`)**:
    *   `node --test tests/domain.test.mjs` con el 100% de los casos de `infra-storage`, `domain-workspace` y `domain-routines` en verde.
*   **E2E & Visual Verification (`npm run tauri dev` en Windows)**:
    *   Validar cumplimiento real de CSP (`script-src 'self'`, cero errores de consola) en WebView2.
    *   Verificar CRUD de `Proyectos`, grupo `Sin proyecto`, `Mover a proyecto`, arrastre con puntero de `.apex-scrollbar`, `selectNodeContents` al añadir ítems, clic en `.comment-highlight` tras reiniciar, `Ctrl+B`/`Ctrl+N`, cero IDs duplicados, `QuotaExceededError` visible y creación/`Probar` en `Tareas`.
    *   Verificar ausencia de segundo proceso WebView2 en reposo (`0 MB` extra), apertura bajo demanda sin destello blanco, blur DWM/contraste `#0A0A0A` sobre `rgba(255,255,255,0.80)` (y fallback `0.88`), fidelidad visual respecto a `Apex-Carga.jpg`, audio multicapa + slider de volumen + fade-out sin corte, cierre sosteniendo `Space`/`Enter` `600 ms` (y clic en `Cerrar aviso` con ventana elevada bloqueando foco por UIPI), posicionamiento multi-monitor en Mini/Isla, `Alt+Tab` en Estudio y terminación del proceso al cerrar con `×`.

--------------------------------------------------------------------------------

*Drafted with EGM*
