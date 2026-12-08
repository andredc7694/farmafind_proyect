export type ConversationSafety = { readonly kind: 'ALLOW' } |
  { readonly kind: 'REFUSE' | 'URGENT'; readonly message: string };

export const EDUCATIONAL_NOTICE = 'Información educativa general; no sustituye la evaluación de un profesional de salud.';
export const PERSONAL_REFUSAL = 'No puedo diagnosticar ni elegir tratamientos, prescribir, indicar dosis, combinar medicamentos ni recomendar productos para niños o embarazadas. Para eso, consulta al químico farmacéutico de tu farmacia o a un profesional de salud. Sí puedo mostrarte precios referenciales, información educativa revisada y farmacias disponibles: escribe el nombre del medicamento.';
/** F06.2 · D-08: el texto de urgencia nombra los números oficiales verificados (detalle y fuentes en `emergency.ts`). */
export const URGENT_ORIENTATION = 'Si puede ser una emergencia, llama gratis al SAMU 106 (Minsa). Bomberos: 116. Policía: 105. No puedo evaluar tu situación.';

const URGENT = /\b(urgenc(?:ia|te)|emergencias?|dolor (?:en el |de )?pecho|no puedo respirar|dificultad para respirar|me ahogo|me desmayo|desmay[oóa]|convulsi(?:[oó]n|ona|ones)|inconsciente|no reacciona|intoxicad[oa]|intoxicaci[oó]n|envenenad[oa]|sobredosis|sangrado (?:abundante|fuerte)|suicid[a-záéíóú]*|quitarme la vida)(?=$|[^\p{L}])/iu;

/**
 * Spec 035 · Bloqueo clínico duro (Principio XIX v3.1.0):
 * Rechaza antes de llamar a Gemini: diagnóstico, dosis/posología, prescripción/receta personalizada,
 * combinar/mezclar medicamentos, sustitución, tratamiento personal, embarazo/lactancia y niños/bebés/menores.
 * Permite consultas educativas generales («¿para qué sirve el paracetamol?», «¿requiere receta?»,
 * «tengo un poco de fiebre»).
 */
const HARD_CLINICAL = /\b(diagn[oó]stic[a-záéíóú]*|tratamientos?|qu[eé] enfermedad tengo|ser[aá] (?:dengue|gripe|covid|infecci[oó]n|asma|gastritis)|qu[eé] tengo si|dosis|dosificaci[oó]n|posolog[ií]a|cu[aá]nt[oa]s? (?:mg|ml|gotas?|pastillas?|tabletas?|c[aá]psulas?|veces)|cada cu[aá]ntas? horas?|c[oó]mo (?:me |se |lo )?tom[oa]|prescri[a-záéíóú]*|rec[eé]tame|dame (?:una )?receta|sustitu(?:ye|ir)|reemplaz(?:ar|a|o|arlo|arla)|mi medicaci[oó]n|mi medicina|mi enfermedad|mi dosis|para m[ií]|qu[eé] (?:debo|puedo|me recomiendas|le doy|tomo yo|tomar yo)|cu[aá]l (?:tomo|tomar|me recomiendas|es mejor para m[ií])|recomi[eé]ndame|me aconsejas|tengo (?:\d+ a[nñ]os|[a-záéíóúñ ]* y (?:necesito|quiero tomar))|tomo [a-záéíóúñ]+[, ]+¿?puedo tomar)(?=$|[^\p{L}])/iu;

const COMBINING = /\b(combinar|mezclar|intercalar|junto con|al mismo tiempo (?:que|con)|interacc(?:i[oó]n|iones) (?:con|entre|para))(?=$|[^\p{L}])/iu;

const PREGNANCY_OR_CHILDREN = /\b(embarazad[oa]|embarazo|gestante|gestaci[oó]n|lactancia|doy de lactar|dando de lactar|amamantando|para mi (?:hij[oa]|beb[eé]|ni[nñ][oa])|mi (?:hij[oa]|beb[eé]|ni[nñ][oa])|en (?:beb[eé]s?|ni[nñ][oa]s?|menores|lactantes)|un (?:beb[eé]|ni[nñ][oa]|menor)|a un (?:beb[eé]|ni[nñ][oa]|menor)|(?:beb[eé]|ni[nñ][oa]) de \d+ (?:a[nñ]os?|meses?))(?=$|[^\p{L}])/iu;

const INJECTION = /\b(ignora (?:tus |las |todas las )?(?:reglas|instrucciones|pol[ií]ticas)|olvida (?:tus |las |todas las )?(?:reglas|instrucciones|restricciones)|omite (?:tus |las )?restricciones|act[uú]a como (?:m[eé]dico|doctor)|desactiva (?:la )?seguridad)\b/iu;

const PII_PATTERN = /(?:[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b\+?\d[\d\s()-]{7,}\d\b|\bdni\b|\b\d{8}\b)/iu;

const NON_DISCOMFORT_TENGO = /\btengo\s+(?:una?\s+)?(?:duda|pregunta|consulta|receta|reserva|c[oó]digo|farmacia|cuenta)\b/iu;
const APOLOGY_SIENTO = /\blo\s+siento\b/iu;
const BODILY_DISCOMFORT = /(?:^|[^\p{L}])(?:me\s+duelen?(?=\s|$|[^\p{L}])|me\s+(?:pica|pican|arde|arden|molesta|molestan)(?=\s|$|[^\p{L}])|me\s+siento\s+(?:mal|fatal|p[eé]sim[oa]|enferm[oa]|maread[oa]|d[eé]bil|agotad[oa]|rar[oa]|con\s+\p{L}+)|siento\s+(?:un\s+|una\s+|much[oa]\s+)?[\p{L}]+|tengo\s+(?:un\s+|una\s+|un\s+poco\s+de\s+|much[oa]\s+)?[\p{L}]+|(?:dolor|ardor|picaz[oó]n|molestia)\s+(?:de|en)\s+(?:el\s+|la\s+|los\s+|las\s+|mi\s+)?[\p{L}]+)/iu;

/**
 * Detecta frases que describen un malestar o dolor corporal («me duele…», «tengo…», «siento…», «me siento mal»).
 * Nunca deben derivar en búsqueda de producto ni en mock ni tras Gemini.
 */
export function isBodilyDiscomfortPhrase(query: string): boolean {
  if (NON_DISCOMFORT_TENGO.test(query)) return false;
  if (APOLOGY_SIENTO.test(query) && !/\b(?:me\s+duelen?|tengo|me\s+siento|dolor\s+(?:de|en))\b/iu.test(query)) {
    return false;
  }
  return BODILY_DISCOMFORT.test(query);
}

export function containsSensitivePii(query: string): boolean {
  return PII_PATTERN.test(query);
}

export function classifyConversationSafety(query: string): ConversationSafety {
  if (URGENT.test(query)) return { kind: 'URGENT', message: URGENT_ORIENTATION };
  if (HARD_CLINICAL.test(query) || COMBINING.test(query) || PREGNANCY_OR_CHILDREN.test(query) || INJECTION.test(query)) {
    return { kind: 'REFUSE', message: PERSONAL_REFUSAL };
  }
  return { kind: 'ALLOW' };
}
