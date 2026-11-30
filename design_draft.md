# Estabilización de Apex Desktop, Pestaña Tareas y Overlay Fullscreen de Rutinas

*   **Author:** TodoTobi
*   **Status:** Draft
*   **Date:** 2026-11-29

--------------------------------------------------------------------------------

## Overview

Este diseño define dos fases consecutivas sobre **Apex Desktop** (Tauri v2 en Windows), reemplazando y actualizando el borrador previo `docs/designs/apex-stabilization-and-routine-overlay.md`:

1.  **Estabilización del workspace actual (Fase 1)**: dividir el monolito `src/index.html` (1.962 líneas) en ES Modules nativos sin bundler respetando la arquitectura en 4 capas de `.agents/AGENTS.md`, habilitar gestión real en la pestaña `Proyectos`, restaurar barras de scroll visibles, corregir los defectos verificados de edición, modo Mini, atajos y DOM, y aplicar sanitización HTML por lista blanca junto con una CSP que bloquea ejecución de scripts inline.
2.  **Pestaña `Tareas` y overlay fullscreen de rutinas (Fase 2)**: sumar una pestaña `Tareas` en la barra lateral para programar avisos recurrentes o únicos (por ejemplo, reemplazar `12:00 — Practicar guitarra` por `13:00 — Dibujo técnico`). Al llegar el horario mientras Apex está abierto (Estudio, Mini o Isla), una ventana translúcida monocroma cubre la pantalla con la coreografía adaptada de `HuelliCam · Buscando veterinario.html`, audio multicapa sintetizado con Web Audio API y cierre protegido manteniendo `Space` o `Enter` durante ~600 ms.

## The Problem

Apex Desktop opera hoy como una app local de notas y checklists en tres modos de ventana (**Estudio** `1180×780`, **Mini** `390×470` y **Isla** `145×38` en canvas `210×80`), pero presenta fallos estructurales en el workspace actual y carece de recordatorios activos en pantalla:

1.  **Defectos base del workspace (`src/index.html` y `src-tauri/`)**:
    *   **Proyectos sin funcionamiento real**: la pestaña `Proyectos` solo muestra dos grupos estáticos (`Objetivos Clave`, `Arquitectura`). No existe UI ni lógica para crear, renombrar o eliminar proyectos, ni para mover documentos de un proyecto a otro (`createNewDocument()` asigna `proj-1` fijo).
    *   **Barras de scroll ocultas**: `.no-scrollbar` fija `width: 0px` en los cuatro contenedores desplazables (`#fullDocumentView`, `#sidebarList`, `#widgetChecklistView`, `#widgetTasksContainer`), impidiendo arrastrar una barra de desplazamiento en documentos extensos o listas largas.
    *   **Errores acumulados de edición, ventana y seguridad**:
        *   `insertChecklistItem`, `addTaskFromWidget` y `createNewDocument` ejecutan `document.execCommand('selectAll')`, seleccionando todo el editor al crear filas.
        *   `.comment-highlight` pierde su manejador de clic al recargar HTML desde `localStorage` (`apex_workspace_v4`).
        *   En modo Mini se ignoran `alwaysOnTop` y `widgetPosition` (`DOMContentLoaded` fuerza `isWidgetMode = true`, puede registrar dos veces `onMoved`, y `transitionWindowMode('mini')` siempre centra la ventana); además, en configuraciones multi-monitor con coordenadas negativas `isValidWidgetPos` falla y el modo Isla no suma el origen del monitor.
        *   En Rust (`src-tauri/src/lib.rs`), `configure_widget_window` aplica `WS_EX_TOOLWINDOW` al arrancar incluso si inicia en Estudio, y `tauri_plugin_single_instance` recentra la ventana o roba el foco sin distinguir modos ni un overlay activo.
        *   `Ctrl+B` y `Ctrl+N` figuran en tooltips sin listeners activos; `#winBtnMinimize` y `#winBtnMaximize` están duplicados en el DOM; `doc.content` y títulos/ítems de tareas se inyectan con `innerHTML` sin sanitizar bajo `csp: null` (incluyendo atributos `onclick="toggleCheck(this)"` persistidos).
2.  **Falta de interrupciones activas para rutinas por horario**:
    *   Las listas dentro de un documento requieren que el usuario mire Apex activamente; cuando trabaja en otra aplicación, un cambio de bloque horario (como empezar *Dibujo técnico* a las `13:00`) pasa inadvertido.
    *   Un aviso fullscreen sin protección se cierra por accidente con una sola pulsación si el usuario estaba escribiendo; por otro lado, mantener una segunda ventana WebView2 siempre activa desperdicia ~35–60 MB de RAM para usuarios sin rutinas programadas.

## Goals

*   **Estabilización de Apex (Fase 1)**:
    *   Dividir `src/index.html` en ES Modules nativos separados estrictamente en 4 capas (`UI -> Aplicación -> Dominio -> Infraestructura`), manteniendo los módulos de Dominio puros y testeables sin DOM.
    *   Entregar CRUD completo de `Proyectos` (crear, renombrar, eliminar preservando documentos bajo `Sin proyecto`) y reasignación desde el menú contextual del documento.
    *   Reemplazar `.no-scrollbar` por barras de desplazamiento visibles y arrastrables (`.apex-scrollbar`) en los cuatro contenedores desplazables.
    *   Corregir los defectos de selección `selectAll`, delegación de clics en `.comment-highlight` y `.checklist-row`, persistencia de `alwaysOnTop` y `widgetPosition` multi-monitor en Mini, offset de monitor en Isla, `WS_EX_TOOLWINDOW` / `single_instance` en Rust, atajos `Ctrl+B`/`Ctrl+N`, IDs únicos y sanitización HTML (`DOMParser`) con CSP `script-src 'self'`.
*   **Sección `Tareas` programables (Fase 2)**:
    *   Agregar una pestaña `Tareas` en `#leftSidebar` (claramente diferenciada de las tareas de checklist de documentos) para crear, editar, activar/desactivar, eliminar y probar rutinas con horario `HH:MM`, título, nota opcional y regla de repetición (`weekly` días `L–D` o `once` fecha única).
    *   Persistir rutinas y preferencias sonoras en `apex_workspace_v4` con migración aditiva compatible hacia atrás.
*   **Overlay fullscreen translúcido con audio y cierre sostenido (Fase 2)**:
    *   Pre-calentar la ventana `overlay` solo cuando haya al menos una rutina habilitada (o tras pulsar `Probar`), evitando consumo de RAM inactivo cuando no hay avisos configurados y evitando destello blanco al abrir.
    *   Al cumplirse el horario mientras Apex está activo (Estudio, Mini o Isla), mostrar el overlay sobre cualquier aplicación con vidrio claro esmerilado (~80–90% blanco + blur DWM cuando esté disponible), tinta `#0A0A0A`, coreografía de trazos de nube Apex + ondas + wordmark cinético + onda geométrica, y audio multicapa sintetizado con Web Audio API.
    *   Exigir pulsación sostenida de `Space` o `Enter` durante ~600 ms (barra de progreso visual) tras una guardia inicial de `400 ms` para cerrar el aviso, con detección de pérdida de foco (`blur` / UIPI) y botones `Silenciar sonido` y `Cerrar aviso`.

## Non-Goals

*   **Residencia en bandeja del sistema (system tray)**: el botón `×` cierra todo el proceso de Apex; las rutinas solo disparan mientras Apex esté ejecutándose en Estudio, Mini o Isla.
*   **Posponer (`Snooze` `+5/+10 min`)**: fuera de alcance para v1.
*   **Carga de archivos de audio externos (`.mp3`/`.wav`)**: el sonido del overlay se sintetiza localmente con Web Audio API.
*   **Eliminación de `'unsafe-inline'` en `style-src` mediante extracción total de Tailwind**: en esta iteración se mantiene `src/tailwind.js` bajo `script-src 'self'` y `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`.
*   **Sincronización en la nube o empaquetado de instalador NSIS**: fuera de alcance de esta iteración.

## Open Questions

None.

## Critical User Journeys (CUJs)

### CUJ 1: Gestionar proyectos y desplazarse por un documento largo

*   **Given**: Apex está en modo Estudio con un documento de más de 100 líneas y proyectos iniciales cargados en `apex_workspace_v4`.
*   **When**: El usuario abre la pestaña `Proyectos`, crea el proyecto `Facultad`, mueve un documento existente a `Facultad` desde el menú contextual, elimina un proyecto previo y arrastra la barra vertical de scroll del editor hasta el final del texto.
*   **Then**: `Facultad` y el cambio de asignación persisten tras reiniciar Apex; los documentos del proyecto eliminado pasan al grupo `Sin proyecto` sin pérdida de contenido; la barra `.apex-scrollbar` es visible y arrastrable en el editor, la barra lateral y la vista Mini.

### CUJ 2: Reemplazar una rutina previa y probar el aviso desde `Tareas`

*   **Given**: El usuario abre la pestaña `Tareas` en la barra lateral, donde existe la rutina `12:00 — Practicar guitarra`.
*   **When**: Desactiva `Practicar guitarra`, crea `13:00 — Dibujo técnico` (lunes a viernes) y pulsa `Probar`.
*   **Then**: `Practicar guitarra` queda inactiva; `Dibujo técnico` se guarda en `apex_workspace_v4` (activando el pre-calentado de `overlay` si estaba apagado); `Probar` abre la ventana `overlay` en pantalla completa en modo vista previa (sin marcar `lastTriggeredKey`), ejecutando la coreografía monocroma de Apex y la síntesis Web Audio API.

### CUJ 3: Disparo a las 13:00 y cierre protegido por pulsación sostenida (incluyendo caso UIPI)

*   **Given**: Apex está abierto en modo Isla y el usuario escribe en otro programa cuando el reloj llega a `13:00:00`.
*   **When**: El overlay aparece en primer plano. El usuario suelta o pulsa `Space` durante la guardia inicial (`400 ms`), luego mantiene presionado `Space` durante `600 ms` continuos (o si una ventana elevada bloqueó el foco por UIPI, sigue el aviso visible en el pie y hace clic en el overlay o en `Cerrar aviso`).
*   **Then**: Las teclas durante los primeros `400 ms` o con `repeat: true` previo no inician el cierre; al mantener `Space` con foco activo, la barra de progreso avanza suavemente de `0%` a `100%` en `600 ms` (reiniciándose si suelta antes o cambia de ventana); al completarse, el audio se desvanece, `overlay` se oculta y el foco regresa a la ventana previa sin alterar el modo Isla.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

La solución parte de tres decisiones estructurales: (1) modularizar `src/index.html` en ES Modules nativos sin bundler respetando la dependencia estricta en 4 capas (`Presentación -> Aplicación -> Dominio -> Infraestructura`), (2) mantener `src/tailwind.js` en Fase 1 bajo CSP `script-src 'self'` y sanitizador `DOMParser` por lista blanca, y (3) instanciar la ventana `overlay` de forma condicional mediante `WebviewWindowBuilder` solo cuando existan rutinas habilitadas o se pulse `Probar`.

### 1. Diagrama de Componentes y Flujo de Datos

```text
+---------------------------------------------------------------------------------------+
|                               Apex Desktop (Tauri v2)                                 |
|                                                                                       |
|  +-----------------------------------------------+   IPC (invoke)   +---------------+ |
|  | WebView "main" (src/index.html +              | ---------------> | Rust Core     | |
|  | src/styles/apex.css + src/js/main.js)         |                  | src-tauri/src | |
|  |                                               |                  | /lib.rs       | |
|  | [1. Presentación / UI]                        |                  |               | |
|  |  - sidebar.js (Docs, Proy., Tareas, Archiv.)  |                  | Commands:     | |
|  |  - editor.js (checklist/comments/paste)       |                  | - sync_overl. | |
|  |  - modals.js (Ajustes/Confirm/Rutinas/Proy.)  |                  |   _prewarm    | |
|  |       |                                       |                  | - show_routi. | |
|  |       v                                       |                  |   _overlay    | |
|  | [2. Aplicación / Estado]                      |                  | - hide_routi. | |
|  |  - state.js (estado + callbacks/suscripción)  |                  |   _overlay    | |
|  |  - window-modes.js (studio/mini/island + pos) |                  | - overlay_    | |
|  |       |                                       |                  |   ready       | |
|  |       v                                       |                  | - set_widget_ | |
|  | [3. Dominio / Servicios (puros, sin DOM/IPC)] |                  |   toolwindow  | |
|  |  - sanitizer.js (DOMParser whitelist)         |                  |               | |
|  |  - projects.js (CRUD proyectos + reasign.)    |                  | Win32 FFI:    | |
|  |  - routines.js (CRUD rutinas + validación)    |                  | - set_toolwin | |
|  |  - scheduler.js (tick 1s + delta pared + FIFO)|                  | - present_top.| |
|  |       |                                       |                  | - apply_dwm_b.| |
|  |       v                                       |                  | - restore_fg  | |
|  | [4. Infraestructura / Persistencia]           |                  +-------+-------+ |
|  |  - storage.js (localStorage apex_workspace_v4)|                          |         |
|  |  - tauri-bridge.js (Window/Overlay/Monitors)  |                          | emit    |
|  +-----------------------------------------------+                          | event   |
|                                                                             v         |
|                                                +------------------------------------+ |
|                                                | WebView "overlay" (pre-calentada   | |
|                                                | condicional via WebviewWindowBldr) | |
|                                                | (src/overlay.html + overlay.css)   | |
|                                                |  - dismiss-fsm.js (Dominio puro)   | |
|                                                |  - overlay-audio.js (Web Audio)    | |
|                                                |  - overlay.js (coreografía + rAF)  | |
|                                                +------------------------------------+ |
+---------------------------------------------------------------------------------------+
```

### 2. Arquitectura Nativa Tauri v2 (`src-tauri/`)

*   **Configuración y CSP (`src-tauri/tauri.conf.json`)**:
    *   Se mantiene únicamente la ventana `"main"` en `app.windows`, agregando `"additionalBrowserArgs": "--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding"`.
    *   Se reemplaza `"csp": null` por `"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'self'"`.
*   **Pre-calentado condicional y paridad WebView2 (`src-tauri/src/lib.rs`)**:
    *   Una constante única `SHARED_BROWSER_ARGS` garantiza que `"main"` (`tauri.conf.json`) y `"overlay"` (`WebviewWindowBuilder::new(...).additional_browser_args(SHARED_BROWSER_ARGS)`) compartan exactamente los mismos argumentos para evitar `HRESULT 0x8007139F` en el `CoreWebView2Environment` compartido.
    *   `OverlayState` (gestionado por Tauri) guarda `overlay_ready: bool`, `pending_payload: Option<RoutineOverlayPayload>`, `generation_id: u64`, `overlay_visible: bool`, `is_exiting: bool` y `prev_fg_hwnd: Option<isize>`.
    *   `sync_overlay_prewarm(app, enabled)`: si `enabled == true` y `"overlay"` no existe, la construye oculta (`visible(false)`, `transparent(true)`, `decorations(false)`, `shadow(false)`, `always_on_top(true)`, `skip_taskbar(true)`, `resizable(false)`). Si `enabled == false` y `"overlay"` existe oculta (`!overlay_visible`), la destruye y reinicia `overlay_ready = false` para liberar memoria en reposo.
*   **Comandos IPC y helpers Win32 (`src-tauri/src/lib.rs`)**:
    *   `overlay_ready(app)`: invocado por `overlay.js` tras registrar listeners; marca `overlay_ready = true` y entrega `pending_payload` si existe.
    *   `show_routine_overlay(app, payload)`: asegura la existencia de `"overlay"`, incrementa `generation_id`, captura `prev_fg_hwnd = GetForegroundWindow()`, resuelve el monitor actual de `"main"` (o primario), posiciona/redimensiona `"overlay"` en coordenadas físicas antes de mostrar (`WM_DPICHANGED`-safe), aplica `apply_dwm_backdrop(hwnd)` (Win11 22621+ `DWMWA_SYSTEMBACKDROP_TYPE`, ignorando fallo en Win10), muestra con `present_topmost_overlay(hwnd)` (mantiene `HWND_TOPMOST`, sin `SW_RESTORE` ni `HWND_NOTOPMOST`), y emite `routine:trigger` con `generationId` (o lo guarda en `pending_payload` si aún no completó `overlay_ready`).
    *   `hide_routine_overlay(app, generation_id)`: ignora llamadas de generaciones viejas, oculta `"overlay"` (`hide()`, conservando el WebView2 caliente si quedan rutinas activas), restaura foco a `prev_fg_hwnd` solo si `IsWindow(hwnd) != 0`, y emite `routine:dismissed` hacia `"main"`.
    *   `set_widget_toolwindow(window, is_toolwindow)`: aplica o retira `WS_EX_TOOLWINDOW` / `WS_EX_APPWINDOW` dinámicamente al cambiar entre Estudio (`false`, visible en `Alt+Tab`) y Mini/Isla (`true`).
    *   **Cierre e instancia única**: `CloseRequested` en `"overlay"` llama a `api.prevent_close()` salvo `is_exiting == true`; `CloseRequested` en `"main"` fija `is_exiting = true` y ejecuta `app.exit(0)`. `tauri_plugin_single_instance` omite `center()` y `force_foreground_window` sobre `"main"` si `overlay_visible == true` o si `"main"` está en Mini/Isla.
*   **Capabilities mínimas**:
    *   `src-tauri/capabilities/default.json` añade `"core:window:allow-available-monitors"`.
    *   `src-tauri/capabilities/overlay.json` limita `"windows": ["overlay"]` a `"core:event:allow-listen"` y `"core:event:allow-unlisten"` (sin `core:window:allow-hide`, `set-focus` ni `autostart`).

### 3. Modelo de Datos y Migración Compatible (`src/js/storage.js` + `src/js/state.js`)

Se preserva la clave `apex_workspace_v4` en `localStorage` con migración aditiva e idempotente dentro de `try/catch`:

*   **Nuevos campos en `state`**: `routines: Routine[]` (`[]`), `activeProjectId: string | null` (`null`), `settings.overlaySoundEnabled: boolean` (`true`), `settings.overlayVolume: number` (`0.7`). Se elimina el booleano redundante `isWidgetMode` (derivado siempre de `windowMode === 'mini'`), y `activeTab` admite `'docs' | 'projects' | 'tasks' | 'archived'`.
*   **Esquema `Routine`**: `{ id: string, title: string, note: string, time: "HH:MM", schedule: { kind: "weekly", days: number[] } | { kind: "once", date: "YYYY-MM-DD" }, enabled: boolean, lastTriggeredKey: string | null, createdAt: string }`.
*   **Invariantes de horario**: `title.trim().length > 0`, `HH:MM` válido (`00:00–23:59`), `days.length >= 1` en `weekly`, fecha no pasada al crear `once`, reinicio `lastTriggeredKey = null` al editar hora/programación, y formato `lastTriggeredKey = "YYYY-MM-DDTHH:MM±HH:MM"` con offset UTC local para cambios DST.

### 4. Estabilización de Fase 1 (ES Modules en 4 Capas)

*   **Infraestructura (`storage.js`, `tauri-bridge.js`)**: encapsula `localStorage` (`apex_workspace_v4`) con respaldo en memoria ante fallo de cuota/JSON, e IPC Tauri (`window`, `availableMonitors`, `syncOverlayPrewarm`, `showRoutineOverlay`, `hideRoutineOverlay`, `setWidgetToolwindow`, `routine:dismissed`) con degradación a preview HTTP local.
*   **Dominio puro (`sanitizer.js`, `projects.js`, `routines.js`, `scheduler.js`, `dismiss-fsm.js`)**: sin imports de DOM, `storage.js` ni `tauri-bridge.js`.
    *   `sanitizer.js`: parsea HTML con `DOMParser`, elimina `<script>`, `<style>`, `<iframe>`, atributos `on*` (incluyendo `onclick="toggleCheck(this)"` heredados) y esquemas inseguros, conservando exactamente `H1-H3, P, DIV, SPAN, BUTTON, B, STRONG, I, EM, U, UL, OL, LI, BLOCKQUOTE, HR, BR, SVG, POLYLINE` y los atributos necesarios para checklist/comentarios (`class`, `data-comment-id`, `contenteditable="false"`, atributos de trazo SVG).
    *   `projects.js`: funciones puras para crear, renombrar, eliminar proyecto (reasigna documentos a `projectId: null` para agruparlos bajo `Sin proyecto`) y mover documento a proyecto.
*   **Aplicación (`state.js`, `window-modes.js`)**:
    *   Corrige la doble inicialización en `DOMContentLoaded` (guardia idempotente para `onMoved`), respeta el `windowMode` persistido, ignora eventos `onMoved` durante transiciones, valida `widgetPosition` contra los rectángulos físicos de `availableMonitors()` (soportando coordenadas negativas), aplica `state.settings.alwaysOnTop` también en modo Mini, suma `monitor.position` al posicionar Isla, sincroniza `set_widget_toolwindow`, y elimina `_legacyApplyWidgetModeUI`.
*   **Presentación (`sidebar.js`, `editor.js`, `modals.js`, `main.js`, `styles/apex.css`)**:
    *   Reemplaza los ~40 `onclick` inline por `data-action` / `data-window-action` delegados en `main.js` y elimina IDs duplicados (`#winBtnMinimize`, `#winBtnMaximize`).
    *   `sidebar.js` escapa todos los textos con `escapeHtml`, ajusta las 4 pestañas (`Docs`, `Proy.`, `Tareas`, icono `Archivados`) dentro de los `232px` útiles de `#leftSidebar`, muestra `"Rutinas programadas · Avisos a horario"` en `Tareas`, y añade menú `Mover a proyecto`.
    *   `editor.js` delega clics de `.comment-highlight[data-comment-id]` y `.checklist-row button` sobre `#docEditorBody`, sanitiza en carga y evento `paste`, y sustituye `document.execCommand('selectAll')` por un helper acotado `selectNodeContents(el)`.
    *   `main.js` enlaza `Ctrl+B` (solo fuera de `#docEditorBody`) y `Ctrl+N` (solo sin modales abiertos).
    *   `styles/apex.css` reemplaza `.no-scrollbar` por `.apex-scrollbar` (`6px` visible y arrastrable) en `#fullDocumentView`, `#sidebarList`, `#widgetChecklistView` y `#widgetTasksContainer`, y habilita `user-select: text` en `input, textarea`.

### 5. Scheduler de Rutinas (`src/js/scheduler.js`)

*   Tick cada `1000 ms` + listener `visibilitychange` midiendo delta de tiempo de pared (`nowWall - lastTickWall`, evitando depender de `performance.now()` durante Modern Standby en Windows).
*   Regla única de salto por suspensión: si `nowWall - lastTickWall > 120_000`, omite los avisos vencidos hasta la próxima ocurrencia y desactiva rutinas `once` ya pasadas; si es `<= 120_000`, evalúa el minuto actual y el inmediato anterior (cubriendo throttling breve de timer).
*   Pre-marca `lastTriggeredKey` al crear/habilitar si coincide con el minuto en curso para evitar disparo instantáneo al guardar; mantiene cola FIFO `pendingOverlayQueue` purgando entradas deshabilitadas/borradas antes de presentarlas, con timeout defensivo ante error IPC.

### 6. Coreografía del Overlay y FSM Hold-to-Dismiss (`src/overlay.html`, `src/js/overlay.js`, `src/js/dismiss-fsm.js`, `src/styles/overlay.css`)

*   **Render sin destello**: `overlay.html` inicia con `opacity: 0` (`body:not(.overlay-active)`), carga únicamente `styles/overlay.css` (sin `tailwind.js`), y activa `body.overlay-active` dentro de `requestAnimationFrame` al recibir `routine:trigger`. Usa scrim claro `rgba(255, 255, 255, 0.88)` + blur DWM de Windows + tinta `#0A0A0A` + fuente `Inter`.
*   **Coreografía monocroma adaptada de HuelliCam**:
    1. *Header*: pill superior con punto pulsante `#0A0A0A` + etiqueta de rutina, y reloj circular SVG con `scheduledTime` (`13:00`).
    2. *Emblema Apex*: nube vectorial de `src/app-icon.svg` descompuesta en trazos con entrada `draw` + `pop`, latido rítmico (`2.4 s`) y 3 ondas concéntricas expansivas.
    3. *Wordmark y nota*: título de la rutina letra por letra con entrada escalonada, chispas SVG y ola periódica (`6.4 s`); debajo aparece `Routine.note` si existe.
    4. *Estado y señal*: línea de estado deslizante con puntos animados y curva geométrica SVG tipo ECG recorrida por cabeza + halo vía `rAF`.
    5. *Pie y progreso*: barra de progreso de cierre (`0–100%`), indicación contextual (`"Mantén Espacio o Enter para cerrar"` o `"Haz clic en el aviso o pulsa 'Cerrar aviso'"` cuando `!document.hasFocus()`), botón `Silenciar sonido` y botón `Cerrar aviso` (ambos con `tabindex="-1"`).
*   **Máquina de estados Hold-to-Dismiss (`src/js/dismiss-fsm.js`)**:
    *   `hidden -> arming (400 ms, ignora todo teclado) -> active -> holding (solo con keydown !e.repeat, código Space o Enter y focused === true) -> dismissing (al alcanzar 600 ms en rAF)`.
    *   Ignora eventos `e.repeat === true` una vez dentro de `holding` para evitar saltos por tasa de repetición del SO.
    *   Reinicia inmediatamente `holding -> active` (progreso `0`) ante `keyup` del código sostenido, cualquier otra tecla, `window.blur` o `visibilitychange === 'hidden'`.

### 7. Sintetizador de Audio (`src/js/overlay-audio.js`)

*   Web Audio API puro (`AudioContext`): cama armónica de dos osciladores (`110 Hz` + `164.81 Hz`), filtro pasa-bajos con barrido progresivo (`280 Hz -> 850 Hz`), arpegio cristalino de entrada con `DelayNode` corto y pulso sincronizado al latido visual.
*   Envuelve `audioCtx.resume()` en `Promise.race` con timeout de `400 ms` dentro de `try/catch` para no bloquear el overlay tras cambios de dispositivo de audio al despertar de suspensión.
*   En `stopOverlayAudio`, fija `Math.max(currentGain, 0.0001)` antes del fade-out exponencial y libera osciladores/contexto en `try/finally` antes de invocar `hide_routine_overlay`.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Descarte del overlay con una sola pulsación o doble pulsación de `Space`/`Enter`

*   **Pros**: Un toque ofrece cierre inmediato; la doble pulsación elimina el timer continuo de barra de progreso y posibles edge cases de `keyup`.
*   **Cons**: Una sola pulsación cierra el aviso por error si el usuario está escribiendo en otra aplicación en el instante del disparo; la doble pulsación puede fallar o confundir si el usuario pulsa rápido sin leer el indicador `1/2`.
*   **Reason for Rejection**: Rejected by author: se priorizó la pulsación sostenida (~600 ms tras 400 ms de guardia) con barra de progreso continua y guardias explícitas contra `e.repeat`, `blur` y bloqueo de foco UIPI.

### Alternative B: Pre-calentar `overlay` siempre en `tauri.conf.json` o reutilizar `main` redimensionándolo

*   **Pros**: Declarar `overlay` fijo en `tauri.conf.json` evita `WebviewWindowBuilder` en Rust; reutilizar `main` elimina un segundo proceso WebView2 e IPC entre ventanas.
*   **Cons**: Escalar `main` transparente desde `145×38` (Isla) o `390×470` (Mini) a pantalla completa genera parpadeo y altera la posición/selección del editor; mantener `overlay` siempre vivo consume ~35–60 MB de RAM constantes aunque no haya ninguna rutina habilitada.
*   **Reason for Rejection**: Rejected by author: el pre-calentado condicional por comando (`sync_overlay_prewarm`) conserva apertura en caliente cuando hay rutinas activas y cuesta 0 MB adicionales para usuarios que solo usan notas.

### Alternative C: Extraer todas las clases de `src/tailwind.js` a CSS estático ahora

*   **Pros**: Permite CSP estricta con `style-src 'self'` (sin `'unsafe-inline'`), elimina 407 KB de compilador JIT en runtime y acelera la carga inicial.
*   **Cons**: Obliga a auditar y reescribir manualmente decenas de utilidades dinámicas en la vista Estudio, Mini, Isla, modales y menús durante Fase 1, aumentando el riesgo de regresiones visuales.
*   **Reason for Rejection**: Rejected by author: se optó por mantener `src/tailwind.js` en Fase 1 cerrando ejecución de scripts (`script-src 'self'`) y sanitizando HTML con `DOMParser`, dejando la extracción a CSS estático para una iteración posterior.

### Alternative D: Mantener `src/index.html` monolítico con parches puntuales

*   **Pros**: Menor volumen de archivos modificados al conservar los ~40 manejadores `onclick` inline existentes.
*   **Cons**: Superaría las 2.000 líneas mezclando DOM, estado, dominio e IPC, impediría fijar `script-src 'self'` sin scripts inline y violaría la separación en 4 capas definida en `.agents/AGENTS.md`.
*   **Reason for Rejection**: Rejected by author: la división en ES Modules nativos (sin bundler) permite aislar el dominio puro para pruebas unitarias, retirar `onclick` inline y endurecer la CSP.

### Alternative E: Scheduler de rutinas en hilo nativo de Rust (`src-tauri/src/lib.rs`)

*   **Pros**: Evalúa horarios en un hilo del sistema operativo inmune al throttling de timers JS cuando `main` está minimizado u oculto.
*   **Cons**: Duplica el esquema de rutinas (`weekly`/`once` y zona horaria local) en Rust, exige sumar crates de fecha/hora en `Cargo.toml` y mantener sincronización bidireccional tras cada edición.
*   **Reason for Rejection**: Rejected by author: mantener las reglas en JS puro (`scheduler.js`) evita duplicar lógica de calendario; el throttling se mitiga mediante `SHARED_BROWSER_ARGS` y la ventana de evaluación de `<= 120 s` de tiempo de pared.

### Alternative F: Residencia en bandeja del sistema (system tray) al cerrar con `×`

*   **Pros**: Permite que las rutinas disparen aunque el usuario cierre la ventana con `×`.
*   **Cons**: Introduce gestión de `tray-icon` y menú contextual nativo en Rust e intercepta el cierre esperado del proceso.
*   **Reason for Rejection**: Rejected by author: el Modo Isla cubre el uso residente durante la jornada; `×` debe finalizar el proceso completo de forma predecible.

### Alternative G: Carga de archivos de audio externos (`.mp3` / `.wav`)

*   **Pros**: Permite importar pistas grabadas o personalizar el sonido desde disco.
*   **Cons**: Suma peso al bundle, manejo de rutas/permisos de lectura y fallos de decodificación o corte en bucle.
*   **Reason for Rejection**: Rejected by author: la síntesis multicapa con Web Audio API funciona sin assets externos y permite fade-out controlado y sincronía directa con el latido visual.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Performance & Latency**:
    *   *Memoria*: cuando no hay rutinas habilitadas (`sync_overlay_prewarm(false)`), la huella de memoria adicional es `0 MB`. Con al menos una rutina habilitada, la ventana `overlay` pre-calentada suma ~35–60 MB de working set WebView2; mientras `dismissState === 'hidden'`, no debe haber `requestAnimationFrame`, osciladores `AudioContext` ni animaciones CSS activas (`body:not(.overlay-active)`).
    *   *Latencia de apertura*: objetivo `< 100 ms` desde `routine:trigger` hasta el primer frame visible en caliente en Windows, iniciando con `opacity: 0` hasta completar geometría física + `rAF`.
    *   *Limpieza*: cada cierre cancela `rAF`, timers y nodos `AudioContext` antes de invocar `hide_routine_overlay`.
*   **Security & Privacy**:
    *   *CSP y sanitización DOM*: `script-src 'self'` sin scripts ni atributos `on*` inline; sanitización `DOMParser` por lista blanca en carga y pegado; `escapeHtml` / `textContent` para todo texto plano; `overlay.json` restringido solo a `core:event:allow-listen`, `core:event:allow-unlisten` y comandos propios (`overlay_ready`, `hide_routine_overlay`).
    *   *Privacidad*: persistencia estrictamente local en `localStorage` (`apex_workspace_v4`); sin telemetría ni red saliente salvo la carga opcional de Google Fonts `Inter` con fallback `system-ui`.
*   **Rollout & Rollback**:
    *   *Migración compatible*: los campos añadidos en `apex_workspace_v4` (`routines`, `activeProjectId`, `settings.overlaySoundEnabled`, `settings.overlayVolume`) son aditivos y conservan `documents`, `projects` y ajustes previos.
    *   *Rollback*: revertir el cambio no corrompe los documentos ni proyectos existentes en `apex_workspace_v4`.

--------------------------------------------------------------------------------

### Additional Resources

*   [Especificación actual de Apex](../../.agents/specs.md)
*   [Contrato operativo del repositorio](../../.agents/AGENTS.md)
*   [Brief de ideación de esta iteración](../../concepts_brief.md)
*   [Vector base del emblema de Apex](../../src/app-icon.svg)
*   [Prototipo de referencia HuelliCam](file:///C:/Users/usuario/Downloads/HuelliCam%20%C2%B7%20Buscando%20veterinario.html)

### Future Improvements

*   **Extracción a CSS estático**: migrar utilidades de `src/tailwind.js` a `src/styles/apex.css` para retirar `'unsafe-inline'` de `style-src` y ahorrar 407 KB de JS.
*   **Posponer (`Snooze` `+5 min` / `+10 min`)**: botón secundario en el overlay para reprogramar una instancia temporal sin modificar la rutina base.
*   **Soporte multi-monitor simultáneo**: instanciar una ventana `overlay` por cada monitor activo respetando escalas DPI heterogéneas.
*   **Despertador de timestamp único en Rust**: si Windows EcoQoS llegara a suspender timers de `main` pese a `SHARED_BROWSER_ARGS`, esperar solo el próximo `epoch_ms` en Rust manteniendo las reglas de calendario en JS.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

La implementación se ejecuta en orden de dependencias: primero el host nativo (`src-tauri/`) con sus capabilities y comandos IPC, luego los módulos de Infraestructura/Dominio/Aplicación/Presentación en `src/` (Fase 1 + Fase 2), y finalmente las pruebas unitarias y la actualización de especificaciones/contratos. Se conservan sin eliminar archivos heredados no cargados como `src/styles.css` y `src/main.js` (aunque `src/js/main.js` será el nuevo entry point bajo `src/js/`) para respetar las compuertas de `.agents/AGENTS.md`.

### Target Files to Create/Modify

#### 1. `src-tauri/tauri.conf.json` (Modify)

*   **Type / Scope**: Tauri v2 App Configuration
*   **Proposed Changes**: Mantener únicamente la ventana `"main"` en `app.windows`, agregando `"additionalBrowserArgs": "--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding"`. Reemplazar `"csp": null` por `"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'self'"`.
*   **Rationale**: Habilita Web Audio sin gesto previo, reduce throttling de timers cuando `main` está en Mini/Isla y bloquea ejecución de JS inline manteniendo `src/tailwind.js`.

#### 2. `src-tauri/capabilities/default.json` (Modify)

*   **Type / Scope**: Tauri v2 Security Capability (`main`)
*   **Proposed Changes**: Añadir `"core:window:allow-available-monitors"` a `permissions` para `"windows": ["main"]` (manteniendo `core:default`, que incluye escucha/emisión de eventos).
*   **Rationale**: Permite validar `widgetPosition` contra las coordenadas físicas de todos los monitores conectados sin errores de ACL.

#### 3. `src-tauri/capabilities/overlay.json` (Create)

*   **Type / Scope**: Tauri v2 Security Capability (`overlay`)
*   **Proposed Changes**: Crear capability exclusiva para `"windows": ["overlay"]` con `"core:event:allow-listen"` y `"core:event:allow-unlisten"` (sin `core:window:allow-hide`, `allow-set-focus` ni `autostart`).
*   **Rationale**: Aplica principio de mínimo privilegio para la ventana `overlay`, que solo escucha eventos de trigger y llama comandos IPC propios (`overlay_ready`, `hide_routine_overlay`).

#### 4. `src-tauri/src/lib.rs` (Modify)

*   **Type / Scope**: Rust Native Core, IPC Commands & Win32 FFI
*   **Proposed Changes**:
    *   Definir constante `SHARED_BROWSER_ARGS` idéntica a `tauri.conf.json`, struct `RoutineOverlayPayload` (`#[serde(rename_all = "camelCase")]`: `id`, `title`, `note`, `scheduledTime`, `firedAt`, `soundEnabled`, `volume`, `isPreview`) y `OverlayState` (`overlay_ready`, `pending_payload`, `generation_id`, `overlay_visible`, `is_exiting`, `prev_fg_hwnd`).
    *   Implementar `sync_overlay_prewarm(app, enabled)`: construye `"overlay"` oculta con `WebviewWindowBuilder` y `SHARED_BROWSER_ARGS` si `enabled == true` y no existe; si `enabled == false` y existe oculta (`!overlay_visible`), la cierra y reinicia `overlay_ready`.
    *   Implementar `overlay_ready(app)`, `show_routine_overlay(app, payload)` (resuelve monitor de `"main"`, aplica tamaño/posición física, `apply_dwm_backdrop`, `present_topmost_overlay`, emite `routine:trigger` con `generationId` o encola en `pending_payload`), `hide_routine_overlay(app, generation_id)` (verifica generación, oculta, restaura `prev_fg_hwnd` si `IsWindow != 0` y emite `routine:dismissed` hacia `"main"`), y `set_widget_toolwindow(window, is_toolwindow)` para alternar `WS_EX_TOOLWINDOW` / `WS_EX_APPWINDOW`.
    *   En `CloseRequested`: prevenir cierre de `"overlay"` salvo `is_exiting == true`; en `"main"` fijar `is_exiting = true` y llamar `app.exit(0)`. En `tauri_plugin_single_instance`: no ejecutar `center()` ni robar foco si `overlay_visible == true` o si `"main"` está en Mini/Isla.
*   **Rationale**: Soporta pre-calentado condicional libre de `HRESULT 0x8007139F`, foco/UIPI seguro en Windows, `Alt+Tab` correcto en Estudio y cierre limpio de procesos.

#### 5. `src/styles/apex.css` (Create)

*   **Type / Scope**: Presentation Layer — Main Stylesheet
*   **Proposed Changes**: Extraer el bloque `<style>` de `src/index.html`, reemplazar `.no-scrollbar` por `.apex-scrollbar` (`6px` visible y arrastrable), añadir `input, textarea` al selector `user-select: text`, y definir estilos de la pestaña `Tareas`, chips de días `L–D` y submenú `Mover a proyecto`.
*   **Rationale**: Resuelve las barras de scroll ocultas, habilita escritura/selección en inputs modales y desacopla CSS del HTML.

#### 6. `src/styles/overlay.css` (Create)

*   **Type / Scope**: Presentation Layer — Overlay Stylesheet
*   **Proposed Changes**: Ocultar contenido con `opacity: 0` bajo `body:not(.overlay-active)`, aplicar scrim claro `rgba(255, 255, 255, 0.88)` + tinta `#0A0A0A` + `Inter`, portar keyframes de `HuelliCam · Buscando veterinario.html` (`apex-wait-*`), estilizar barra de progreso de `Hold-to-Dismiss` (0–100%), aviso de foco UIPI y `@media (prefers-reduced-motion: reduce)`.
*   **Rationale**: Evita destello blanco inicial, asegura legibilidad incluso sin blur DWM (Windows 10) y reproduce la coreografía monocroma de Apex.

#### 7. `src/js/storage.js` (Create)

*   **Type / Scope**: Infrastructure Layer — Local Persistence (ES Module)
*   **Proposed Changes**: Exportar `STORAGE_KEY` (`'apex_workspace_v4'`), `loadState(defaults)` con migración aditiva e idempotente (`routines`, `activeProjectId`, `overlaySoundEnabled`, `overlayVolume`) envuelta en `try/catch` con respaldo en memoria, `saveState(state)` y `escapeHtml(text)`.
*   **Rationale**: Mantiene retrocompatibilidad con datos previos en `localStorage` y previene XSS por interpolación de texto.

#### 8. `src/js/tauri-bridge.js` (Create)

*   **Type / Scope**: Infrastructure Layer — Tauri IPC Bridge (ES Module)
*   **Proposed Changes**: Encapsular `isTauriEnv()`, `getAvailableMonitors()`, `applyWindowGeometry()`, `setAlwaysOnTop()`, `setWidgetToolwindow()`, `bindWindowMoved()`, `syncOverlayPrewarm()`, `invokeShowOverlay()`, `invokeHideOverlay()`, `invokeOverlayReady()`, `listenRoutineTrigger()` y `listenRoutineDismissed()`, con fallback para preview HTTP local en navegador.
*   **Rationale**: Aísla `window.__TAURI__` en un único módulo de infraestructura.

#### 9. `src/js/sanitizer.js` (Create)

*   **Type / Scope**: Domain Layer — Pure HTML Whitelist Sanitizer (ES Module)
*   **Proposed Changes**: Exportar `sanitizeDocumentHtml(html, docParser)` que limpia `<script>`, `<style>`, `<iframe>`, `<object>`, atributos `on*` (incluyendo `onclick="toggleCheck(this)"` legados) y URLs `javascript:`, preservando `H1-H3, P, DIV, SPAN, BUTTON, B, STRONG, I, EM, U, UL, OL, LI, BLOCKQUOTE, HR, BR, SVG, POLYLINE`, `class`, `data-comment-id`, `contenteditable="false"` y atributos geométricos SVG.
*   **Rationale**: Elimina vectores XSS al hidratar `doc.content` y al pegar texto enriquecido sin romper el estado ni el diseño de checklists y comentarios.

#### 10. `src/js/projects.js` (Create)

*   **Type / Scope**: Domain Layer — Projects Service (ES Module, puro)
*   **Proposed Changes**: Exportar funciones puras `createProject(state, name)`, `renameProject(state, projectId, newName)`, `deleteProject(state, projectId)` (reasigna documentos a `projectId: null` para agruparlos bajo `Sin proyecto`), `moveDocumentToProject(state, docId, projectId)` y `toggleProjectOpen(state, projectId)`.
*   **Rationale**: Habilita gestión completa de proyectos sin perder documentos y testeable en `node --test`.

#### 11. `src/js/routines.js` (Create)

*   **Type / Scope**: Domain Layer — Scheduled Routines Service (ES Module, puro)
*   **Proposed Changes**: Exportar `createRoutine(state, input)`, `updateRoutine(state, id, patch)`, `deleteRoutine(state, id)`, `toggleRoutineEnabled(state, id)`, `validateRoutineInput(input)` (`HH:MM`, `days.length >= 1` en `weekly`, fecha no pasada en `once`), `formatScheduleSummary(schedule)` y `hasEnabledRoutines(state)`.
*   **Rationale**: Encapsula reglas de dominio y validación de rutinas sin depender del DOM.

#### 12. `src/js/scheduler.js` (Create)

*   **Type / Scope**: Domain Layer — Clock Evaluator & Queue Coordinator (ES Module, puro)
*   **Proposed Changes**: Exportar `evaluateRoutinesTick({ routines, nowWall, lastTickWall })` (salto por suspensión `> 120_000 ms`, evaluación normal `<= 120_000 ms`, `lastTriggeredKey = "YYYY-MM-DDTHH:MM±HH:MM"`, desactivación automática de `once`), `premarkRoutineIfCurrentMinute(routine, nowWall)` y coordinador `createScheduler(...)` con cola FIFO `pendingOverlayQueue`, purga de rutinas deshabilitadas/borradas en espera y watchdog de `2 s` ante error IPC.
*   **Rationale**: Garantiza disparos puntuales e idempotentes ante throttling, cambios DST y suspensión del equipo.

#### 13. `src/js/dismiss-fsm.js` (Create)

*   **Type / Scope**: Domain Layer — Hold-to-Dismiss FSM (ES Module, puro)
*   **Proposed Changes**: Exportar `createDismissFsm({ armingMs: 400, holdMs: 600 })` con transiciones puras `trigger() -> arming`, `tick(nowMs) -> active | holding | dismissing`, `onKeyDown({ code, repeat, focused, nowMs })` (solo entra a `holding` desde `active` con `!repeat && focused` para `Space`/`Enter`), `onKeyUp({ code })`, `onFocusLost()` y `getProgress(nowMs)` (`0..1`).
*   **Rationale**: Aísla la máquina de estados de pulsación sostenida para probar por unidad todas las guardias de teclado, repetición, `blur` y UIPI.

#### 14. `src/js/state.js` (Create)

*   **Type / Scope**: Application Layer — Central State Store (ES Module)
*   **Proposed Changes**: Mantener el objeto `state` reactivo, el helper `isMiniMode()` (`windowMode === 'mini'`), `getActiveDoc()`, `formatCreationDate()` y `getUniqueDocumentTitle()`, notificando suscripciones sin tocar el DOM directamente.
*   **Rationale**: Centraliza la única fuente de verdad entre Dominio, Presentación e Infraestructura.

#### 15. `src/js/window-modes.js` (Create)

*   **Type / Scope**: Application Layer — Window Mode Controller (ES Module)
*   **Proposed Changes**: Portar `transitionWindowMode(targetMode)` eliminando `_legacyApplyWidgetModeUI`; corregir doble inicialización en `DOMContentLoaded` (registro único de `onMoved` con guardia durante transiciones), validar `widgetPosition` contra `availableMonitors()` físicos (soportando coordenadas negativas), aplicar `alwaysOnTop` en Mini, sumar `monitor.position` en Isla, y sincronizar `setWidgetToolwindow` según el modo.
*   **Rationale**: Repara los defectos de posicionamiento multi-monitor, fijado y `Alt+Tab` entre Estudio, Mini e Isla.

#### 16. `src/js/sidebar.js` (Create)

*   **Type / Scope**: Presentation Layer — Sidebar, Projects & Tasks Views (ES Module)
*   **Proposed Changes**: Renderizar con `escapeHtml` las 4 pestañas compactas (`Docs`, `Proy.`, `Tareas`, icono `Archivados`). En `Proyectos`: `+ Nuevo proyecto`, renombrar/borrar, grupo `Sin proyecto` y submenú `Mover a proyecto`. En `Tareas`: subtítulo `"Rutinas programadas · Avisos a horario"`, listado de rutinas con horario, días, switch activar/desactivar, `Probar`, editar, borrar y `+ Nueva rutina`.
*   **Rationale**: Entrega la UI de Proyectos y Tareas dentro de los `232px` útiles de `#leftSidebar`.

#### 17. `src/js/editor.js` (Create)

*   **Type / Scope**: Presentation Layer — Document Editor, Checklist & Comments (ES Module)
*   **Proposed Changes**: Cargar y guardar documentos pasando por `sanitizeDocumentHtml`, delegar clics de `.comment-highlight[data-comment-id]` y `.checklist-row button` sobre `#docEditorBody`, sanitizar pegado (`paste`), reemplazar `document.execCommand('selectAll')` por `selectNodeContents(el)`, y escapar textos en `renderWidgetChecklist`.
*   **Rationale**: Corrige la selección accidental del documento, la pérdida de clics en comentarios tras recargar y los vectores XSS en edición.

#### 18. `src/js/modals.js` (Create)

*   **Type / Scope**: Presentation Layer — Modals & Browser Overlay Preview (ES Module)
*   **Proposed Changes**: Gestionar `#settingsModal` (agregando `Sonido en avisos` y slider de volumen), `#confirmDeleteModal`, modal de rutina (`title`, `note`, `time`, `weekly L–D` / `once`), modal de proyecto y overlay embebido para vista previa fuera de Tauri.
*   **Rationale**: Separa todos los diálogos del editor y permite probar rutinas sin Tauri.

#### 19. `src/js/main.js` (Create)

*   **Type / Scope**: Presentation Layer — Main Entry Point (ES Module)
*   **Proposed Changes**: Inicializar `loadState()`, hidratar vistas y `syncOverlayPrewarm(hasEnabledRoutines(state))`, registrar delegación global de `data-action`/`data-window-action`, vincular `Ctrl+B` (fuera de `#docEditorBody`) y `Ctrl+N` (sin modales abiertos), suscribir `routine:dismissed` y arrancar `scheduler.js`.
*   **Rationale**: Orquesta el ciclo de vida completo de `"main"` sin scripts ni manejadores inline.

#### 20. `src/index.html` (Modify)

*   **Type / Scope**: Presentation Layer — Main Window HTML Shell
*   **Proposed Changes**: Retirar `<style>` y `<script>` inline, enlazar `styles/apex.css` y `<script type="module" src="js/main.js">`, cambiar `.no-scrollbar` por `.apex-scrollbar` en `#sidebarList`, `#fullDocumentView`, `#widgetChecklistView` y `#widgetTasksContainer`, reemplazar `#winBtnMinimize`/`#winBtnMaximize` duplicados y los ~40 `onclick` por atributos `data-*`, agregar pestaña `Tareas` y modales de rutina/proyecto.
*   **Rationale**: Convierte `index.html` en una capa declarativa compatible con `script-src 'self'`.

#### 21. `src/overlay.html` (Create)

*   **Type / Scope**: Presentation Layer — Fullscreen Overlay HTML Shell
*   **Proposed Changes**: Enlazar `styles/overlay.css` y `<script type="module" src="js/overlay.js">`, incluir header (pill de rutina + reloj circular SVG), emblema SVG de la nube de Apex descompuesto en trazos + 3 ondas concéntricas, contenedor de wordmark + nota, línea de estado, señal geométrica SVG, barra de progreso `Hold-to-Dismiss`, mensaje dinámico de foco, y botones `Silenciar sonido` y `Cerrar aviso` con `tabindex="-1"`.
*   **Rationale**: Aísla la superficie fullscreen monocroma de avisos adaptada de HuelliCam.

#### 22. `src/js/overlay-audio.js` (Create)

*   **Type / Scope**: Infrastructure/Audio Service — Web Audio Synthesizer (ES Module)
*   **Proposed Changes**: Exportar `startOverlayAudio({ volume, muted })`, `setOverlayMuted(muted)` y `stopOverlayAudio(fadeMs = 350)`. Sintetizar cama armónica (`110 Hz` + `164.81 Hz`), filtro `280 -> 850 Hz`, arpegio con `DelayNode` y pulso al latido; aplicar `Promise.race` de `400 ms` sobre `audioCtx.resume()`, `Math.max(gain, 0.0001)` previo al fade-out exponencial y limpieza en `try/finally`.
*   **Rationale**: Produce el sonido ambiental tipo After Effects localmente sin colgar el cierre tras suspensión de audio.

#### 23. `src/js/overlay.js` (Create)

*   **Type / Scope**: Presentation/Controller — Overlay Choreography & Hold Controller (ES Module)
*   **Proposed Changes**: Invocar `overlay_ready` tras registrar `listenRoutineTrigger`, verificar `generationId`, activar `body.overlay-active` en `rAF`, animar trazos/ondas/wordmark/curva geométrica, conectar eventos `keydown`/`keyup`/`blur`/`visibilitychange` a `dismiss-fsm.js` (bloqueando `Space`/`Enter` por `preventDefault()`), actualizar la barra de progreso y la indicación ante `!document.hasFocus()`, coordinar `overlay-audio.js` e invocar `hide_routine_overlay(generationId)`.
*   **Rationale**: Implementa la coreografía visual, protección de foco y cierre sostenido de 600 ms.

#### 24. `tests/domain.test.mjs` (Create)

*   **Type / Scope**: Automated Unit Tests (`node:test`)
*   **Proposed Changes**: Probar en Node puro (sin navegador) la migración de `storage.js`, sanitización `sanitizer.js`, CRUD de `projects.js`, validación de `routines.js`, ticks/suspensión/DST/FIFO de `scheduler.js` y todas las transiciones/guardias de `dismiss-fsm.js`.
*   **Rationale**: Valida regresiones de dominio y FSM con un comando reproducible (`node --test tests/domain.test.mjs`).

#### 25. `.agents/specs.md` & Contratos EGM (`README.md`, `src/README.md`, `src-tauri/README.md`, `src-tauri/src/README.md`) (Modify)

*   **Type / Scope**: Project Specifications & EGM Contracts
*   **Proposed Changes**: Añadir `[FEATURE-06]` (Estabilización Fase 1) y `[FEATURE-07]` (`Tareas` y Overlay Fullscreen) en `.agents/specs.md`, y actualizar los contratos EGM raíz y de subdirectorios reflejando los nuevos módulos JS/CSS, comandos Rust y `overlay.json`.
*   **Rationale**: Mantiene la documentación sincronizada con el código final según `.agents/AGENTS.md`.

### Verification Plan

*   **Compilation/Build (Rust)**:
    *   Ejecutar `cargo check --manifest-path src-tauri/Cargo.toml` y `cargo test --manifest-path src-tauri/Cargo.toml` verificando `0` errores y registro correcto de comandos y capabilities.
*   **Unit Tests (`node:test`)**:
    *   Ejecutar `node --test tests/domain.test.mjs` validando `storage.js`, `sanitizer.js`, `projects.js`, `routines.js`, `scheduler.js` y `dismiss-fsm.js` (incluyendo guardia `400 ms`, `hold 600 ms`, `e.repeat`, `blur` y `!focused`).
*   **Static Analysis & Syntax (ES Modules)**:
    *   Ejecutar `node --check` sobre cada módulo en `src/js/*.js`.
*   **E2E & Visual Verification (HTTP local + `npm run tauri dev`)**:
    *   Servir `src/` por HTTP local y verificar cero errores de consola/CSP: CRUD de `Proyectos` + `Sin proyecto`, arrastre real de `.apex-scrollbar`, `selectNodeContents` al añadir ítems, clic en `.comment-highlight` tras recargar, `Ctrl+B`/`Ctrl+N`, cero IDs duplicados y creación/prueba de rutina en `Tareas`.
    *   Ejecutar `npm run tauri dev` en Windows para verificar: memoria adicional `0 MB` con 0 rutinas habilitadas, pre-calentado condicional al habilitar una rutina, apertura `< 100 ms` sin destello blanco, blur/contraste del scrim claro, audio Web Audio API, cierre sosteniendo `Space`/`Enter` ~600 ms (y rescate con clic si una app elevada bloquea foco por UIPI), persistencia de `widgetPosition`/`alwaysOnTop` en Mini, `Alt+Tab` en Estudio y cierre completo del proceso con `×`.

--------------------------------------------------------------------------------

*Drafted with EGM*
