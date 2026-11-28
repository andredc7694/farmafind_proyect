# Aprobaciones 028 — F08.3 · Formularios de dirección y confirmaciones

## 2026-11-28 · Pedido de Andre
Bloque B, solo frontend (sin SQL, migraciones, backend nuevo ni cambios de contrato): dirección precargada y aviso tras enviar en «Mi farmacia», mapa más grande y centrado, «Registrar mi farmacia» con listas, confirmación de guardado en «Mi perfil». Rama `feat/f083-formularios-direccion` en `.cache/wt-feat-f083-formularios-direccion`; spec 028.

## 2026-11-28 · Aprobación (T001)
- Andre: «Apruebo spec.md, plan.md y tasks.md de la spec 028 (commit 3220490). Marca T001 como aprobada con fecha 2026-11-28 y sube la rama con push (sin PR)».
- Decisiones:
  - **D-01 = B**: la provincia o ciudad («Huamanga»), no el distrito. Condición: comprobar antes cómo se usa la ciudad en la búsqueda limitada (F07.2) y en «farmacias por ciudad»; si un distrito pudiera sacar a la farmacia de esas búsquedas, B es obligatoria; si debería ser otra cosa, detenerse y explicar.
  - **D-02 = A**: aviso y botón «Corregir la propuesta»; la nueva propuesta reemplaza a la pendiente como ya hace F07.2 («Reemplazada»), sin duplicados.
  - **D-03 = A**: «✓ Enviado» en Correo y «✓ Guardado» en las demás tarjetas.
  - **D-04 = A**: el aviso dura 6 segundos.
  - **D-05 = A**: valores que coinciden con la lista salvo mayúsculas o tildes se muestran elegidos y se guardan con la escritura de la lista solo si la persona guarda.
- Autoriza: implementar todas las tareas, commits locales por grupo probado, push de la rama (sin PR), copia 3001/5174 con datos ficticios. No tocar la DEMO.
