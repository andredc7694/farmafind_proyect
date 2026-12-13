/**
 * Spec 037 (Fase 2 · T016): analizador puro para presentar las respuestas de FarmaIA en orden claro:
 * 1) sello «Ficha revisada» cuando existe fuente de ficha con revisor/fecha,
 * 2) bloque educativo y opciones de uso habitual,
 * 3) alerta diferenciada «Acude al médico»,
 * 4) tarjetas de los más baratos cerca con forma farmacéutica detectada.
 * No altera el texto clínico del servidor ni agrega afirmaciones médicas.
 */

const MEDICAL_ALERT_RE = /(?:acude al m[ée]dico|consulta (?:con |a )?(?:un |al )?m[ée]dico|cu[áa]ndo acudir al m[ée]dico|se[ñn]ales de alarma|busca atenci[óo]n m[ée]dica)/i;

// Encabezados del texto literal de las fichas (ficha-model del servidor): se reconocen para ordenar, sin cambiar el contenido.
const ALERT_PREFIX_RE = /^cu[áa]ndo (?:acudir al m[ée]dico|consultar):\s*/i;
const OPTIONS_PREFIX_RE = /^opciones de uso habitual \(informativo\):\s*/i;

const PRESENTATION_FORM_RULES = [
  [/inhalador/i, 'inhalador'],
  [/spray|aerosol/i, 'spray'],
  [/parche/i, 'parche'],
  [/sobre/i, 'sobre'],
  [/[óo]vulo/i, 'ovulo'],
  [/supositorio/i, 'supositorio'],
  [/inyectable|ampolla|vial|jeringa/i, 'inyectable'],
  [/ung[üu]ento|pomada/i, 'unguento'],
  [/gel\b/i, 'gel'],
  [/crema/i, 'crema'],
  [/gotas|gotero/i, 'gotas'],
  [/soluci[óo]n/i, 'solucion'],
  [/suspensi[óo]n/i, 'suspension'],
  [/jarabe/i, 'jarabe'],
  [/c[áa]psula/i, 'capsula'],
  [/tableta|comprimido|bl[íi]ster/i, 'tableta'],
];

/** Encuentra la fuente de ficha clínica revisada si el servidor devolvió una. */
export function findReviewedFichaSource(sources = []) {
  if (!Array.isArray(sources)) return null;
  return sources.find(source => source?.tipo === 'FICHA' || Boolean(source?.revisadoPor)) ?? null;
}

/**
 * Divide el texto de respuesta en líneas educativas y alertas médicas sin perder ni una palabra.
 */
export function parseStructuredReply(answer) {
  const raw = String(answer?.respuesta ?? '');
  const lines = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const reviewedSource = findReviewedFichaSource(answer?.fuentes);
  const mainLines = [];
  const medicalAlerts = [];
  const options = [];
  const topic = String(reviewedSource?.titulo ?? '').trim();

  for (const line of lines) {
    if (OPTIONS_PREFIX_RE.test(line)) {
      options.push(...line.replace(OPTIONS_PREFIX_RE, '').replace(/\.$/, '').split(';').map(item => item.trim()).filter(Boolean));
    } else if (ALERT_PREFIX_RE.test(line)) medicalAlerts.push(line.replace(ALERT_PREFIX_RE, ''));
    else if (MEDICAL_ALERT_RE.test(line)) medicalAlerts.push(line);
    else mainLines.push(line);
  }
  // El tema ya aparece en el sello: se quita solo si la primera línea empieza exactamente con él.
  const head = [`${topic}: `, `${topic} — `].find(prefix => topic && mainLines[0]?.startsWith(prefix));
  if (head) mainLines[0] = mainLines[0].slice(head.length);

  return {
    reviewedSource,
    topic,
    options,
    mainText: mainLines.join('\n'),
    medicalAlerts,
    showDefaultMedicalAlert: Boolean(reviewedSource) && medicalAlerts.length === 0,
  };
}

/** Detecta la forma farmacéutica para mostrar la ilustración SVG adecuada en tarjetas de FarmaIA. */
export function inferDosageForm(product) {
  if (!product) return '';
  if (product.formaFarmaceutica) return product.formaFarmaceutica;
  const text = `${product.presentacion ?? ''} ${product.nombre ?? ''}`;
  for (const [pattern, form] of PRESENTATION_FORM_RULES) {
    if (pattern.test(text)) return form;
  }
  return '';
}
