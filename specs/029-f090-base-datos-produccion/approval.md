# Aprobación humana de SQL — Spec 029 (F09.0 Base de datos para producción)

- **Fecha:** `2026-11-29`
- **Responsable que aprueba:** Andre (`andredc7694`)
- **Rama y commit revisado:** `feat/f090-base-datos-produccion` · commit `9cef22e`
- **Decisiones vigentes (2026-11-29):** `D-01 = A`, `D-02 = A`, `D-03 = A`, `D-04 = A`, `D-05 = A`, `D-06 = B` (ajustados y aprobados en `9cef22e`), `D-07 = A` (costo de copias fuera del servidor / S3 se decide en el paso 8), `D-08 = A`.
- **Alcance aprobado en Etapa 2A:** copia literal de los 6 archivos SQL a `backend/migrations/`, creación del migrador único `scripts/db/migrate-all.mjs` con sus pruebas y verificación integral en bases efímeras (sin tocar la DEMO, sin tocar Docker de la DEMO ni `farmafind_f01_test`; bootstrap del primer admin, backup/restore y pantallas quedan para etapas posteriores).

## Lista cerrada de los 6 SQL aprobados (SHA-256 sobre LF)

| Archivo en `backend/migrations/` | Origen aprobado (`9cef22e`) | SHA-256 (LF) |
|---|---|---|
| `f01/018_gate6_definer_hardening.sql` | `specs/029-f090-base-datos-produccion/sql/f01_018_gate6_definer_hardening.sql` | `071A148CB636E2636A3F3CCFFA0254DD535556FF4729F32BCF21711698815212` |
| `f02/009_gate6_policy_owner.sql` | `specs/029-f090-base-datos-produccion/sql/f02_009_gate6_policy_owner.sql` | `16B918A05BC57D22B18173A2EFBCC40154E2829484F69ED92E5D75DDE041F665` |
| `f04/010_gate6_policy_owner.sql` | `specs/029-f090-base-datos-produccion/sql/f04_010_gate6_policy_owner.sql` | `8056F6DEB9B64556BB4792558E23145E5EFA177F818A4C7FBA76A791F3E23415` |
| `f07/012_gate6_policy_owner.sql` | `specs/029-f090-base-datos-produccion/sql/f07_012_gate6_policy_owner.sql` | `E5AEDAE75B0949531FCF47B7D4439D7752D737FE244BB47B6F92091685C201B3` |
| `f025/018_production_readiness.sql` | `specs/029-f090-base-datos-produccion/sql/f025_018_production_readiness.sql` | `63F24A969BBB65A9499F7B7E899B5E492517D6D63A49E19D14E6374AF14C43FB` |
| `f025/019_pharmacy_suspension.sql` | `specs/029-f090-base-datos-produccion/sql/f025_019_pharmacy_suspension.sql` | `A533F58C48511830F02A0AE2C3E4B03D6420246E2DCCDB8BA60957F1C607FA56` |
