# EGM Drift Report — 2026-11-29

## README.md

- **Missing 3rd Window Mode (`island`)**: `## 🌟 Modos de Operación` documents only two modes (`Modo Widget Flotante` `390x470` and `Modo Estudio Completo` `1180x780`), omitting the third implemented mode `island` (`#islandView`, `210x80` window with `145x38` `#islandCard`) in `src/index.html:504-531,1102-1160`.
- **Unimplemented HTML Sanitization**: `## 📐 Arquitectura del Sistema (4 Capas)` claims `Sanitización de HTML` in Layer 3, whereas `src/index.html` reads/writes `doc.content` directly via `.innerHTML` (`loadActiveDocument()` at L1505, `renderWidgetChecklist()` at L1282) with no XSS/HTML sanitization (L1508-1515 only strips `contenteditable` on `.checklist-row` and sets `contenteditable="false"` on its `<button>`).
- **Missing Keyboard Shortcut Implementation (`Ctrl + B`)**: `## 🚀 Atajos de Teclado y Control` documents `Ctrl + B` to toggle `#leftSidebar`, whereas `src/index.html` has no global `keydown` listener binding `Ctrl+B` (or `Ctrl+N` referenced in `#newDocBtn`'s tooltip at L584).
- **Dependency & Filename Divergences**:
  - `## 🛠️ Tecnologías y Dependencias` references `Tailwind CSS CDN` and `Lucide Icons vectoriales`, whereas `src/index.html` loads local `src/tailwind.js` (L9) and uses inline `<svg>` markup with no Lucide library.
  - `## 🤖 Sistema Operativo AI-First (.agents/)` names subagent `code-reviewer` and `.agents/agents.md`, whereas the actual files on disk are `.agents/agents/reviewer.md` and `.agents/AGENTS.md`.

## src/README.md

- **Undocumented Symbols / Files**: `Interface` omits `_legacyApplyWidgetModeUI(isWidget)` (`src/index.html:1193-1270`), `getGenericDocIcon()` (`src/index.html:1428`), and the unused template stylesheet `src/styles.css`.
- **Startup Mode Invariant Precision**: `Invariants` notes that `DOMContentLoaded` sets `state.isWidgetMode = true` (`src/index.html:977`), but should note that L983 immediately calls `transitionWindowMode(state.windowMode || 'mini')`, which overwrites `state.isWidgetMode = (targetMode === 'mini')` based on the persisted `state.windowMode`.

## src-tauri/README.md

- **Unused Cargo Dependency**: `src-tauri/Cargo.toml:22` declares `tauri-plugin-opener = "2"`, which is documented in `Interface` (`src-tauri/README.md:8`) but is never initialized in `src-tauri/src/lib.rs:run()`.

## src-tauri/src/README.md

No drift detected.
