# Protocolo de Nuevas Funcionalidades (New Features)

Este documento define la metodología obligatoria en 5 fases para diseñar, aislar, implementar y validar cualquier nueva funcionalidad en la arquitectura del proyecto.

---

## FASE 1: Especificación del Escenario y Mapeo de Capas
Antes de permitir que la IA proponga o escriba código, debemos definir formalmente el requerimiento y aislar su impacto en la arquitectura.

### Definir el Escenario de la Feature (Gherkin/BDD):
- **Nombre y sección:** `FEATURE-[ID]: [Título descriptivo]`, **sección:** `[Módulo/Capa afectada]`.
- **Criterios de Aceptación:**
  - **Given (Dado que):** Estado inicial del sistema y prerrequisitos del usuario.
  - **When (Cuando):** Acción exacta que desencadena la nueva funcionalidad.
  - **Then (Entonces):** Resultado esperado, datos retornados, cambios en la UI o eventos emitidos.

### Aislar en Capas de Arquitectura:
Mapeá explícitamente en cuáles de estas capas habitará la nueva lógica:
1. **Capa UI / Vista:** ¿Qué nuevos componentes visuales, botones, vistas o modales se deben crear?
2. **Capa de Hooks / Estado:** ¿Qué nuevo estado global o sincronización reactiva se requiere?
3. **Capa de Red / Request / Servicios:** ¿Qué nuevo endpoint REST, contrato IPC o evento de ventana se debe definir?
4. **Capa de Persistencia / Infraestructura:** ¿Se requieren nuevas claves de almacenamiento, esquemas o migraciones?

### Mapeo de Dependencias Directas e Indirectas:
- **Directos:** Archivos nuevos a crear o componentes existentes donde se incrustará la feature.
- **Indirectos:** Tipos compartidos, esquemas de validación, permisos IPC o contratos de eventos intermodulares.

---

## FASE 2: Diseño del "Cerco de Seguridad" (Plan Mode)
El "cerco" delimita de forma metodológica y conceptual la frontera exacta de la nueva funcionalidad. Evita que la IA modifique partes del sistema no relacionadas.

### 📝 Prompt para crear el "Cerco de Seguridad" de la Feature:
```markdown
Actuá como un Staff Systems Architect e Ingeniero de Software Senior. Vamos a implementar una NUEVA FUNCIONALIDAD.
No escribas ni modifiques ningún archivo de código todavía.
Analizá el proyecto y definí el "Cerco de Seguridad" para la feature [Nombre y Descripción de la Feature].

Proporcioname un plan estructurado que incluya:
1. ARCHIVOS A CREAR: Lista exacta de archivos nuevos (componentes, servicios, DTOs, tests).
2. ARCHIVOS A MODIFICAR: Lista estricta de archivos existentes que deben extenderse.
3. ARCHIVOS FUERA DEL ALCANCE: Archivos relacionados que bajo ninguna circunstancia se deben alterar.
4. EVALUACIÓN DE RIESGOS: ¿Qué servicios o módulos existentes se conectarán a esta feature?
5. PLAN DE IMPLEMENTACIÓN EN PASOS ATÓMICOS: Secuencia paso a paso para desarrollar la feature sin romper nada.

Esperá mi aprobación explícita del plan antes de continuar.
```

---

## FASE 3: Análisis de Impacto Global (El Blindaje Anti-Regresiones)
Antes de escribir el primer archivo, la IA debe demostrar que la incorporación de la nueva característica no romperá ni alterará los módulos existentes.

1. **Rastreo de Referencias Cruzadas (Find-All-References):** Identificar mediante búsquedas qué componentes o servicios existentes consumirán la nueva función.
2. **Preservación de Contratos y Retrocompatibilidad:** Regla estricta: extender el sistema de manera aditiva sin alterar firmas de funciones previas ni romper a los consumidores existentes.
3. **Mapeo de Efectos Secundarios en Cascada:** Responder explícitamente cómo afectará este nuevo estado o contrato a los flujos de trabajo actuales.

---

## FASE 4: El Quirófano (Minimal Feature Implementation en Rama Aislada)
Una vez aprobado el plan y el análisis de impacto, se abre el "quirófano". El desarrollo se realiza estrictamente dentro del cerco delimitado.

### Reglas de Oro del Quirófano de Código:
- **Trabajar en Rama Dedicada (Git como Red de Seguridad):** Operar en ramas secundarias (`feature/[nombre-feature]`).
- **Aplicar el "Minimal Feature Implementation":** Construir únicamente lo especificado en los Criterios de Aceptación.
- **Prohibición absoluta:** No refactorizar módulos viejos, no cambiar configuraciones globales no autorizadas ni agregar dependencias sin aprobación.
- **Bucle de Autocorrección y Explicación (Agent Loop):** Si una interfaz compila mal, aplicar Reflection & Self-Correction para corregir la firma y explicar el ajuste.

---

## FASE 5: El Bucle de Validación (Testing Global, Typechecking y Verificación)
La feature no se da por terminada porque "se vea bien" en pantalla. La validación requiere pruebas empíricas de extremo a extremo.

1. **Testing de Tres Capas:**
   - **Unitario:** Pruebas para la lógica nueva (casos felices, errores y bordes).
   - **Integración:** Verificar comunicación fluida entre UI, Estado e Infraestructura IPC.
   - **Regresión:** Confirmar que las funciones preexistentes no sufrieron alteraciones.
2. **Verificación Estricta del Compilador:** Compilación limpia sin errores ni advertencias de ejecución.
3. **Revisión Humana del Diff:** Inspección línea a línea antes del commit.
4. **Git Commit y PR Descriptiva:** Registro bajo Conventional Commits documentando criterios cumplidos.

---

## Matriz de Control de Calidad de la Nueva Feature
- [ ] **Escenario BDD Definido:** Criterios de aceptación (`Given/When/Then`) claros antes de programar.
- [ ] **Cerco de Seguridad Aprobado:** Se respetaron los límites de archivos a crear y modificar.
- [ ] **Blindaje Anti-Regresiones:** Ningún contrato previo fue roto; las adiciones son retrocompatibles.
- [ ] **Tests de Regresión Globales:** La suite de pruebas de todo el proyecto pasó con 0 fallos.
- [ ] **Validación de Compilación / Tipos:** Compilación limpia y sin excepciones en consola.
- [ ] **Revisión de Diff:** Un humano revisó y aprobó cada línea del cambio.
