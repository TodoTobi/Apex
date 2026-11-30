# SPEC.md — Especificación Funcional (Fuente de Verdad SDD)

## 1. Definición de la Iteración (Project Charter)

- **Objetivo Medible:** Consolidar Apex como una aplicación de notas y prioridades de escritorio con arranque por defecto en Modo Widget (390×470), transición fluida a Modo Estudio (1180×780), identidad de marca nativa unificada (logo Apex y ejecutables oficiales) y ejecución en segundo plano.
- **In-Scope (Alcance Incluido):**
  - [x] [FEATURE-01] Modo Widget con Zoom Central y Cero Bordes Fantasma.
  - [x] [FEATURE-02] Arranque Inicial por Defecto en Modo Widget.
  - [x] [FEATURE-03] Identidad Visual y Logotipo Oficial Apex (Windows .ico, web favicon y Tauri icon bundles).
  - [x] [FEATURE-04] Especificaciones BDD y Arquitectura de 4 Capas Integrada en Documentación.
  - [x] [FEATURE-05] Proceso Daemon de Ejecución Continua en Segundo Plano.
  - [x] [FEATURE-06] Estabilización Base de Workspace (ES Modules 4 capas, Proyectos CRUD, Scrollbars y CSP `script-src 'self'`).
  - [x] [FEATURE-07] Sección `Tareas`, Overlay Fullscreen Monocromo (`Apex-Carga.jpg`) y Audio Web Audio API.
- **Out-of-Scope (No-Objetivos):**
  - Almacenamiento en servidores remotos / cloud multi-tenant (persistencia estrictamente local).
  - Modificación del contrato rector de `.agents/AGENTS.md`.

---

## 2. Especificación de Features (Fase 1: BDD & Mapeo de Capas)

### [FEATURE-01] Modo Widget con Zoom Central y Cero Bordes Fantasma
- **Sección:** Presentación / Ventanas
- **Capas Afectadas:** `Capa UI / Vista`, `Capa de Estado`, `Capa Infraestructura (Tauri Window IPC)`
- **Escenario Gherkin / BDD:**
  - **Given:** La app se encuentra en Modo Estudio (1180×780) con la barra lateral y dock visibles.
  - **When:** El usuario pulsa el botón de alternancia a widget (`toggleWidgetMode`).
  - **Then:** La ventana aplica la clase de escala centrada (`.zooming-transition`), se reduce a 390×470, se desancla de la barra de tareas (`setSkipTaskbar(true)`), se desactiva la sombra nativa (`setShadow(false)`), se re-centra (`appWin.center()`) y despliega la vista compacta de checklist.
- **Mapeo de Capas:**
  - *UI / Vista:* Estilos `#appFrame.zooming-transition`, `body.widget-mode #appFrame`, `#widgetChecklistView`.
  - *Estado:* `state.isWidgetMode = true`.
  - *Infraestructura:* Tauri Window IPC (`getCurrentWindow()`, `LogicalSize`, `setSize`, `center`).

### [FEATURE-02] Arranque Inicial por Defecto en Modo Widget
- **Sección:** Configuración y Ciclo de Vida
- **Capas Afectadas:** `Capa de Estado`, `Capa Infraestructura (tauri.conf.json)`
- **Escenario Gherkin / BDD:**
  - **Given:** El usuario inicia la aplicación Apex en Windows.
  - **When:** El proceso arranca y la ventana nativa es creada por el sistema operativo.
  - **Then:** La ventana se materializa directamente en 390×470, `skipTaskbar: true`, centrada en pantalla, con `state.isWidgetMode = true`, evitando parpadeos o redimensionados desde el tamaño de estudio.
- **Mapeo de Capas:**
  - *UI / Vista:* Ocultamiento inmediato de paneles laterales en render inicial.
  - *Estado:* Estado inicial reactivo con `isWidgetMode: true`.
  - *Infraestructura:* `src-tauri/tauri.conf.json` con `width: 390, height: 470, skipTaskbar: true`.

### [FEATURE-03] Identidad Visual y Logotipo Oficial Apex
- **Sección:** Branding y Empaquetado
- **Capas Afectadas:** `Capa UI / Vista (Favicon)`, `Capa Infraestructura (Icons Bundle)`
- **Escenario Gherkin / BDD:**
  - **Given:** El vector minimalista de la barra lateral (`M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z`) dentro del círculo emblema de Apex.
  - **When:** Se compilan los assets visuales del empaquetador de Tauri.
  - **Then:** Los archivos nativos de plataforma (`icon.ico`, `icon.png`, `32x32.png`, `128x128.png`, `Square*.png`) y el favicon web reflejan con precisión el logo oficial de Apex.

---

## 3. Cerco de Seguridad (Fase 2: Plan Mode)

- **Archivos a Crear:**
  - `.agents/templates/FEATURE_TEMPLATE.md`: Plantilla del protocolo de 5 fases.
  - `src/assets/logo.svg`: Vector maestro del logo oficial de Apex.
  - `src/favicon.png`: Favicon web para el frontend.
- **Archivos a Modificar:**
  - `src-tauri/tauri.conf.json`: Configuración de ventana de inicio en modo widget.
  - `src/index.html`: `isWidgetMode: true` inicial y link a favicon.
  - `src-tauri/icons/*`: Sustitución con iconos generados por `tauri icon`.
  - `README.md`: Enlace y documentación del flujo de agentes y plantillas.
- **Archivos Fuera del Alcance (Intocables):**
  - `.agents/AGENTS.md`: Contrato operativo rector.

### [FEATURE-06] Estabilización Base de Workspace (Fase 1)
- **Sección:** Workspace, Proyectos, Editor y Seguridad
- **Capas Afectadas:** `Presentación / UI`, `Aplicación / Estado`, `Dominio`, `Infraestructura`
- **Escenario Gherkin / BDD:**
  - **Given:** Apex opera con `src/index.html` modularizado en 4 capas bajo CSP `script-src 'self'`.
  - **When:** El usuario crea/renombra/elimina proyectos, mueve documentos (`Sin proyecto`), arrastra `.apex-scrollbar`, edita checklists/comentarios o usa `Ctrl+B`/`Ctrl+N` y modo Mini/Isla multi-monitor.
  - **Then:** Todas las operaciones persisten en `apex_workspace_v4` (con alerta visible ante `QuotaExceededError`), sin errores CSP, sin `selectAll` accidental y conservando foco/posición multi-monitor.

### [FEATURE-07] Sección `Tareas` y Overlay Fullscreen de Rutinas (Fase 2)
- **Sección:** Rutinas Programadas y Avisos Fullscreen
- **Capas Afectadas:** `Presentación (overlay.html, ui-sidebar-modals.js)`, `Aplicación (app-controller.js)`, `Dominio (domain-routines.js)`, `Infraestructura (lib.rs, overlay-audio.js)`
- **Escenario Gherkin / BDD:**
  - **Given:** El usuario configuró una rutina activa (ej. `13:00 — Dibujo técnico`) en `Tareas`.
  - **When:** El reloj alcanza el horario programado (o pulsa `Probar`) mientras Apex está abierto.
  - **Then:** Rust crea bajo demanda `"overlay"` en el monitor activo (`visible(false)` hasta `overlay_presented`), muestra la pantalla translúcida monocroma (`Apex-Carga.jpg`) con audio multicapa Web Audio API y permite cerrar manteniendo `Space`/`Enter` `600 ms` tras `400 ms` de guardia (o con `Cerrar aviso`).

---

## 4. Matriz de Control de Calidad de la Iteración
- [x] **Escenario BDD Definido:** Criterios de aceptación claros para widget, zoom y branding.
- [x] **Cerco de Seguridad Aprobado:** Fronteras estrictas de edición sin tocar archivos prohibidos.
- [x] **Blindaje Anti-Regresiones:** Retrocompatibilidad con previsualización en navegador (`browser-preview`) y persistencia `localStorage`.
- [ ] **Validación de Compilación / Tipos:** Compilación limpia y sin excepciones en consola.
- [ ] **Ejecución Activa:** Proceso daemon verificado y operando.
