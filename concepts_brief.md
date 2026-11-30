# Estabilización de Apex Desktop, Pestaña Tareas y Overlay Fullscreen de Rutinas

* **Author:** TodoTobi
* **Date:** 2026-11-29

## Overview

Este documento consolida la fase de ideación (`/egm-brainstorm` + `/grill-me`) para resolver dos problemas concretos en **Apex Desktop** (`apex-desktop`, Tauri v2 en Windows):

1. **Estabilización del workspace actual (Fase 1)**: `src/index.html` es un monolito de 1.962 líneas con `Proyectos` sin gestión real (solo dos grupos fijos), barras de scroll ocultas (`.no-scrollbar`), selección accidental de todo el editor (`execCommand('selectAll')`), comentarios que pierden el clic al recargar desde `localStorage`, modo Mini que ignora `alwaysOnTop` y `widgetPosition`, atajos `Ctrl+B` y `Ctrl+N` sin listeners, IDs HTML duplicados (`#winBtnMinimize`, `#winBtnMaximize`) y carga de `doc.content` con `innerHTML` bajo `csp: null`. La solución divide `src/index.html` en ES Modules nativos (4 capas según `.agents/AGENTS.md`, sin bundler) y corrige todos los defectos inventariados.
2. **Pestaña `Tareas` y overlay fullscreen de rutinas (Fase 2)**: agrega una pestaña `Tareas` en la barra lateral para crear, editar, activar/desactivar, eliminar y probar rutinas (`HH:MM`, semanal `L–D` o fecha única; por ejemplo, desactivar `12:00 Practicar guitarra` y activar `13:00 Dibujo técnico`). Al cumplirse el horario mientras Apex esté abierto (Estudio, Mini o Isla; `×` cierra todo el proceso), aparece una ventana translúcida en pantalla completa (~80% vidrio claro esmerilado + blur DWM nativo, tinta `#0A0A0A`, fuente `Inter`) con coreografía vectorial monocroma adaptada de `HuelliCam · Buscando veterinario.html`, audio sintetizado localmente con Web Audio API (sin archivos externos) y cierre protegido manteniendo `Space` o `Enter` ~600 ms (barra de progreso + guardia inicial).

Esto reemplaza el mecanismo de doble pulsación del borrador previo `docs/designs/apex-stabilization-and-routine-overlay.md` por cierre sostenido (`Hold-to-Dismiss`) y resuelve contradicciones detectadas en la revisión de 7 lentes Goldfish.

## Analysis

### Bloqueadores técnicos detectados sobre el código actual

1. **CSP estricta vs. `src/tailwind.js` (407 KB JIT en runtime)**: `src/index.html:9` carga el compilador runtime de Tailwind, que inyecta etiquetas `<style>` dinámicamente por `MutationObserver`. Además, `index.html` usa estilos inline de posición en popovers y el gutter. Una CSP con `style-src 'self'` sin `'unsafe-inline'` rompería los estilos dinámicos de filas, modales y checklists.
   - *Opciones*: (A) aplicar `script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com` manteniendo `tailwind.js` (cierra la ejecución de JS inline y atributos `on*`), o (B) extraer las clases usadas a `src/styles/apex.css` y eliminar `tailwind.js`.
2. **Hold-to-Dismiss bajo Key-Repeat de Windows y UIPI**: en Windows, mantener `Space` o `Enter` emite un `keydown` (`repeat: false`) y luego repeticiones (`repeat: true`) tras el retardo del sistema. Además, `force_foreground_window` (`src-tauri/src/lib.rs:30-70`) falla silenciosamente por UIPI si la ventana activa tiene permisos de Administrador.
   - *Riesgo*: (a) que el usuario ya estuviera manteniendo `Space` al abrirse el aviso, (b) que pierda el foco mientras mantiene presionada la tecla y nunca llegue `keyup` (dejando el progreso trabado), o (c) que UIPI bloquee el foco y el teclado siga escribiendo en la app elevada mientras el overlay parece congelado.
   - *Solución requerida*: FSM `hidden -> arming (400 ms, ignora todo teclado) -> active -> holding (solo con !e.repeat && document.hasFocus()) -> dismissing`. El progreso de `600 ms` se calcula por `performance.now() - holdStart` vía `requestAnimationFrame` ignorando eventos `repeat: true`; se reinicia a `0` inmediatamente ante `keyup`, otra tecla, `window.blur` o `visibilitychange`. Un observador de `document.hasFocus()` cambia el pie a `"Haz clic en el aviso o pulsa 'Cerrar aviso'"` cuando Windows bloquea el foco.
3. **Permiso faltante y coordenadas multi-monitor**: `src-tauri/capabilities/default.json` tiene `core:window:allow-current-monitor` pero no `core:window:allow-available-monitors`. Además, `onMoved` y `availableMonitors()` devuelven píxeles físicos mientras `transitionWindowMode` mezcla `LogicalSize`, `isValidWidgetPos` (`src/index.html:963-969`) rechaza coordenadas `< -100` (rompiendo monitores secundarios a la izquierda/arriba) y el modo Isla (`1154-1158`) no suma `monitor.position`.
4. **Paridad obligatoria de `additionalBrowserArgs`**: el documento previo tiene deriva interna entre la línea 131 y la 336. En Tauri v2, `main` y `overlay` comparten el mismo `CoreWebView2Environment`; si sus `additionalBrowserArgs` difieren, WebView2 falla con `HRESULT 0x8007139F`. Ambos deben declarar exactamente `"--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding"`.
5. **Sanitizador HTML frente a checklists y comentarios existentes**: `toggleCheck` (`1736`) y `renderWidgetChecklist` (`1300`) leen el estado marcado desde clases CSS (`bg-neutral-950`, `line-through`), y `doc.content` persiste `<button onclick="toggleCheck(this)">`, `<svg><polyline/></svg>` y `<span class="comment-highlight" data-comment-id="...">`. El sanitizador basado en `DOMParser` debe eliminar `<script>` y todo atributo `on*`, pero conservar exactamente esas etiquetas/clases/atributos permitidos; todo texto plano (`doc.title`, `proj.name`, `c.note`, ítems del widget en línea `1312`) debe insertarse con `escapeHtml` o `textContent`.

### Riesgos operativos y transformaciones inventivas

- **RAM en reposo vs. apertura sin destello blanco (Pre-calentado condicional)**: una segunda ventana WebView2 oculta consume ~35–60 MB de RAM constantes. En lugar de pre-calentarla siempre al arranque, puede crearse/mantenerse pre-calentada solo cuando exista al menos una rutina habilitada (`routines.some(r => r.enabled)`) o al usar `Probar` (Ideal Final Result: 0 MB extra para usuarios sin rutinas, <100 ms de apertura para usuarios con rutinas).
- **Blur DWM y contraste en Windows 10/11**: `backdrop-filter` en CSS no desenfoca ventanas detrás de un WebView2 transparente, y `DWMWA_SYSTEMBACKDROP_TYPE` requiere Windows 11 22H2+. El fallback translúcido claro (`rgba(255, 255, 255, 0.88–0.92)`) garantiza legibilidad de `#0A0A0A` sobre editores oscuros incluso sin blur DWM; el overlay inicia en `opacity: 0` y aplica `body.overlay-active` en `rAF` tras posicionar en coordenadas físicas para evitar destello blanco.
- **Audio Web Audio tras suspensión**: `audioCtx.resume()` puede colgarse si cambiaron dispositivos de audio al suspender Windows; debe envolverse en `Promise.race` con timeout de `400 ms`, usar `Math.max(gain, 0.0001)` antes de `exponentialRampToValueAtTime`, y cerrar nodos en `try/finally` con token de generación antes de `hide_routine_overlay`.
- **Detección de suspensión (`>120 s`) y ciclo `main`**: usar delta de reloj de pared (`nowWall - lastTickWall > 120_000`) entre ticks de `1000 ms` (porque `performance.now()` avanza durante Modern Standby en Windows). En `src-tauri/src/lib.rs`, `configure_widget_window` (`WS_EX_TOOLWINDOW`) debe aplicarse solo en modos sin barra de tareas (no en Estudio), `single_instance` no debe recentrar Mini/Isla ni robar foco si `overlay` está activo, y `DOMContentLoaded` en `main` debe evitar registrar doble `onMoved` y guardar posición solo cuando `windowMode === 'mini'` fuera de transiciones.
- **Gotchas CSS y nomenclatura**: `* { user-select: none; }` (`src/index.html:18`) bloquearía `<input>` y `<textarea>` de los modales nuevos si no se excluyen explícitamente; en UI conviene subtitular la pestaña `Tareas` (`"Rutinas programadas · Avisos a horario"`) para diferenciarla de las tareas dentro de documentos (`"Añadir tarea"`).

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * Modularizar `src/index.html` en ES Modules nativos en 4 capas (`UI -> Aplicación -> Dominio -> Infraestructura`, manteniendo Dominio puro y testeable en `node --test` sin DOM) y aplicar CSP no nula + sanitizador `DOMParser`.
  * Implementar CRUD de `Proyectos` (crear, renombrar, eliminar moviendo docs a `Sin proyecto`, submenú `Mover a proyecto`).
  * Hacer visibles y arrastrables las barras de scroll (`.apex-scrollbar`) en `#fullDocumentView`, `#sidebarList`, `#widgetChecklistView` y `#widgetTasksContainer`.
  * Corregir selección `selectAll` en checklists/documentos nuevos, delegación de `.comment-highlight` y `.checklist-row`, `alwaysOnTop` y `widgetPosition` multi-monitor en Mini, offset de monitor en Isla, `Ctrl+B`/`Ctrl+N`, `WS_EX_TOOLWINDOW` en Estudio, `single_instance` con `overlay`, e IDs duplicados.
  * Crear pestaña `Tareas` (CRUD, semanal `L–D` o fecha única, activar/desactivar, `Probar`) y ventana `overlay.html` translúcida monocroma con coreografía inspirada en HuelliCam, audio multicapa Web Audio API, `Silenciar sonido`, `Cerrar aviso` y cierre manteniendo `Space`/`Enter` ~600 ms tras guardia de 400 ms.
* **Out-of-Scope Non-Goals:**
  * Residencia en bandeja del sistema (system tray) al cerrar Apex con `×`.
  * Posponer (`Snooze` `+5/+10 min`) en v1.
  * Carga de archivos de audio externos (`.mp3`/`.wav`).
  * Sincronización remota/cloud o empaquetado de instalador NSIS final en esta iteración.

## Alternatives Weighed

1. **Cierre por pulsación sostenida (`Space`/`Enter` ~600 ms) vs. doble pulsación vs. un toque**
   - *Un toque*: rechazado por el riesgo de cerrar el aviso por inercia al estar escribiendo en otra app.
   - *Doble pulsación* (diseño previo): descartado por decisión del autor a favor de pulsación sostenida (`~600 ms`) con barra de progreso visual y guardias contra `repeat`, `blur` y bloqueo de foco UIPI.
2. **Pre-calentado condicional del `overlay` vs. siempre activo vs. redimensionar `main`**
   - *Redimensionar `main`*: rechazado porque escalar una ventana transparente desde `145×38` o `390×470` a pantalla completa genera parpadeo y altera el estado del editor.
   - *Pre-calentado siempre activo* vs. *condicional*: pendiente de confirmar en iteración si se pre-calienta solo con rutinas activas para ahorrar ~35–60 MB en usuarios que solo toman notas.
3. **Mantener `src/tailwind.js` (`style-src 'unsafe-inline'`) vs. extraer CSS estático**
   - *Mantener `tailwind.js`*: menor superficie de cambio para Fase 1 cerrando ejecución de JS (`script-src 'self'`), pero obliga a permitir `'unsafe-inline'` en `style-src` y cargar 407 KB de compilador runtime.
   - *CSS estático*: CSP sin `'unsafe-inline'`, mayor costo de migración de utilidades en Fase 1.
4. **Scheduler en JS (`main`) vs. hilo nativo en Rust**
   - *Hilo Rust*: rechazado para v1 para no duplicar lógica de recurrencia/zona horaria ni agregar dependencias de fechas en `Cargo.toml`; la mitigación JS usa flags compartidos de WebView2 y delta de pared `<= 120 s`.

## Key Decisions & Staging for Next Steps

- **Decisiones cerradas:**
  1. Reemplazar doble toque por **Hold-to-Dismiss** (`400 ms` guardia + `600 ms` sostenido de `Space` o `Enter`, `!e.repeat`, cancelación en `keyup`/`blur`/otra tecla, aviso visual si falta foco por UIPI, botones `Silenciar sonido` y `Cerrar aviso` con `tabindex="-1"`).
  2. `×` cierra el proceso completo (sin system tray); sin `Snooze` en v1; audio 100% sintetizado en Web Audio API.
  3. Vidrio claro translúcido monocromo Apex (~80–90% blanco esmerilado + blur DWM cuando esté disponible) con coreografía de trazos de nube Apex + onda geométrica.
  4. Corregir los 7 bloques de bugs mediante separación en ES Modules nativos (4 capas, sin bundler).
  5. Agregar `"core:window:allow-available-monitors"` a `default.json`, aislar `overlay.json` y fijar `additionalBrowserArgs` idénticos en `main` y `overlay`.
  6. Mantener `src/tailwind.js` en Fase 1 aplicando CSP `script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com` junto al sanitizador `DOMParser`.
  7. Pre-calentar la ventana `overlay` solo de forma condicional cuando exista al menos una rutina habilitada (o tras usar `Probar`).
- **Puntos abiertos a decidir antes de `/egm-draft`:**
  - Ninguno (listo para `/egm-draft`).
