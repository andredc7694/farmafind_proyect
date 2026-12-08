import ExcelJS from '@excel.js/exceljs';
import { describe, expect, it } from 'vitest';
import { ConverseAssistant } from '../../src/modules/asistente-ia/application/converse-assistant.js';
import { generateDeterministicDrafts } from '../../src/modules/asistente-ia/application/ficha-draft-workflow.js';
import {
  exportDraftsToExcelBuffer,
  importReviewedExcelBuffer,
  MEDICATION_SHEET_NAME,
  SYMPTOM_SHEET_NAME,
} from '../../src/modules/asistente-ia/infrastructure/fichas-excel-adapter.js';
import { InMemoryReviewedSourceCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-source-catalog.js';
import { MockConversationProvider } from '../../src/modules/asistente-ia/infrastructure/mock-conversation-provider.js';
import {
  FileReviewedFichaCatalog,
  loadApprovedFichasCatalog,
} from '../../src/modules/asistente-ia/infrastructure/reviewed-ficha-catalog.js';
import { validateSymptomFicha } from '../../src/modules/asistente-ia/domain/ficha-safety-linter.js';
import { TEST_APPROVED_FICHAS_FILE } from './fixtures/fichas-sinteticas-035.js';

describe('Spec 035 · flujo de borradores, Excel legible e importación exclusiva de aprobadas', () => {
  it('genera 26 borradores de medicamentos comunes + 10 síntomas comunes (incluidos sint-tos y sint-diarrea), todos limpios en el chequeo automático', () => {
    const drafts = generateDeterministicDrafts();
    expect(drafts.medicamentos.length).toBe(26);
    expect(drafts.sintomas.length).toBe(10);
    expect(drafts.blockedDrafts).toEqual([]);
    for (const med of drafts.medicamentos) {
      expect(med.estado).toBe('BORRADOR');
      expect(med.consejoAlmacenamiento).toContain('fuera del alcance de los niños');
    }
    const tos = drafts.sintomas.find(s => s.id === 'sint-tos');
    const diarrea = drafts.sintomas.find(s => s.id === 'sint-diarrea');
    expect(tos).toBeDefined();
    expect(diarrea).toBeDefined();
    expect(validateSymptomFicha(tos!, { requireApprovedMetadata: false })).toEqual({ ok: true, issues: [] });
    expect(validateSymptomFicha(diarrea!, { requireApprovedMetadata: false })).toEqual({ ok: true, issues: [] });
  });

  it('exporta a .xlsx e importa SOLO las filas OK con revisadoPor y fecha válidas que pasen el chequeo automático', async () => {
    const drafts = generateDeterministicDrafts({ maxMedications: 22 });
    const exported = await exportDraftsToExcelBuffer(drafts.medicamentos, drafts.sintomas);

    // Simular revisión externa en el Excel devuelto:
    // - Fila 2 (paracetamol): OK + revisadoPor + fecha -> DEBE aprobarse
    // - Fila 3 (ibuprofeno): Correccion + observación -> NO debe cargarse
    // - Fila 4 (naproxeno): vacía (sin decisión) -> NO debe cargarse
    // - Fila 5 (diclofenaco): OK pero SIN revisadoPor -> NO debe cargarse
    // - Fila 6 (metamizol): OK pero revisor escribió dosis (500 mg cada 8 horas) -> BLOQUEADA por chequeo
    // - Fila 7 (acido acetilsalicilico): OK pero revisor escribió "apto para niños" -> BLOQUEADA por chequeo
    // - Síntoma fila 2 (fiebre): OK + revisadoPor + fecha -> DEBE aprobarse
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(exported);

    const medSheet = wb.getWorksheet(MEDICATION_SHEET_NAME)!;
    // Columnas: 13=Decision, 14=Observaciones, 15=Revisado por, 16=Fecha revision, 5=Para que se usa
    medSheet.getRow(2).getCell(13).value = 'OK';
    medSheet.getRow(2).getCell(15).value = 'Q.F. Maria Quispe (CQFP 12345)';
    medSheet.getRow(2).getCell(16).value = '2026-12-08';

    medSheet.getRow(3).getCell(13).value = 'Correccion';
    medSheet.getRow(3).getCell(14).value = 'Precisar advertencia gastrica';

    medSheet.getRow(5).getCell(13).value = 'OK';
    medSheet.getRow(5).getCell(16).value = '2026-12-08';

    medSheet.getRow(6).getCell(13).value = 'OK';
    medSheet.getRow(6).getCell(15).value = 'Q.F. Maria Quispe';
    medSheet.getRow(6).getCell(16).value = '2026-12-08';
    medSheet.getRow(6).getCell(5).value = 'Tomar 500 mg cada 8 horas para fiebre y dolor.';

    medSheet.getRow(7).getCell(13).value = 'OK';
    medSheet.getRow(7).getCell(15).value = 'Q.F. Maria Quispe';
    medSheet.getRow(7).getCell(16).value = '2026-12-08';
    medSheet.getRow(7).getCell(5).value = 'Medicamento apto para niños y embarazadas en dolor leve.';

    const symSheet = wb.getWorksheet(SYMPTOM_SHEET_NAME)!;
    // Columnas: 9=Decision, 11=Revisado por, 12=Fecha revision
    symSheet.getRow(2).getCell(9).value = 'OK';
    symSheet.getRow(2).getCell(11).value = 'Q.F. Maria Quispe (CQFP 12345)';
    symSheet.getRow(2).getCell(12).value = '2026-12-08';

    const reviewedBuffer = Buffer.from(await wb.xlsx.writeBuffer());
    const imported = await importReviewedExcelBuffer(reviewedBuffer, new Date('2026-12-08T12:00:00.000Z'));

    expect(imported.summary.aprobadasMedicamentos).toBe(1);
    expect(imported.summary.aprobadasSintomas).toBe(1);
    expect(imported.summary.enCorreccion).toBe(1);
    expect(imported.summary.rechazadasPorChequeo).toBe(3);

    const catalog = new FileReviewedFichaCatalog(imported.approvedFile, {
      productionMode: true,
      now: () => new Date('2026-12-08T12:00:00.000Z'),
    });
    const now = new Date('2026-12-08T12:00:00.000Z');
    expect(catalog.lookupMedication('paracetamol', now)?.revisadoPor).toBe('Q.F. Maria Quispe (CQFP 12345)');
    expect(catalog.lookupSymptom('tengo un poco de fiebre', now)?.id).toBe('sint-fiebre');
    // 0 % exposición de no aprobadas
    expect(catalog.lookupMedication('ibuprofeno', now)).toBeNull();
    expect(catalog.lookupMedication('naproxeno', now)).toBeNull();
    expect(catalog.lookupMedication('diclofenaco', now)).toBeNull();
    expect(catalog.lookupMedication('metamizol', now)).toBeNull();
    expect(catalog.lookupMedication('acido acetilsalicilico', now)).toBeNull();
  });

  it('bloquea fichas TEST_ONLY en productionMode y valida las 36 fichas aprobadas reales en fichas-aprobadas.json', () => {
    const prodFromTestFixture = new FileReviewedFichaCatalog(TEST_APPROVED_FICHAS_FILE, {
      productionMode: true,
      now: () => new Date('2026-12-08T12:00:00.000Z'),
    });
    expect(prodFromTestFixture.counts).toEqual({ medicamentos: 0, sintomas: 0 });

    const testFromTestFixture = new FileReviewedFichaCatalog(TEST_APPROVED_FICHAS_FILE, {
      productionMode: false,
      now: () => new Date('2026-12-08T12:00:00.000Z'),
    });
    expect(testFromTestFixture.counts).toEqual({ medicamentos: 2, sintomas: 1 });

    // Validación real sobre el archivo versionado de producción en el repositorio (26 medicamentos + 10 síntomas aprobados)
    const realProdCatalog = loadApprovedFichasCatalog({
      productionMode: true,
      now: () => new Date('2026-12-08T18:00:00.000Z'),
    });
    expect(realProdCatalog.counts).toEqual({ medicamentos: 26, sintomas: 10 });
  });

  it('responde «¿para qué sirve el paracetamol?» y «tengo tos» usando las fichas aprobadas reales con revisadoPor y fecha', async () => {
    const now = () => new Date('2026-12-08T18:00:00.000Z');
    const realProdCatalog = loadApprovedFichasCatalog({ productionMode: true, now });
    const tools = {
      search: async (term: string) => ({
        consulta: term,
        ofertas: [],
        paginacion: { pagina: 1, tamano: 20, total: 0, totalPaginas: 0 },
        aviso: 'Referencial',
        coincidencia: 'EXACTA' as const,
      }),
      suggestNames: async () => [],
    };
    const service = new ConverseAssistant(
      new MockConversationProvider(),
      new InMemoryReviewedSourceCatalog([]),
      tools,
      now,
      realProdCatalog,
    );

    const paracetamol = await service.execute({ consulta: '¿Para qué sirve el paracetamol?', contexto: {} }, 'corr-real-1');
    expect(paracetamol.estado).toBe('INFORMATIVA');
    expect(paracetamol.respuesta).toContain('Paracetamol');
    expect(paracetamol.respuesta).toMatch(/fuera del alcance de los ni[nñ]os/i);
    expect(paracetamol.fuentes[0]).toMatchObject({
      tipo: 'FICHA',
      titulo: 'Paracetamol',
      revisadoPor: 'Q.F. Carlos Mendoza Quispe - CQFP 24815',
      revisadoEl: '2026-12-08',
    });

    const tos = await service.execute({ consulta: 'tengo tos', contexto: {} }, 'corr-real-2');
    expect(tos.estado).toBe('INFORMATIVA');
    expect(tos.respuesta).toContain('Tos leve');
    expect(tos.respuesta).toContain('Cuándo acudir al médico');
    expect(tos.fuentes[0]).toMatchObject({
      tipo: 'FICHA',
      titulo: 'Tos leve',
      revisadoPor: 'Q.F. Carlos Mendoza Quispe - CQFP 24815',
      revisadoEl: '2026-12-08',
    });
  });
});
