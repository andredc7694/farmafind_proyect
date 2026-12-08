import { normalizeSearchText } from '../../busqueda/contracts/public-search-text.js';
import {
  DEFAULT_STORAGE_ADVICE,
  type ApprovedFichasFile,
  type MedicationFicha,
  type RecetaCondicion,
  type SymptomFicha,
} from '../domain/ficha-model.js';
import {
  validateMedicationFicha,
  validateSymptomFicha,
  type FichaSafetyIssue,
} from '../domain/ficha-safety-linter.js';

/**
 * Spec 035 · Flujo puro de borradores (20-30 medicamentos comunes + molestias comunes)
 * e importación exclusiva de filas marcadas OK con revisor y fecha.
 * Ningún borrador se publica jamás sin aprobación externa y chequeo automático.
 */

interface MedicationSeed {
  readonly id: string;
  readonly principioActivo: string;
  readonly nombreVisible: string;
  readonly sinonimos: readonly string[];
  readonly paraQueSirve: string;
  readonly advertenciasGenerales: string;
  readonly cuandoConsultar: string;
  readonly requiereReceta: RecetaCondicion;
  readonly notaReceta: string;
}

interface SymptomSeed {
  readonly id: string;
  readonly nombreVisible: string;
  readonly clavesBusqueda: readonly string[];
  readonly textoFijoRevisado: string;
  readonly opcionesUsoHabitual: readonly string[];
  readonly cuandoAcudirMedico: string;
}

const DEFAULT_MED_SOURCE = 'Referencia borrador interno (DIGEMID / Petitorio Nacional) — pendiente de revisión profesional';
const DEFAULT_SYM_SOURCE = 'Referencia borrador interno (orientación sanitaria general) — pendiente de revisión profesional';

const COMMON_MEDICATION_SEEDS: readonly MedicationSeed[] = [
  {
    id: 'med-paracetamol',
    principioActivo: 'paracetamol',
    nombreVisible: 'Paracetamol',
    sinonimos: ['acetaminofen', 'panadol'],
    paraQueSirve: 'Analgésico y antipirético de uso general empleado habitualmente para el alivio temporal de fiebre leve y dolores comunes como dolor de cabeza o malestar general.',
    advertenciasGenerales: 'Evitar duplicar productos que contengan el mismo principio activo y consultar antes si existen afecciones hepáticas o consumo frecuente de alcohol.',
    cuandoConsultar: 'Acude a un médico o químico farmacéutico si el malestar persiste, empeora o aparecen signos de alarma.',
    requiereReceta: 'NO',
    notaReceta: 'Venta sin receta médica en presentaciones habituales; confirma la condición en la farmacia.',
  },
  {
    id: 'med-ibuprofeno',
    principioActivo: 'ibuprofeno',
    nombreVisible: 'Ibuprofeno',
    sinonimos: ['advil', 'doloral'],
    paraQueSirve: 'Antiinflamatorio no esteroideo (AINE) utilizado generalmente para aliviar dolores leves a moderados, molestias musculares y fiebre.',
    advertenciasGenerales: 'Puede irritar la mucosa gástrica; consultar previamente ante gastritis, úlcera, hipertensión, problemas renales o antecedentes de alergia a AINE.',
    cuandoConsultar: 'Consulta a un profesional de salud si aparece dolor abdominal, reacción alérgica o si los síntomas no mejoran.',
    requiereReceta: 'SEGUN_PRESENTACION',
    notaReceta: 'Algunas concentraciones se dispensan sin receta y otras requieren receta médica; confirma en farmacia.',
  },
  {
    id: 'med-naproxeno',
    principioActivo: 'naproxeno',
    nombreVisible: 'Naproxeno',
    sinonimos: ['apronax', 'flanax'],
    paraQueSirve: 'Antiinflamatorio no esteroideo empleado habitualmente para aliviar dolor e inflamación leve a moderada en músculos o articulaciones.',
    advertenciasGenerales: 'Precaución en personas con gastritis, úlcera gástrica, enfermedad renal, afecciones cardiovasculares o hipersensibilidad a antiinflamatorios.',
    cuandoConsultar: 'Busca orientación médica si presentas acidez intensa, hinchazón, sangrado o dolor persistente.',
    requiereReceta: 'SEGUN_PRESENTACION',
    notaReceta: 'Según concentración y presentación puede requerir receta médica; verifica con el farmacéutico.',
  },
  {
    id: 'med-diclofenaco',
    principioActivo: 'diclofenaco',
    nombreVisible: 'Diclofenaco',
    sinonimos: ['voltaren', 'doloflam'],
    paraQueSirve: 'Antiinflamatorio no esteroideo utilizado para el manejo del dolor y la inflamación musculoesquelética o articular.',
    advertenciasGenerales: 'Requiere precaución ante problemas gástricos, hepáticos, renales o cardiovasculares y alergia previa a antiinflamatorios.',
    cuandoConsultar: 'Acude a un médico si el dolor es intenso, recurrente o si notas molestias digestivas o cutáneas.',
    requiereReceta: 'SEGUN_PRESENTACION',
    notaReceta: 'Presentaciones tópicas suelen ser de venta libre y presentaciones orales o inyectables requieren receta.',
  },
  {
    id: 'med-metamizol',
    principioActivo: 'metamizol',
    nombreVisible: 'Metamizol',
    sinonimos: ['dipirona', 'antalgina'],
    paraQueSirve: 'Analgésico y antipirético utilizado para el alivio de dolor agudo moderado a intenso y fiebre que no cede con otras medidas generales.',
    advertenciasGenerales: 'Debe evitarse en personas con antecedentes de alergia a pirazolonas o alteraciones hematológicas; requiere especial vigilancia ante signos de alergia.',
    cuandoConsultar: 'Consulta de inmediato a un médico si aparece erupción cutánea, fiebre persistente, dolor de garganta inusual o malestar intenso.',
    requiereReceta: 'SI',
    notaReceta: 'Requiere receta médica para su dispensación en farmacia.',
  },
  {
    id: 'med-acido-acetilsalicilico',
    principioActivo: 'acido acetilsalicilico',
    nombreVisible: 'Ácido acetilsalicílico',
    sinonimos: ['aspirina'],
    paraQueSirve: 'Medicamento con acción analgésica, antipirética y antiagregante plaquetaria según la indicación determinada por un profesional de salud.',
    advertenciasGenerales: 'Puede causar irritación gástrica y aumentar el riesgo de sangrado; requiere evaluación previa ante úlcera, asma o trastornos de coagulación.',
    cuandoConsultar: 'Consulta al médico ante sangrado inusual, dolor estomacal persistente o antes de usarlo de forma prolongada.',
    requiereReceta: 'SEGUN_PRESENTACION',
    notaReceta: 'Algunas presentaciones requieren evaluación y receta médica; consulta en la farmacia.',
  },
  {
    id: 'med-amoxicilina',
    principioActivo: 'amoxicilina',
    nombreVisible: 'Amoxicilina',
    sinonimos: ['amoxal'],
    paraQueSirve: 'Antibiótico betalactámico empleado únicamente bajo evaluación médica para tratar infecciones bacterianas específicas.',
    advertenciasGenerales: 'No tiene efecto contra virus como el resfriado común; no debe utilizarse en personas con alergia conocida a penicilinas.',
    cuandoConsultar: 'Acude siempre al médico antes de usar un antibiótico o si aparece sarpullido, picazón o diarrea persistente.',
    requiereReceta: 'SI',
    notaReceta: 'Requiere receta médica vigente en todas sus presentaciones.',
  },
  {
    id: 'med-azitromicina',
    principioActivo: 'azitromicina',
    nombreVisible: 'Azitromicina',
    sinonimos: [],
    paraQueSirve: 'Antibiótico del grupo de los macrólidos indicado únicamente por un médico para determinadas infecciones bacterianas.',
    advertenciasGenerales: 'Su uso sin evaluación favorece la resistencia bacteriana; precaución ante antecedentes hepáticos o alteraciones del ritmo cardíaco.',
    cuandoConsultar: 'Consulta al médico si los síntomas empeoran o si notas malestar digestivo severo o reacción alérgica.',
    requiereReceta: 'SI',
    notaReceta: 'Requiere receta médica vigente para su dispensación.',
  },
  {
    id: 'med-ciprofloxacino',
    principioActivo: 'ciprofloxacino',
    nombreVisible: 'Ciprofloxacino',
    sinonimos: ['cipro'],
    paraQueSirve: 'Antibiótico fluoroquinolónico reservado a infecciones bacterianas específicas evaluadas y prescritas por un médico.',
    advertenciasGenerales: 'Puede producir fotosensibilidad y molestias tendinosas o digestivas; requiere evaluación médica cuidadosa.',
    cuandoConsultar: 'Acude a un médico si presentas dolor en tendones, reacción en la piel o ausencia de mejoría.',
    requiereReceta: 'SI',
    notaReceta: 'Requiere receta médica vigente.',
  },
  {
    id: 'med-cefalexina',
    principioActivo: 'cefalexina',
    nombreVisible: 'Cefalexina',
    sinonimos: [],
    paraQueSirve: 'Antibiótico del grupo de las cefalosporinas indicado por un médico en infecciones bacterianas de piel, vías respiratorias o urinarias.',
    advertenciasGenerales: 'Consultar previamente si existen antecedentes de alergia a cefalosporinas o penicilinas, o enfermedad renal.',
    cuandoConsultar: 'Consulta al médico si presentas reacción alérgica, fiebre persistente o diarrea intensa.',
    requiereReceta: 'SI',
    notaReceta: 'Requiere receta médica vigente.',
  },
  {
    id: 'med-omeprazol',
    principioActivo: 'omeprazol',
    nombreVisible: 'Omeprazol',
    sinonimos: [],
    paraQueSirve: 'Inhibidor de la bomba de protones que reduce la producción de ácido gástrico, utilizado en acidez, reflujo o gastritis según valoración profesional.',
    advertenciasGenerales: 'El uso prolongado sin supervisión médica puede enmascarar cuadros digestivos que requieren evaluación especializada.',
    cuandoConsultar: 'Acude al médico ante dolor abdominal intenso, dificultad para tragar, pérdida de peso involuntaria o acidez persistente.',
    requiereReceta: 'SEGUN_PRESENTACION',
    notaReceta: 'Verifica en la farmacia si la presentación seleccionada requiere receta médica.',
  },
  {
    id: 'med-famotidina',
    principioActivo: 'famotidina',
    nombreVisible: 'Famotidina',
    sinonimos: [],
    paraQueSirve: 'Antagonista de los receptores H2 empleado para disminuir la acidez estomacal y aliviar molestias de reflujo leve.',
    advertenciasGenerales: 'Consultar previamente en caso de insuficiencia renal o síntomas digestivos recurrentes.',
    cuandoConsultar: 'Consulta a un médico si la acidez persiste varios días o se acompaña de dolor torácico o vómitos.',
    requiereReceta: 'SEGUN_PRESENTACION',
    notaReceta: 'Algunas presentaciones se dispensan sin receta y otras requieren indicación médica.',
  },
  {
    id: 'med-loratadina',
    principioActivo: 'loratadina',
    nombreVisible: 'Loratadina',
    sinonimos: ['clarityne'],
    paraQueSirve: 'Antihistamínico de uso general empleado para aliviar síntomas de alergia estacional como estornudos, picazón nasal u ocular y ronchas leves.',
    advertenciasGenerales: 'Suele causar menos somnolencia que otros antihistamínicos, pero puede generar cansancio en personas sensibles; precaución en enfermedad hepática.',
    cuandoConsultar: 'Acude a atención médica si los síntomas alérgicos se acompañan de hinchazón facial o dificultad respiratoria.',
    requiereReceta: 'NO',
    notaReceta: 'Venta sin receta médica en presentaciones habituales; confirma en la farmacia.',
  },
  {
    id: 'med-cetirizina',
    principioActivo: 'cetirizina',
    nombreVisible: 'Cetirizina',
    sinonimos: ['zyrtec'],
    paraQueSirve: 'Antihistamínico utilizado habitualmente para el alivio de síntomas de rinitis alérgica y urticaria leve.',
    advertenciasGenerales: 'Puede producir somnolencia leve en algunas personas; precaución al conducir y en personas con alteración renal.',
    cuandoConsultar: 'Consulta a un médico si las ronchas se extienden rápidamente o los síntomas no ceden.',
    requiereReceta: 'NO',
    notaReceta: 'Venta sin receta en presentaciones habituales; confirma en la farmacia.',
  },
  {
    id: 'med-clorfenamina',
    principioActivo: 'clorfenamina',
    nombreVisible: 'Clorfenamina',
    sinonimos: ['clorfeniramina'],
    paraQueSirve: 'Antihistamínico clásico empleado para aliviar secreción nasal, estornudos y picazón de origen alérgico.',
    advertenciasGenerales: 'Puede producir somnolencia marcada y sequedad bucal; evitar conducir o manejar maquinaria si genera sueño.',
    cuandoConsultar: 'Consulta a un profesional de salud si padeces glaucoma, retención urinaria o si los síntomas continúan.',
    requiereReceta: 'SEGUN_PRESENTACION',
    notaReceta: 'Presentaciones inyectables requieren receta médica; confirma la condición en farmacia.',
  },
  {
    id: 'med-salbutamol',
    principioActivo: 'salbutamol',
    nombreVisible: 'Salbutamol',
    sinonimos: ['ventolin'],
    paraQueSirve: 'Broncodilatador utilizado bajo indicación médica para aliviar episodios de broncoespasmo en afecciones respiratorias como el asma.',
    advertenciasGenerales: 'Puede producir temblor leve o palpitaciones; un uso cada vez más frecuente indica necesidad de reevaluación médica urgente.',
    cuandoConsultar: 'Acude a evaluación médica de inmediato si la falta de aire no mejora o empeora progresivamente.',
    requiereReceta: 'SI',
    notaReceta: 'Requiere receta e indicación médica para su uso seguro.',
  },
  {
    id: 'med-ambroxol',
    principioActivo: 'ambroxol',
    nombreVisible: 'Ambroxol',
    sinonimos: ['mucosolvan'],
    paraQueSirve: 'Mucolítico empleado generalmente para facilitar la fluidificación de secreciones bronquiales en cuadros con tos con flema.',
    advertenciasGenerales: 'Mantener adecuada hidratación general y consultar previamente si existe úlcera gástrica o tos crónica.',
    cuandoConsultar: 'Consulta a un médico si la tos se acompaña de fiebre alta, dolor al respirar o secreciones con sangre.',
    requiereReceta: 'NO',
    notaReceta: 'Venta habitual sin receta en presentaciones orales; confirma en farmacia.',
  },
  {
    id: 'med-dextrometorfano',
    principioActivo: 'dextrometorfano',
    nombreVisible: 'Dextrometorfano',
    sinonimos: [],
    paraQueSirve: 'Antitusígeno empleado habitualmente para el alivio temporal de la tos seca irritativa no productiva.',
    advertenciasGenerales: 'No está pensado para tos con flema abundante ni cuadros respiratorios crónicos sin valoración médica.',
    cuandoConsultar: 'Acude al médico si la tos dura más de una semana o se acompaña de fiebre o dificultad para respirar.',
    requiereReceta: 'SEGUN_PRESENTACION',
    notaReceta: 'Verifica en la farmacia la condición de dispensación según presentación.',
  },
  {
    id: 'med-loperamida',
    principioActivo: 'loperamida',
    nombreVisible: 'Loperamida',
    sinonimos: ['imodium'],
    paraQueSirve: 'Antidiarreico empleado en episodios leves de diarrea aguda no infecciosa en adultos cuando no existen signos de alarma.',
    advertenciasGenerales: 'No sustituye la hidratación oral y no debe usarse si existe fiebre alta o presencia de sangre en las heces.',
    cuandoConsultar: 'Acude al médico ante deshidratación, fiebre elevada, dolor abdominal intenso o sangre en las deposiciones.',
    requiereReceta: 'SEGUN_PRESENTACION',
    notaReceta: 'Consulta al químico farmacéutico sobre su condición de venta y pertinencia.',
  },
  {
    id: 'med-sales-rehidratacion-oral',
    principioActivo: 'sales de rehidratacion oral',
    nombreVisible: 'Sales de rehidratación oral',
    sinonimos: ['suero oral', 'sro'],
    paraQueSirve: 'Preparado de electrolitos y glucosa utilizado habitualmente para prevenir y reponer la pérdida de líquidos y sales en cuadros de diarrea o vómitos leves.',
    advertenciasGenerales: 'Preparar siempre con agua segura siguiendo las instrucciones impresas en el envase y desechar sobrantes según la etiqueta.',
    cuandoConsultar: 'Acude a atención médica si existen vómitos persistentes, signos de deshidratación o imposibilidad de beber líquidos.',
    requiereReceta: 'NO',
    notaReceta: 'Venta libre habitual en farmacias y boticas.',
  },
  {
    id: 'med-metformina',
    principioActivo: 'metformina',
    nombreVisible: 'Metformina',
    sinonimos: ['glucophage'],
    paraQueSirve: 'Antidiabético oral de control crónico prescrito por un médico para ayudar a regular los niveles de glucosa en sangre.',
    advertenciasGenerales: 'Requiere seguimiento médico periódico, control de función renal y no debe suspenderse ni modificarse sin indicación médica.',
    cuandoConsultar: 'Consulta a tu médico ante malestar digestivo persistente, debilidad inusual o cambios en tus controles de glucosa.',
    requiereReceta: 'SI',
    notaReceta: 'Requiere receta médica y control profesional continuo.',
  },
  {
    id: 'med-losartan',
    principioActivo: 'losartan',
    nombreVisible: 'Losartán',
    sinonimos: ['cozaar'],
    paraQueSirve: 'Antihipertensivo del grupo de los antagonistas de receptores de angiotensina II prescrito por un médico para el control de la presión arterial.',
    advertenciasGenerales: 'Puede producir mareos leves; requiere control médico regular y nunca debe iniciarse ni suspenderse sin evaluación médica.',
    cuandoConsultar: 'Acude al médico ante mareos intensos, hinchazón o lecturas elevadas de presión arterial.',
    requiereReceta: 'SI',
    notaReceta: 'Requiere receta médica vigente.',
  },
  {
    id: 'med-enalapril',
    principioActivo: 'enalapril',
    nombreVisible: 'Enalapril',
    sinonimos: [],
    paraQueSirve: 'Antihipertensivo inhibidor de la ECA prescrito por un médico para el control de la presión arterial y afecciones cardiovasculares específicas.',
    advertenciasGenerales: 'Puede ocasionar tos seca persistente o mareos; requiere seguimiento médico y control periódico.',
    cuandoConsultar: 'Consulta al médico si presentas tos persistente, hinchazón en labios o rostro, o mareos frecuentes.',
    requiereReceta: 'SI',
    notaReceta: 'Requiere receta médica vigente.',
  },
  {
    id: 'med-atorvastatina',
    principioActivo: 'atorvastatina',
    nombreVisible: 'Atorvastatina',
    sinonimos: ['lipitor'],
    paraQueSirve: 'Estatina prescrita por un médico para ayudar a reducir los niveles elevados de colesterol y triglicéridos en sangre.',
    advertenciasGenerales: 'Requiere controles médicos periódicos y precaución ante antecedentes de enfermedad hepática.',
    cuandoConsultar: 'Consulta al médico si notas dolor muscular inusual, debilidad persistente u orina oscura.',
    requiereReceta: 'SI',
    notaReceta: 'Requiere receta médica vigente.',
  },
  {
    id: 'med-clotrimazol',
    principioActivo: 'clotrimazol',
    nombreVisible: 'Clotrimazol',
    sinonimos: ['canesten'],
    paraQueSirve: 'Antifúngico de uso local empleado habitualmente en infecciones superficiales causadas por hongos en la piel o mucosas según presentación.',
    advertenciasGenerales: 'Evitar el contacto con los ojos y suspender si aparece irritación local intensa o reacción alérgica.',
    cuandoConsultar: 'Acude a un médico si las lesiones no mejoran, empeoran o son recurrentes.',
    requiereReceta: 'SEGUN_PRESENTACION',
    notaReceta: 'Presentaciones dermatológicas suelen ser de venta libre; confirma la condición en farmacia.',
  },
  {
    id: 'med-simeticona',
    principioActivo: 'simeticona',
    nombreVisible: 'Simeticona',
    sinonimos: ['gaseovet'],
    paraQueSirve: 'Antiflatulento de acción local en el tubo digestivo empleado habitualmente para aliviar la sensación de gases y distensión abdominal leve.',
    advertenciasGenerales: 'Actúa localmente sin absorberse en forma significativa; no trata causas orgánicas de dolor abdominal intenso.',
    cuandoConsultar: 'Consulta a un médico si el dolor abdominal es intenso, persistente o se acompaña de fiebre o vómitos.',
    requiereReceta: 'NO',
    notaReceta: 'Venta libre habitual en farmacias; confirma la presentación con el farmacéutico.',
  },
];

const COMMON_SYMPTOM_SEEDS: readonly SymptomSeed[] = [
  {
    id: 'sint-fiebre',
    nombreVisible: 'Fiebre leve en adultos',
    clavesBusqueda: ['fiebre', 'un poco de fiebre', 'calentura', 'febricula', 'temperatura alta'],
    textoFijoRevisado: 'La fiebre leve es una respuesta habitual del organismo ante diversas causas. En la orientación general de farmacia suelen consultarse opciones de uso habitual como antipiréticos de venta libre, además de hidratación adecuada y reposo. La elección apropiada depende de cada persona y sus antecedentes; consulta al químico farmacéutico o a un médico.',
    opcionesUsoHabitual: ['Antipiréticos y analgésicos de uso habitual (p. ej. paracetamol)', 'Hidratación constante y descanso general'],
    cuandoAcudirMedico: 'Acude a evaluación médica si la fiebre es alta o persiste más de dos días, aparece en menores, gestantes o adultos mayores, o se acompaña de rigidez, confusión, manchas en la piel o dificultad para respirar.',
  },
  {
    id: 'sint-dolor-cabeza',
    nombreVisible: 'Dolor de cabeza leve',
    clavesBusqueda: ['dolor de cabeza', 'me duele la cabeza', 'cefalea leve', 'jaqueca leve'],
    textoFijoRevisado: 'El dolor de cabeza leve y ocasional suele relacionarse con cansancio, tensión o falta de hidratación. Como información educativa general, en farmacias suelen consultarse analgésicos comunes de venta libre junto con descanso e hidratación. Si el dolor es frecuente o distinto al habitual, requiere evaluación profesional.',
    opcionesUsoHabitual: ['Analgésicos de uso habitual de venta libre', 'Descanso en lugar tranquilo e hidratación'],
    cuandoAcudirMedico: 'Acude a un médico de inmediato si el dolor aparece de forma súbita e intensa, sigue a un golpe en la cabeza o se acompaña de fiebre, rigidez de cuello, alteraciones visuales o debilidad.',
  },
  {
    id: 'sint-congestion-nasal',
    nombreVisible: 'Congestión nasal leve',
    clavesBusqueda: ['congestion nasal', 'nariz tapada', 'mocos', 'resfrio leve', 'resfriado leve'],
    textoFijoRevisado: 'La congestión nasal leve es frecuente en resfriados comunes o alergias estacionales. Como orientación general, suelen consultarse soluciones salinas nasales, buena hidratación y, en casos alérgicos, antihistamínicos de uso habitual tras consultar al químico farmacéutico.',
    opcionesUsoHabitual: ['Lavados con solución salina nasal', 'Hidratación y ambiente ventilado', 'Antihistamínicos de uso habitual (si el origen es alérgico)'],
    cuandoAcudirMedico: 'Consulta a un médico si los síntomas empeoran tras varios días, existe fiebre alta persistente, dolor facial intenso o dificultad para respirar.',
  },
  {
    id: 'sint-dolor-garganta',
    nombreVisible: 'Dolor de garganta leve',
    clavesBusqueda: ['dolor de garganta', 'me duele la garganta', 'picazon de garganta', 'carraspera'],
    textoFijoRevisado: 'El dolor de garganta leve suele asociarse a irritación o cuadros virales comunes. Como orientación educativa general, suelen emplearse líquidos tibios, pastillas suavizantes locales y analgésicos de uso habitual previa consulta farmacéutica. Los antibióticos nunca deben usarse sin receta médica.',
    opcionesUsoHabitual: ['Hidratación con líquidos tibios y pastillas suavizantes', 'Analgésicos de uso habitual previa orientación farmacéutica'],
    cuandoAcudirMedico: 'Acude al médico si presentas fiebre alta, dificultad para tragar o respirar, placas visibles o si el malestar no mejora en pocos días.',
  },
  {
    id: 'sint-acidez-estomacal',
    nombreVisible: 'Acidez estomacal ocasional',
    clavesBusqueda: ['acidez', 'ardor de estomago', 'agruras', 'reflujo leve'],
    textoFijoRevisado: 'La acidez estomacal ocasional suele aparecer después de comidas abundantes o irritantes. Como referencia general, en farmacia suelen consultarse antiácidos o reductores de acidez de venta libre junto con evitar comidas muy grasas o acostarse inmediatamente después de comer.',
    opcionesUsoHabitual: ['Antiácidos o reductores de acidez de uso habitual', 'Medidas generales: comidas ligeras y evitar recostarse enseguida'],
    cuandoAcudirMedico: 'Consulta a un médico si la acidez es frecuente, despierta por la noche, se acompaña de dificultad para tragar, vómitos persistentes o dolor en el pecho (en dolor de pecho llama a emergencias).',
  },
  {
    id: 'sint-alergia-estacional',
    nombreVisible: 'Alergia estacional leve',
    clavesBusqueda: ['alergia', 'estornudos', 'picazon en los ojos', 'rinitis leve'],
    textoFijoRevisado: 'Las molestias alérgicas leves como estornudos o picazón nasal suelen responder a medidas para reducir el contacto con polvo o polen y a antihistamínicos de uso habitual orientados por un químico farmacéutico.',
    opcionesUsoHabitual: ['Antihistamínicos de uso habitual de venta libre', 'Soluciones salinas nasales y reducción de alérgenos ambientales'],
    cuandoAcudirMedico: 'Acude a atención médica urgente si aparece hinchazón en rostro o labios, ronchas generalizadas rápidas o dificultad para respirar.',
  },
  {
    id: 'sint-dolor-muscular',
    nombreVisible: 'Dolor muscular leve',
    clavesBusqueda: ['dolor muscular', 'me duele el cuerpo', 'contractura leve', 'dolor de espalda leve'],
    textoFijoRevisado: 'El dolor muscular leve tras esfuerzo físico o mala postura suele manejarse de manera general con reposo relativo, compresas locales y analgésicos o antiinflamatorios de uso habitual previa orientación del químico farmacéutico.',
    opcionesUsoHabitual: ['Reposo relativo y medidas físicas locales', 'Analgésicos o antiinflamatorios tópicos u orales de uso habitual'],
    cuandoAcudirMedico: 'Consulta a un médico si el dolor proviene de un traumatismo fuerte, produce debilidad o entumecimiento, hinchazón marcada o no mejora con los días.',
  },
  {
    id: 'sint-malestar-estomacal',
    nombreVisible: 'Malestar estomacal o gases leves',
    clavesBusqueda: ['gases', 'estomago hinchado', 'pesadez estomacal', 'malestar estomacal leve'],
    textoFijoRevisado: 'La pesadez o acumulación leve de gases suele mejorar con comidas ligeras, hidratación adecuada y opciones locales de uso habitual como antiflatulentos de venta libre previa consulta en farmacia.',
    opcionesUsoHabitual: ['Hidratación y alimentación ligera', 'Antiflatulentos de uso habitual (p. ej. simeticona)'],
    cuandoAcudirMedico: 'Acude a evaluación médica si hay dolor abdominal intenso o persistente, fiebre, vómitos continuos o sangre en las heces.',
  },
  {
    id: 'sint-tos',
    nombreVisible: 'Tos leve',
    clavesBusqueda: ['tos', 'tengo tos', 'tos seca', 'tos con flema', 'carraspera con tos'],
    textoFijoRevisado: 'La tos leve puede presentarse como tos seca o tos con flema en cuadros respiratorios comunes o por irritación de la garganta. Como orientación educativa general, la base suele ser hidratación y líquidos tibios; en farmacia suelen consultarse mucolíticos de uso habitual para tos con flema o antitusígenos para tos seca, siempre previa orientación del químico farmacéutico.',
    opcionesUsoHabitual: [
      'Hidratación y líquidos tibios',
      'Mucolíticos de uso habitual para tos con flema o antitusígenos para tos seca, previa orientación del químico farmacéutico',
    ],
    cuandoAcudirMedico: 'Acude a evaluación médica si la tos dura más de una semana o se acompaña de fiebre alta, dificultad para respirar, dolor en el pecho o flema con sangre.',
  },
  {
    id: 'sint-diarrea',
    nombreVisible: 'Diarrea leve en adultos',
    clavesBusqueda: ['diarrea', 'deposiciones sueltas', 'estomago suelto', 'me hace mal el estomago'],
    textoFijoRevisado: 'La diarrea leve y ocasional en adultos ocasiona pérdida de líquidos y sales que requiere atención prioritaria. Como orientación educativa general, la medida principal son las sales de rehidratación oral y la abundante hidratación junto con alimentación ligera; los antidiarreicos de uso habitual solo deben consultarse previa orientación farmacéutica.',
    opcionesUsoHabitual: [
      'Sales de rehidratación oral y abundante hidratación como medida principal',
      'Alimentación ligera',
      'Antidiarreicos de uso habitual solo previa orientación farmacéutica',
    ],
    cuandoAcudirMedico: 'Acude a evaluación médica si hay sangre en las heces, fiebre alta, signos de deshidratación, vómitos persistentes, dura más de dos días, o si ocurre en menores, gestantes o adultos mayores.',
  },
];

export interface DraftGenerationResult {
  readonly medicamentos: readonly MedicationFicha[];
  readonly sintomas: readonly SymptomFicha[];
  readonly blockedDrafts: ReadonlyArray<{ readonly id: string; readonly issues: readonly FichaSafetyIssue[] }>;
}

/**
 * Genera 20-30 borradores de medicamentos comunes (priorizando los presentes en `catalogActiveIngredients`
 * si se proporciona) + 10 molestias comunes, siempre en estado BORRADOR y verificados por el linter automático.
 */
export function generateDeterministicDrafts(options?: {
  readonly catalogActiveIngredients?: readonly string[];
  readonly maxMedications?: number;
}): DraftGenerationResult {
  const maxMedications = Math.min(30, Math.max(20, options?.maxMedications ?? COMMON_MEDICATION_SEEDS.length));
  const catalogSet = new Set((options?.catalogActiveIngredients ?? []).map(item => normalizeSearchText(item)).filter(Boolean));

  const orderedSeeds = [...COMMON_MEDICATION_SEEDS].sort((a, b) => {
    const aIn = catalogSet.has(normalizeSearchText(a.principioActivo)) ? 0 : 1;
    const bIn = catalogSet.has(normalizeSearchText(b.principioActivo)) ? 0 : 1;
    return aIn - bIn;
  }).slice(0, maxMedications);

  const medicamentos: MedicationFicha[] = [];
  const sintomas: SymptomFicha[] = [];
  const blockedDrafts: Array<{ readonly id: string; readonly issues: readonly FichaSafetyIssue[] }> = [];

  for (const seed of orderedSeeds) {
    const draft: MedicationFicha = {
      ...seed,
      tipo: 'MEDICAMENTO',
      consejoAlmacenamiento: DEFAULT_STORAGE_ADVICE,
      fuenteReferencia: DEFAULT_MED_SOURCE,
      version: '1.0',
      estado: 'BORRADOR',
      alcance: 'PRODUCTION',
      revisadoPor: '',
      revisadoEl: '',
      vigenteHasta: null,
    };
    const check = validateMedicationFicha(draft, { requireApprovedMetadata: false });
    if (check.ok) medicamentos.push(draft);
    else blockedDrafts.push({ id: draft.id, issues: check.issues });
  }

  for (const seed of COMMON_SYMPTOM_SEEDS) {
    const draft: SymptomFicha = {
      ...seed,
      tipo: 'SINTOMA',
      fuenteReferencia: DEFAULT_SYM_SOURCE,
      version: '1.0',
      estado: 'BORRADOR',
      alcance: 'PRODUCTION',
      revisadoPor: '',
      revisadoEl: '',
      vigenteHasta: null,
    };
    const check = validateSymptomFicha(draft, { requireApprovedMetadata: false });
    if (check.ok) sintomas.push(draft);
    else blockedDrafts.push({ id: draft.id, issues: check.issues });
  }

  return { medicamentos, sintomas, blockedDrafts };
}

export interface ReviewedMedicationExcelRow {
  readonly rowNumber: number;
  readonly id: string;
  readonly principioActivo: string;
  readonly nombreVisible: string;
  readonly sinonimos: readonly string[];
  readonly paraQueSirve: string;
  readonly advertenciasGenerales: string;
  readonly cuandoConsultar: string;
  readonly requiereReceta: string;
  readonly notaReceta: string;
  readonly consejoAlmacenamiento: string;
  readonly fuenteReferencia: string;
  readonly decision: string;
  readonly observaciones: string;
  readonly revisadoPor: string;
  readonly revisadoEl: string;
  readonly vigenteHasta: string | null;
}

export interface ReviewedSymptomExcelRow {
  readonly rowNumber: number;
  readonly id: string;
  readonly nombreVisible: string;
  readonly clavesBusqueda: readonly string[];
  readonly textoFijoRevisado: string;
  readonly opcionesUsoHabitual: readonly string[];
  readonly cuandoAcudirMedico: string;
  readonly fuenteReferencia: string;
  readonly decision: string;
  readonly observaciones: string;
  readonly revisadoPor: string;
  readonly revisadoEl: string;
  readonly vigenteHasta: string | null;
}

export interface RejectedReviewRow {
  readonly sheet: 'Fichas_Medicamentos' | 'Fichas_Sintomas';
  readonly rowNumber: number;
  readonly id: string;
  readonly reason: 'CORRECCION' | 'SIN_DECISION' | 'CHEQUEO_FALLIDO' | 'DUPLICADA';
  readonly detail: string;
}

export interface ReviewedImportResult {
  readonly approvedFile: ApprovedFichasFile;
  readonly summary: {
    readonly aprobadasMedicamentos: number;
    readonly aprobadasSintomas: number;
    readonly enCorreccion: number;
    readonly sinDecision: number;
    readonly rechazadasPorChequeo: number;
  };
  readonly rejected: readonly RejectedReviewRow[];
}

function normalizeDecision(raw: string): 'OK' | 'CORRECCION' | 'EMPTY' | 'OTHER' {
  const clean = normalizeSearchText(raw);
  if (!clean) return 'EMPTY';
  if (clean === 'ok' || clean === 'aprobada' || clean === 'aprobado') return 'OK';
  if (clean === 'correccion' || clean === 'corregir' || clean === 'rechazada') return 'CORRECCION';
  return 'OTHER';
}

export function evaluateReviewedRows(
  medicationRows: readonly ReviewedMedicationExcelRow[],
  symptomRows: readonly ReviewedSymptomExcelRow[],
  now: Date = new Date(),
): ReviewedImportResult {
  const medicamentos: MedicationFicha[] = [];
  const sintomas: SymptomFicha[] = [];
  const rejected: RejectedReviewRow[] = [];
  const seenMedIds = new Set<string>();
  const seenPrincipios = new Set<string>();
  const seenSymIds = new Set<string>();
  let enCorreccion = 0;
  let sinDecision = 0;
  let rechazadasPorChequeo = 0;

  for (const row of medicationRows) {
    const decision = normalizeDecision(row.decision);
    if (decision === 'CORRECCION') {
      enCorreccion += 1;
      rejected.push({ sheet: 'Fichas_Medicamentos', rowNumber: row.rowNumber, id: row.id, reason: 'CORRECCION', detail: row.observaciones || 'Marcada para corrección.' });
      continue;
    }
    if (decision !== 'OK') {
      sinDecision += 1;
      rejected.push({ sheet: 'Fichas_Medicamentos', rowNumber: row.rowNumber, id: row.id, reason: 'SIN_DECISION', detail: 'Sin decisión OK.' });
      continue;
    }
    const normPrincipio = normalizeSearchText(row.principioActivo);
    if (seenMedIds.has(row.id) || (normPrincipio && seenPrincipios.has(normPrincipio))) {
      rechazadasPorChequeo += 1;
      rejected.push({ sheet: 'Fichas_Medicamentos', rowNumber: row.rowNumber, id: row.id, reason: 'DUPLICADA', detail: 'ID o principio activo repetido en el Excel.' });
      continue;
    }
    const candidate: MedicationFicha = {
      id: row.id.trim(),
      tipo: 'MEDICAMENTO',
      principioActivo: normPrincipio,
      nombreVisible: row.nombreVisible.trim(),
      sinonimos: row.sinonimos.map(s => s.trim()).filter(Boolean),
      paraQueSirve: row.paraQueSirve.trim(),
      advertenciasGenerales: row.advertenciasGenerales.trim(),
      cuandoConsultar: row.cuandoConsultar.trim(),
      requiereReceta: row.requiereReceta.trim().toUpperCase() as RecetaCondicion,
      notaReceta: row.notaReceta.trim(),
      consejoAlmacenamiento: (row.consejoAlmacenamiento.trim() || DEFAULT_STORAGE_ADVICE),
      fuenteReferencia: row.fuenteReferencia.trim(),
      version: '1.0',
      estado: 'APROBADA',
      alcance: 'PRODUCTION',
      revisadoPor: row.revisadoPor.trim(),
      revisadoEl: row.revisadoEl.trim(),
      vigenteHasta: row.vigenteHasta ? row.vigenteHasta.trim() : null,
    };
    const check = validateMedicationFicha(candidate, { requireApprovedMetadata: true, now });
    if (!check.ok) {
      rechazadasPorChequeo += 1;
      rejected.push({
        sheet: 'Fichas_Medicamentos',
        rowNumber: row.rowNumber,
        id: row.id,
        reason: 'CHEQUEO_FALLIDO',
        detail: check.issues.map(i => `[${i.code}] ${i.field}: ${i.message}`).join(' | '),
      });
      continue;
    }
    seenMedIds.add(candidate.id);
    seenPrincipios.add(candidate.principioActivo);
    medicamentos.push(candidate);
  }

  for (const row of symptomRows) {
    const decision = normalizeDecision(row.decision);
    if (decision === 'CORRECCION') {
      enCorreccion += 1;
      rejected.push({ sheet: 'Fichas_Sintomas', rowNumber: row.rowNumber, id: row.id, reason: 'CORRECCION', detail: row.observaciones || 'Marcada para corrección.' });
      continue;
    }
    if (decision !== 'OK') {
      sinDecision += 1;
      rejected.push({ sheet: 'Fichas_Sintomas', rowNumber: row.rowNumber, id: row.id, reason: 'SIN_DECISION', detail: 'Sin decisión OK.' });
      continue;
    }
    if (seenSymIds.has(row.id)) {
      rechazadasPorChequeo += 1;
      rejected.push({ sheet: 'Fichas_Sintomas', rowNumber: row.rowNumber, id: row.id, reason: 'DUPLICADA', detail: 'ID repetido en el Excel.' });
      continue;
    }
    const candidate: SymptomFicha = {
      id: row.id.trim(),
      tipo: 'SINTOMA',
      nombreVisible: row.nombreVisible.trim(),
      clavesBusqueda: row.clavesBusqueda.map(s => s.trim()).filter(Boolean),
      textoFijoRevisado: row.textoFijoRevisado.trim(),
      opcionesUsoHabitual: row.opcionesUsoHabitual.map(s => s.trim()).filter(Boolean),
      cuandoAcudirMedico: row.cuandoAcudirMedico.trim(),
      fuenteReferencia: row.fuenteReferencia.trim(),
      version: '1.0',
      estado: 'APROBADA',
      alcance: 'PRODUCTION',
      revisadoPor: row.revisadoPor.trim(),
      revisadoEl: row.revisadoEl.trim(),
      vigenteHasta: row.vigenteHasta ? row.vigenteHasta.trim() : null,
    };
    const check = validateSymptomFicha(candidate, { requireApprovedMetadata: true, now });
    if (!check.ok) {
      rechazadasPorChequeo += 1;
      rejected.push({
        sheet: 'Fichas_Sintomas',
        rowNumber: row.rowNumber,
        id: row.id,
        reason: 'CHEQUEO_FALLIDO',
        detail: check.issues.map(i => `[${i.code}] ${i.field}: ${i.message}`).join(' | '),
      });
      continue;
    }
    seenSymIds.add(candidate.id);
    sintomas.push(candidate);
  }

  return {
    approvedFile: {
      schemaVersion: '1.0',
      updatedAt: now.toISOString().slice(0, 10),
      medicamentos,
      sintomas,
    },
    summary: {
      aprobadasMedicamentos: medicamentos.length,
      aprobadasSintomas: sintomas.length,
      enCorreccion,
      sinDecision,
      rechazadasPorChequeo,
    },
    rejected,
  };
}
