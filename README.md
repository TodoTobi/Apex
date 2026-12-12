# Apex Desktop

Espacio de trabajo minimalista para Windows construido con **Tauri v2** (Rust + HTML5/CSS/ES2022). Combina toma de notas, gestión de proyectos, checklists interactivos y recordatorios de rutinas en pantalla completa sin depender de Electron ni bundlers pesados.

---

## Descarga e instalación (Windows x64)

1. Descargá el instalador **`.msi`** (`Apex_1.1.0_x64_en-US.msi`, recomendado) o el instalador alternativo `-setup.exe` desde [**Releases**](https://github.com/TodoTobi/apex/releases/latest).
2. Ejecutá el instalador. El paquete verifica automáticamente si tu equipo tiene **Microsoft Edge WebView2 Runtime**.
3. Si Windows SmartScreen o tu antivirus muestran un aviso por ser un binario sin firma comercial, seleccioná **Más información → Ejecutar de todas formas** (el formato `.msi` reduce falsos positivos frente a `.exe` auto-extraíbles).

---

## Características

- **Tres modos de ventana**
  - **Mini (`390 × 470`):** widget flotante desacoplado de la barra de tareas (`skipTaskbar`) con vista rápida de checklists y píldora del bloque activo o próximo en Agenda.
  - **Estudio (`1180 × 780`):** vista completa con barra lateral (`Docs`, `Proy.`, `Tareas`, `Agenda` + acceso a `Archivados`), editor enriquecido, comentarios laterales y exportación a Markdown (`.md`).
  - **Island (`210 × 80`):** cápsula compacta flotante para mantener la app a mano sin ocupar pantalla.
- **Agenda semanal/mensual:** bloques 3D táctiles con drag & drop a 60fps, redimensionado y pintado en carriles, plantillas rápidas, deshacer (`Ctrl + Z`), proyección automática de rutinas activas, enlace directo a documentos/proyectos y avisos opcionales en pantalla completa al iniciar un bloque.
- **Rutinas y recordatorios (`overlay`):** alertas programables por hora y días de la semana en ventana de pantalla completa, con audio sintetizado por Web Audio API y botón *Hold-to-Dismiss*.
- **Integración nativa en Windows:** instancia única (`tauri-plugin-single-instance`), inicio automático opcional con el sistema desde **Configuración → Iniciar con Windows** (`tauri-plugin-autostart`), ventana sin bordes con transparencia/DWM y persistencia local (`localStorage`).

---

## Atajos de teclado

| Atajo | Acción |
| --- | --- |
| `Ctrl + N` | Crear un nuevo documento (o nuevo bloque en `Agenda`) cuando no hay modales abiertos |
| `Ctrl + B` | Mostrar u ocultar la barra lateral en modo Estudio (fuera del editor) |
| `Ctrl + Z` | Deshacer el último cambio en `Agenda` (hasta 35 pasos) |
| `Delete` / `Backspace` | Eliminar el bloque seleccionado en `Agenda` (fuera de campos de texto) |
| `Escape` | Cancelar gestos activos en `Agenda` y cerrar modales, menú contextual o selector de horario |

---

## Compilar desde el código fuente

### Requisitos

- **Windows 10 / 11 (x64)**
- **Node.js** (v18 o superior)
- **Rust** (`rustup` + `cargo`) y **Microsoft C++ Build Tools** (requisitos estándar de [Tauri v2](https://tauri.app/start/prerequisites/))

### Comandos

```powershell
# Instalar dependencias JS
npm install

# Ejecutar en modo desarrollo
npm run dev

# Generar el ejecutable y el instalador NSIS
npm run build
```

Los instaladores generados quedan en:
- `src-tauri/target/release/bundle/msi/Apex_1.1.0_x64_en-US.msi`
- `src-tauri/target/release/bundle/nsis/Apex_1.1.0_x64-setup.exe`

---

## Verificación y tests

```powershell
# Validar sintaxis de todos los módulos JS
Get-ChildItem src/js/*.js | ForEach-Object { node --check $_.FullName }

# Ejecutar tests unitarios del dominio (Node)
npm test

# Ejecutar tests de Rust
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## Estructura del proyecto

- [`src/`](./src/README.md): Frontend ES2022 sin bundler en 4 capas (`UI` → `Application` → `Domain` → `Infrastructure`) + ventana de `overlay`.
- [`src-tauri/`](./src-tauri/README.md): Host nativo Tauri v2, capacidades de ventana y configuración de empaquetado (`tauri.conf.json`).
- [`src-tauri/src/`](./src-tauri/src/README.md): Punto de entrada Rust, comandos IPC, autostart, instancia única y FFI Win32/DWM.
- [`tests/`](./tests/domain.test.mjs): Suite de pruebas unitarias del dominio (`domain-workspace.js`, `domain-routines.js` y `domain-calendar.js`).
