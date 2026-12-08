# Specification Quality Checklist: FarmaIA con fichas revisadas (Spec 035)

**Purpose**: Validate specification completeness, decisions (`D-01`–`D-05`), expanded non-clinical scope, and amended v3.1.0 proposal before Andre's final sign-off for Stage 2  
**Created**: 2026-12-08  
**Updated**: 2026-12-08  
**Feature**: [spec.md](file:///c:/Users/andre/Desktop/farmafind_proyect/.cache/wt-035-farmaia-fichas/specs/035-farmaia-fichas/spec.md)

## Content Quality

- [x] Focused on user value, clinical safety, and business governance needs
- [x] Written clearly in Spanish for non-technical stakeholders (Andre and external reviewer)
- [x] All mandatory sections completed (User Scenarios, Edge Cases, Requirements, Key Entities, Success Criteria, Decisions, Assumptions)
- [x] Stage 1 strictly documentation-only (zero production code, zero SQL, `.specify/memory/constitution.md` untouched)

## Requirement Completeness

- [x] All decisions (`D-01`–`D-05`) recorded with Andre's answers (`D-01=A`, `D-02=A` with XIX fix, `D-03=A`, `D-04=A`, `D-05=B` concurrency cap 2/instance + fixed chat notice)
- [x] Expanded non-clinical scope explicitly specified: (a) same-presentation cheaper price comparison (exact active ingredient + concentration + known dosage form, from PostgreSQL, excluding `"Por completar"` and deactivated products, never recommending switching); (b) general storage and expiry-date advice; (c) prescription status per leaflet + suggested pharmacy with opening hours when in DB
- [x] Prohibitions strictly preserved and covered by automated linter on **both leaflets and expanded text**: dosage, diagnosis, combining medications, recommending for children/babies or pregnant/nursing users, cure promises
- [x] Constitutional amendment proposal `v3.1.0` corrected to clarify in Principle XIX that showing products with the same active ingredient, concentration, and dosage form as a price comparison is NOT "substituting medications" (still NOT applied)
- [x] Planned tests include every required case: same-presentation cheaper with real prices, product without active ingredient excluded, deactivated product excluded, different concentration/form excluded, storage advice present, expanded text free of dosage/diagnosis/combining/children/pregnancy/cure promises, concurrency cap 2, Excel roundtrip, and E2E on `3001/5174`

## Feature Readiness

- [x] All functional requirements (`F035-FR-001`–`F035-FR-016`) mapped cleanly to tasks (`T001`–`T024`)
- [x] Zero new SQL confirmed (`D-01 = A`) and zero new dependencies (`@excel.js/exceljs` already present)
- [x] Ready for Andre's final review of the corrected `v3.1.0` amendment before starting Stage 2
