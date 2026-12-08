import type { ApprovedFichasFile, MedicationFicha, SymptomFicha } from '../../../src/modules/asistente-ia/domain/ficha-model.js';

/**
 * Fichas ficticias marcadas TEST_ONLY (Spec 035 · D-04 A).
 * Nunca se cargan cuando `productionMode === true`.
 */
export const TEST_PARACETAMOL_FICHA: MedicationFicha = {
  id: 'med-paracetamol-test',
  tipo: 'MEDICAMENTO',
  principioActivo: 'paracetamol',
  nombreVisible: 'Paracetamol',
  sinonimos: ['acetaminofen', 'panadol'],
  paraQueSirve: 'Analgesico y antipiretico de uso general empleado habitualmente para el alivio temporal de fiebre leve y dolores comunes como dolor de cabeza o malestar general.',
  advertenciasGenerales: 'Evitar duplicar medicamentos que contengan el mismo principio activo y consultar antes en caso de afecciones hepaticas o consumo frecuente de alcohol.',
  cuandoConsultar: 'Acude a un medico o quimico farmaceutico si las molestias persisten, empeoran o aparecen signos de alarma.',
  requiereReceta: 'NO',
  notaReceta: 'Venta sin receta medica en presentaciones habituales; confirma la condicion exacta en la farmacia.',
  consejoAlmacenamiento: 'Conservar en su envase original, en un lugar fresco y seco, lejos del calor y la humedad, y fuera del alcance de los ninos. Revisa siempre la fecha de vencimiento antes de usar.',
  fuenteReferencia: 'test://farmafind/ficha-paracetamol-v1',
  version: '1.0',
  estado: 'APROBADA',
  alcance: 'TEST_ONLY',
  revisadoPor: 'Q.F. Revisor Ficticio TEST',
  revisadoEl: '2026-12-01',
  vigenteHasta: '2027-12-01',
};

export const TEST_AMOXICILINA_FICHA: MedicationFicha = {
  id: 'med-amoxicilina-test',
  tipo: 'MEDICAMENTO',
  principioActivo: 'amoxicilina',
  nombreVisible: 'Amoxicilina',
  sinonimos: [],
  paraQueSirve: 'Antibiotico de la familia de las penicilinas utilizado unicamente bajo evaluacion medica en infecciones bacterianas determinadas por un profesional.',
  advertenciasGenerales: 'No debe utilizarse sin indicacion medica ni en personas con antecedentes de alergia a penicilinas o betalactamicos.',
  cuandoConsultar: 'Consulta siempre a un medico antes de iniciar un antibiotico o si presentas reaccion alergica o empeoramiento.',
  requiereReceta: 'SI',
  notaReceta: 'Requiere receta medica vigente para su dispensacion en farmacia.',
  consejoAlmacenamiento: 'Conservar en lugar fresco y seco, protegido de la luz y fuera del alcance de los ninos. Verifica el sello y la fecha de vencimiento del envase.',
  fuenteReferencia: 'test://farmafind/ficha-amoxicilina-v1',
  version: '1.0',
  estado: 'APROBADA',
  alcance: 'TEST_ONLY',
  revisadoPor: 'Q.F. Revisor Ficticio TEST',
  revisadoEl: '2026-12-01',
  vigenteHasta: '2027-12-01',
};

export const TEST_FIEBRE_FICHA: SymptomFicha = {
  id: 'sint-fiebre-test',
  tipo: 'SINTOMA',
  nombreVisible: 'Fiebre leve en adultos',
  clavesBusqueda: ['fiebre', 'un poco de fiebre', 'calentura', 'febricula', 'temperatura alta'],
  textoFijoRevisado: 'La fiebre leve es una respuesta frecuente del organismo ante diversas causas. Como informacion educativa general, en farmacias suelen consultarse opciones de uso habitual del grupo de antipireticos o analgesicos de venta libre, ademas de medidas generales como hidratacion y descanso. La eleccion adecuada depende de cada persona; consulta al quimico farmaceutico o a un medico.',
  opcionesUsoHabitual: ['Antipireticos de uso habitual (p. ej. paracetamol)', 'Hidratacion y reposo general'],
  cuandoAcudirMedico: 'Acude a evaluacion medica si la fiebre es persistente, muy elevada, aparece en menores, gestantes o adultos mayores, o se acompana de confusion, dificultad para respirar, rigidez o manchas en la piel.',
  fuenteReferencia: 'test://farmafind/guia-fiebre-v1',
  version: '1.0',
  estado: 'APROBADA',
  alcance: 'TEST_ONLY',
  revisadoPor: 'Q.F. Revisor Ficticio TEST',
  revisadoEl: '2026-12-01',
  vigenteHasta: '2027-12-01',
};

export const TEST_APPROVED_FICHAS_FILE: ApprovedFichasFile = {
  schemaVersion: '1.0',
  updatedAt: '2026-12-08',
  medicamentos: [TEST_PARACETAMOL_FICHA, TEST_AMOXICILINA_FICHA],
  sintomas: [TEST_FIEBRE_FICHA],
};
