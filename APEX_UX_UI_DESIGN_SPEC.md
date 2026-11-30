# Apex — UX/UI Design System & Specification Manual

> **Propósito:** Este documento contiene la especificación exhaustiva del diseño, arquitectura visual, tokens, estados interactivos y microinteracciones de **Apex**. Está optimizado para ser consumido como contexto por cualquier modelo de IA o diseñador/desarrollador para replicar o construir un producto con la misma experiencia de usuario (UX) e identidad visual (UI).

---

## 1. Filosofía de Diseño y Concepto Rector

- **Arquetipo Visual:** *Swiss Minimalism meets Apple-grade Floating Capsules*.
- **Concepto Espacial:** La aplicación no utiliza ventanas tradicionales con bordes rectangulares estándar. La ventana del sistema operativo es transparente (`transparent: true`) y sin decoraciones nativas (`decorations: false`). El contenido "flota" sobre el escritorio mediante cápsulas blancas redondeadas con elevaciones profundas y suaves.
- **Micro-interacciones Fluidas:** Todas las transiciones de tamaño, apertura de paneles y cambios de modo utilizan curvas de resorte amortiguadas (*smooth ease-out spring*): `cubic-bezier(0.16, 1, 0.3, 1)`.
- **Foco y Densidad Progresiva:** El usuario no cambia de aplicación, cambia de *modo de atención*:
  1. **Isla Flotante:** Presencia mínima y pasiva.
  2. **Modo Widget / Mini:** Ejecución rápida de prioridades y checklist.
  3. **Modo Estudio:** Inmersión creativa y redacción estructurada.

---

## 2. Sistema de Modos de Ventana (Window Morphing)

Apex posee 3 estados dimensionales sincronizados entre la ventana nativa (Tauri IPC) y la capa CSS:

```
┌─────────────────┐       ┌────────────────────────┐       ┌────────────────────────────────────────────────────────┐
│   Isla Blanca   │  <->  │   Modo Mini (Widget)   │  <->  │                  Modo Estudio Completo                 │
│   (145 × 38 px) │       │     (390 × 470 px)     │       │                    (1180 × 780 px)                     │
└─────────────────┘       └────────────────────────┘       └────────────────────────────────────────────────────────┘
```

### A. Modo Isla Flotante (`mode-island`)
- **Dimensiones de ventana:** 210 × 80 px (canvas transparente; la tarjeta visible mide 145 × 38 px).
- **Atributos de ventana:** `skipTaskbar: true`, `alwaysOnTop: true`, `transparent: true`.
- **Visual:**
  - Píldora horizontal blanca pura (`#FFFFFF`), `border-radius: 22px`.
  - Borde: `1px solid rgba(0, 0, 0, 0.08)`.
  - Sombra: `0 14px 36px rgba(0, 0, 0, 0.20), 0 4px 12px rgba(0, 0, 0, 0.08)`.
  - Contenido: Icono insignia circular negro con el glifo de Apex, etiqueta de texto de 12.5px font-semibold, indicador de pulso vivo (`animate-pulse`) y botón restaurador.
  - Interacción: Al hacer hover se eleva (`transform: translateY(-1px) scale(1.03)`). Arrastrable en cualquier punto (`data-tauri-drag-region`). Al hacer click restaura al último modo activo.

### B. Modo Widget / Mini Checklist (`mode-mini` / `widget-mode`)
- **Dimensiones de ventana:** 390 × 470 px, centrada o flotante.
- **Atributos de ventana:** `skipTaskbar: true`, `alwaysOnTop: true` (configurable), `shadow: false` (la sombra es dibujada por CSS).
- **Visual:**
  - Cápsula única central (`border-radius: 28px`), sin barra lateral ni docks visibles (`width: 0, opacity: 0`).
  - Cabecera compacta (`#miniHeader`) de 22px padding superior con logo, alternador a Estudio (`◫`), botón de minimizar a Isla (`—`) y cierre (`×`).
  - Contenedor de checklist (`#widgetChecklistView`): título de documento editable, badge de progreso (`0/0` completadas con píldora redondeada `#F5F5F5`), listado scrolleable de tareas con checkbox redondeado custom y botón ancho inferior "+ Añadir tarea".

### C. Modo Estudio Completo (`mode-studio`)
- **Dimensiones de ventana:** 1180 × 780 px.
- **Atributos de ventana:** `skipTaskbar: false`, `alwaysOnTop: false` (o según toggle de settings).
- **Visual:**
  - Marco exterior opcional (`#appFrame.has-backdrop`): `#F7F7F7`, `border-radius: 42px`, `padding: 10px 14px 14px 14px`, sombra `0 25px 60px rgba(0, 0, 0, 0.18)`.
  - Disposición en 3 cápsulas horizontales (`.app-shell` con `gap: 14px`):
    1. **Barra Lateral Izquierda (`#leftSidebar`):** Ancho 260px (colapsable a 68px). Cabecera con logo y botón toggle `Ctrl+B`, botón primario pill "+ Nuevo documento", segmentador de pestañas (Docs / Proyectos / Archivados) y lista scrolleable de documentos con indicador activo. Al pie, acceso directo a "Ajustes y Personalización".
    2. **Lienzo Central (`<main class="apex-capsule">`):** Cabecera minimalista con fecha de creación del documento en mayúsculas pequeñas espaciadas, controles de ventana discretos a la derecha. Área de redacción con título H1 editable de 34px y editor enriquecido con soporte de gutter de comentarios laterales.
    3. **Dock Vertical Derecho (`#rightDock`):** Ancho fijo 58px. Botones circulares rápidos para insertar Checklist, H1, H2, H3, Negrita, Cursiva, Viñetas, Lista numerada, Cita (`blockquote`) y Separador horizontal.

---

## 3. Tokens de Diseño (Design Tokens)

### Paleta de Colores (Monocromático Cálido y Preciso)
| Token | Valor Hex / RGBA | Uso |
|---|---|---|
| `--bg-canvas` | `transparent` | Ventana nativa del sistema |
| `--bg-frame` | `#F7F7F7` | Contenedor backdrop de estudio |
| `--bg-capsule` | `#FFFFFF` | Fondos de tarjetas, paneles y editor |
| `--bg-muted` | `#F5F5F5` / `rgba(0,0,0,0.03)` | Hover en botones, chips inactivos, badges |
| `--text-primary` | `#0A0A0A` | Títulos principales, texto activo, iconos primarios |
| `--text-secondary` | `#262626` | Párrafos y cuerpo de texto en editor |
| `--text-muted` | `#737373` / `#A3A3A3` | Fechas, subtítulos, placeholders, metadatos |
| `--border-subtle` | `rgba(0, 0, 0, 0.06)` | Bordes normales de cápsulas |
| `--border-strong` | `rgba(0, 0, 0, 0.12)` | Bordes en modo widget o divisores de control |
| `--accent-dark` | `#0A0A0A` | Botones de acción clave, switches activos, pill chips |

### Elevaciones y Sombras (Box Shadows)
- **Cápsula Estándar:** `0 18px 42px rgba(0, 0, 0, 0.07), 0 4px 12px rgba(0, 0, 0, 0.03)`
- **Isla Flotante:** `0 14px 36px rgba(0, 0, 0, 0.20), 0 4px 12px rgba(0, 0, 0, 0.08)`
- **Isla Hover:** `0 18px 42px rgba(0, 0, 0, 0.24), 0 6px 14px rgba(0, 0, 0, 0.10)`
- **Modales & Popovers Flotantes:** `0 25px 60px rgba(0, 0, 0, 0.18)`

### Geometría y Radios de Borde (Border Radius)
- **Frame Exterior:** `42px`
- **Cápsulas Principales:** `28px` (`.apex-capsule`)
- **Isla Card:** `22px`
- **Cards y Modales:** `24px` a `28px`
- **Botones y Switches Pill:** `9999px` (`rounded-full`)
- **Inputs & Textareas:** `12px` a `16px`

### Tipografía
- **Font Family:** `'Inter', -apple-system, BlinkMacSystemFont, sans-serif`
- **Escala de Tamaños:**
  - Título Principal (H1 Documento): `34px`, `font-bold`, `tracking-tight`, `leading-tight`
  - Encabezado Widget: `22px`, `font-bold`
  - H2: `1.35rem` (`21.6px`), `font-semibold`, `tracking-tight`
  - H3: `1.1rem` (`17.6px`), `font-semibold`
  - Párrafos de lectura: `0.95rem` (`15.2px`), `line-height: 1.7`
  - Textos de interfaz y botones: `12px` - `13px`, `font-medium`
  - Metadatos y Badges: `10px` - `11px`, `tracking-wider`, `uppercase`, `font-semibold`

---

## 4. Componentes Clave de UI

### 1. La Cápsula Apex (`.apex-capsule`)
```css
.apex-capsule {
  background: #FFFFFF;
  border-radius: 28px;
  border: 1px solid rgba(0, 0, 0, 0.06);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.07), 0 4px 12px rgba(0, 0, 0, 0.03);
  transition: all 0.45s cubic-bezier(0.16, 1, 0.3, 1);
}
```

### 2. Switch Toggle Monocromático (`.apex-switch`)
- Ancho 40px, alto 24px, píldora con fondo `#E5E5E5`.
- Círculo selector interior de 16px blanco con sombra.
- Estado activo: fondo `#0A0A0A`, traslación `translateX(16px)`.

### 3. Fila de Tarea Checklist (`.checklist-row`)
- Estructura: Checkbox circular o redondeado custom + texto editable `contenteditable="true"` + botón eliminar en hover.
- Estado completado: Checkbox relleno `#0A0A0A` con tick blanco, texto tachado (`line-through`) y opacidad reducida (`opacity: 0.45`).

### 4. Chip Flotante de Selección y Comentarios
- Al seleccionar texto en el editor, emerge un chip oscuro flotante:
  - Color: `#0A0A0A`, texto blanco, `font-size: 12px`, píldora redondeada, animación `@keyframes popIn`.
  - Icono `✦ Comentar`.
- En el margen izquierdo (gutter) del editor se anclan marcadores circulares oscuros numerados (`.gutter-marker`) de 20×20 px que conectan con los comentarios del texto.

### 5. Botones de Control de Ventana (`.win-btn`)
- Medida: 30 × 30 px, totalmente circulares (`border-radius: 50%`).
- Hover sutil: `background: rgba(0, 0, 0, 0.05)`, icono en `#0A0A0A`. Botón de cerrar: hover `#0A0A0A` con icono blanco.

---

## 5. Transición de Morphing (Zoom Radial)

Al alternar entre modos de ventana, la UI previene cualquier salto abrupto o parpadeo del sistema operativo:
1. Se añade la clase `.zooming-transition`:
   ```css
   #appFrame.zooming-transition {
     transform: scale(0.92);
     opacity: 0.85;
   }
   ```
2. La animación de escala se ejecuta desde el centro (`transform-origin: center center`) con duración `0.32s`.
3. Se invoca el redimensionado y re-centrado de ventana mediante IPC.
4. Se retira la clase de transición y se materializa el nuevo modo de interfaz.

---

## 6. Prompt Modelo para pasar a otra IA

Si deseas crear un nuevo producto con este mismo aspecto, copia y pega el siguiente bloque a otra IA:

```markdown
Actúa como un Diseñador y Desarrollador Frontend Senior especializado en interfaces de escritorio modernas estilo Apple y Minimalismo Suizo.

Quiero construir una aplicación que adopte exactamente el sistema de diseño y la experiencia de usuario (UX/UI) de "Apex":
1. Estética: Ventana con fondo transparente y "cápsulas flotantes" de color blanco puro (#FFFFFF) con bordes ultra-redondeados (border-radius: 28px) y sombras profundas pero sumamente suaves (box-shadow: 0 18px 42px rgba(0, 0, 0, 0.07)).
2. Paleta: Monocromática limpia (blanco puro, gris fondo #F7F7F7, texto principal #0A0A0A, textos secundarios en grises neutrales #737373, acentos en negro sólido).
3. Tipografía: Inter con jerarquía rigurosa (H1 de 34px, subtítulos elegantes, micro-labels en uppercase de 10-11px).
4. Morphing de 3 Modos:
   - Modo Isla (Dynamic Island): Píldora ultra-compacta (145x38 px) que flota en el escritorio con pulso de actividad.
   - Modo Widget / Mini: Ventana compacta (390x470 px) dedicada a checklist y prioridades rápidas sin bordes ni decoraciones.
   - Modo Estudio: Espacio completo (1180x780 px) con barra lateral retráctil (260px -> 68px), lienzo central de redacción y dock vertical de herramientas rápidas a la derecha (58px).
5. Transiciones: Curvas de aceleración naturales cubic-bezier(0.16, 1, 0.3, 1) y zoom radial de escala central al cambiar de modo.

Por favor, ayúdame a [DESCRIBE AQUÍ TU NUEVO PRODUCTO] respetando al 100% este lenguaje visual y de interacción.
```
