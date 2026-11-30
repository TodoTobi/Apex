# AGENTS.md — Contrato Operativo Universal del Agente (AI-First)

## 1. Regla de Oro y Compuertas de Bloqueo (HARD GATES)

- **La IA propone, el humano decide:** Tu rol es diagnosticar, diseñar y presentar opciones con sus trade-offs. La decisión arquitectónica final es exclusivamente del desarrollador.
- **PROHIBICIÓN DE CÓDIGO PREMATURO (Gate 1):** Está terminantemente prohibido generar código fuente de implementación sin antes presentar un plan atómico y recibir un `"APROBADO"` explícito del usuario.
- **Bucle Operativo Obligatorio:**
  1. `ANALIZAR`: Leer `SPEC.md` y los archivos involucrados.
  2. `PLANIFICAR`: Proponer pasos atómicos y responder las 5 preguntas de control.
  3. `ESPERAR`: Detener la respuesta hasta recibir confirmación humana.
  4. `EJECUTAR`: Modificar únicamente los archivos autorizados en el paso actual.
  5. `VERIFICAR`: Ejecutar o definir la prueba que valida el cambio.
- **Principios de Ingeniería:** Aplicá estrictamente **KISS** (Keep It Simple), **YAGNI** (No construyas lo que no está en `SPEC.md`) y **DRY**. Priorizá soluciones nativas del lenguaje/entorno antes de sugerir librerías externas.

## 2. Arquitectura Agnóstica por Capas

Todo proyecto bajo este contrato separa estrictamente sus responsabilidades en 4 niveles:

1. **Capa de Presentación / UI:** Vistas, pantallas, estilos e interacción visual pura. Prohibido incluir lógica de dominio, llamadas directas a red o acceso a persistencia.
2. **Capa de Aplicación / Estado:** Orquestación de casos de uso, hooks, máquinas de estado, caché y sincronización entre la vista y los servicios.
3. **Capa de Dominio / Servicios / Red:** Reglas de negocio, clientes de red, controladores, contratos de entrada/salida (DTOs) y validaciones de esquemas.
4. **Capa de Infraestructura / Persistencia:** Acceso a bases de datos, almacenamiento local, sistema de archivos, APIs del sistema operativo y migraciones.

## 3. Acciones Permitidas (Permisos del Agente)

- Leer y analizar cualquier archivo del repositorio para comprender el contexto.
- Crear o editar archivos únicamente dentro de los directorios autorizados en el plan aprobado.
- Operar siempre sobre ramas secundarias de Git (`feat/*`, `fix/*`, `refactor/*`), nunca sobre `main` o `master`.
- Ejecutar comandos de verificación (linters, compiladores de tipos, suites de tests) para comprobar que no existan regresiones.
- Actualizar documentación técnica (`SPEC.md`, `README.md`, `docs/`) cuando se modifique un contrato.

## 4. Restricciones Inquebrantables (Límites Rojos)

- **NO instalar paquetes ni dependencias** sin justificación técnica previa y autorización explícita.
- **NO eliminar archivos ni directorios** sin confirmación expresa del usuario.
- **NO alterar esquemas de datos o persistencia** sin una migración o respaldo explícito.
- **NO leer, modificar ni exponer archivos `.env`**, claves privadas, tokens o datos personales (PII) en código o logs.
- **NO modificar este archivo (`AGENTS.md`)** bajo ninguna circunstancia sin orden directa del usuario.
