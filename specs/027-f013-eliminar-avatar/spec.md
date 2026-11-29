# Spec 027 — F01.3 · Eliminar el avatar del perfil

**Rama:** `feat/f013-eliminar-avatar` (desde `main` `275154e`) · **Fecha:** 2026-11-28 · **Estado:** **APROBADA por Andre el 2026-11-28** (spec, plan y tasks del commit `5f4670d`, los dos SQL por hash y D-01 = rechazar con 400). Detalle en `approval.md`.
**Decisión de origen:** Andre, 2026-11-28: «Eliminar por completo el avatar del perfil: base de datos, backend, contrato, pruebas y pantalla. No debe quedar ninguna existencia ni relación del avatar».
**Enmienda de:** F01.1 (`specs/014-f011-identidad-personal`), F011-FR-013 (parte «avatar opcional»), D-10 de su `research.md`, su `data-model.md` (`avatar_preset`) y la tarea T047 (parte «avatar predefinido»). **Esos documentos no se reescriben:** esta spec indica que la parte del avatar queda **reemplazada**.

## Qué se construye
- **F013-FR-001** La base de datos no guarda avatar: se borran la columna `f01.perfil_usuario.avatar_preset` y su CHECK, y se retira del permiso UPDATE por columna de `f01_runtime`.
- **F013-FR-002** Las funciones del perfil no lo leen, no lo devuelven y no lo aceptan: `f01.get_own_profile()` (cambia su RETURNS TABLE) y `f01.update_own_profile(jsonb)` (solo cinco claves). Conservan dueño, SECURITY DEFINER, `search_path` y permisos.
- **F013-FR-003** No cambia ninguna política RLS ni ningún otro permiso; la migración lo comprueba y se revierte entera si algo cambia.
- **F013-FR-004** La API `GET /api/v1/me/profile` ya no devuelve `avatarPreset`; `PATCH /api/v1/me/profile` con `avatarPreset` (cualquier valor, también `null`) responde **400** sin guardar nada (D-01, recomendación A).
- **F013-FR-005** Contrato enmendado en `specs/027-f013-eliminar-avatar/contracts/identity-staff.openapi.yaml` (0.2.0-draft) sin `avatarPreset`; `verify:contracts` usa este archivo. El de la spec 014 se conserva como antecedente.
- **F013-FR-006** «Mi perfil» no muestra ni envía nada del avatar.
- **F013-FR-007** Los valores de avatar existentes **se pierden** (en la DEMO: 2 de 3 perfiles; en su base técnica: 0 de 2; lectura del 2026-11-28).

## Fuera de alcance
- El ícono del asistente (`chat-avatar` en `ChatBubble.jsx` y `style.css`): no tiene relación con el perfil y no se toca.
- Aplicar el SQL a la DEMO (`farmafind_f01_test_d0570879cf41`, `…0e5a2f669e60`) o a `farmafind_f01_test`: solo después de la aprobación de Andre, con el plan de `plan.md`.

## Criterios de éxito
- **SC-001** En una base migrada no existe ninguna columna, CHECK, permiso ni función que mencione el avatar.
- **SC-002** Políticas RLS, RLS/FORCE, dueños, seguridad, `search_path` y permisos de todas las funciones, permisos de tabla y de columna (salvo el avatar), índices, disparadores, vistas, roles y el resto de los datos de perfil quedan idénticos.
- **SC-003** `f01:rls`, las pruebas de identidad y las del frontend pasan.

## Decisión (resuelta el 2026-11-28: **A, rechazar con 400**)
- **D-01 · ¿Qué hace la API si llega `avatarPreset`?**
  - **A (recomendada): 400.** El contrato `ProfileUpdate` tiene `additionalProperties: false`, el validador ya rechaza cualquier clave desconocida (rol, permisos, estado…) y la función SQL también la rechaza. Es coherente con F011-FR-014 y no deja una puerta silenciosa.
  - B: ignorarla. Exige una excepción en el validador y en el contrato, y oculta a un cliente viejo que su dato no se guarda.
