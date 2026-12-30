import type { RelacionGrafo } from '../../generated/prisma/enums';

// Normativa base de Ecuador para el RAG del asistente (docs/api/grafos.md,
// "Normativa base"). Es un conjunto inicial y breve: lo justo para que la IA
// no arranque vacía en una empresa nueva. Cada nodo resume una norma con las
// palabras con que un abogado la buscaría ("plazo para apelar", "visto
// bueno", "derechos ARCO"), porque el RAG busca por texto completo en la
// etiqueta y la descripción (src/ia/rag.service.ts).
//
// Son resúmenes orientativos, no el texto oficial: cada nodo lo dice en sus
// metadatos (`aviso`) y la respuesta de la IA debe pedir verificar el
// artículo vigente. Para cambiar un texto se edita aquí y se sube `VERSION`:
// el seed actualiza los nodos sembrados y no toca los que creó la empresa.

/** Marca de los nodos sembrados (`metadatos.origen`). La app la usa para el distintivo. */
export const ORIGEN_NORMATIVA_BASE = 'normativa_base';

/** Sube con cada cambio de textos, para saber qué versión tiene cada empresa. */
export const VERSION_NORMATIVA_BASE = 1;

export const AVISO_NORMATIVA_BASE =
  'Resumen orientativo de la normativa ecuatoriana; verifica el texto vigente en el Registro Oficial antes de usarlo en un escrito.';

export type CuerpoNormativo =
  'Constitución' | 'COGEP' | 'Código del Trabajo' | 'LOPDP';

export interface NormaBase {
  cuerpo: CuerpoNormativo;
  /** Lo que se muestra en el grafo. Única (normalizada) dentro del conjunto. */
  etiqueta: string;
  /** Artículos que resume; vacío en el nodo del cuerpo normativo completo. */
  articulos: string[];
  descripcion: string;
}

export interface RelacionBase {
  origen: string;
  destino: string;
  relacion: Extract<RelacionGrafo, 'RELACIONADO_CON' | 'CITA_NORMA'>;
}

/** Etiqueta del nodo que representa cada cuerpo normativo completo. */
export const NODO_CUERPO: Record<CuerpoNormativo, string> = {
  Constitución: 'Constitución de la República del Ecuador',
  COGEP: 'Código Orgánico General de Procesos (COGEP)',
  'Código del Trabajo': 'Código del Trabajo',
  LOPDP: 'Ley Orgánica de Protección de Datos Personales (LOPDP)',
};

export const NORMAS_BASE: readonly NormaBase[] = [
  // Constitución
  {
    cuerpo: 'Constitución',
    etiqueta: NODO_CUERPO.Constitución,
    articulos: [],
    descripcion:
      'Constitución de 2008 (Registro Oficial 449). Norma suprema del Ecuador: derechos, garantías jurisdiccionales y organización del Estado. Prevalece sobre cualquier otra norma (art. 424). Contiene el debido proceso, la tutela judicial efectiva, la seguridad jurídica, la protección de datos personales y los principios del derecho al trabajo.',
  },
  {
    cuerpo: 'Constitución',
    etiqueta: 'Constitución art. 76 — Debido proceso',
    articulos: ['76'],
    descripcion:
      'Garantías básicas del debido proceso en todo proceso donde se determinen derechos y obligaciones: presunción de inocencia; nadie puede ser juzgado por un acto no tipificado; derecho a la defensa, con tiempo y medios adecuados, a ser escuchado en el momento oportuno y a contar con abogado; juez independiente, imparcial y competente; motivación de las resoluciones (si no hay motivación son nulas, art. 76 num. 7 lit. l); prohibición de ser juzgado dos veces por la misma causa (non bis in idem); derecho a recurrir el fallo (doble instancia); pruebas obtenidas con violación de la Constitución no tienen validez.',
  },
  {
    cuerpo: 'Constitución',
    etiqueta: 'Constitución art. 75 — Tutela judicial efectiva',
    articulos: ['75'],
    descripcion:
      'Toda persona tiene derecho al acceso gratuito a la justicia y a la tutela efectiva, imparcial y expedita de sus derechos e intereses, con sujeción a los principios de inmediación y celeridad; en ningún caso quedará en indefensión. El incumplimiento de las resoluciones judiciales será sancionado.',
  },
  {
    cuerpo: 'Constitución',
    etiqueta: 'Constitución art. 82 — Seguridad jurídica',
    articulos: ['82'],
    descripcion:
      'El derecho a la seguridad jurídica se fundamenta en el respeto a la Constitución y en la existencia de normas jurídicas previas, claras, públicas y aplicadas por las autoridades competentes. Se invoca contra cambios de criterio arbitrarios y aplicación retroactiva de normas.',
  },
  {
    cuerpo: 'Constitución',
    etiqueta:
      'Constitución arts. 66 num. 19 y 92 — Protección de datos y hábeas data',
    articulos: ['66.19', '92'],
    descripcion:
      'Art. 66 num. 19: derecho a la protección de datos de carácter personal, que incluye el acceso y la decisión sobre la información y datos de este carácter; su recolección, archivo, tratamiento, distribución o difusión requieren la autorización del titular o el mandato de la ley. Art. 92: acción de hábeas data para conocer, acceder, actualizar, rectificar, eliminar o anular los datos personales que consten en archivos o bancos de datos públicos o privados.',
  },
  {
    cuerpo: 'Constitución',
    etiqueta:
      'Constitución arts. 33 y 326 — Derecho al trabajo y principios laborales',
    articulos: ['33', '326'],
    descripcion:
      'El trabajo es un derecho y un deber social (art. 33). Principios del art. 326: los derechos laborales son irrenunciables e intangibles, y es nula toda estipulación en contrario; en caso de duda sobre el alcance de las normas se aplican en el sentido más favorable a las personas trabajadoras (in dubio pro operario); a trabajo de igual valor corresponde igual remuneración; derecho a la organización sindical y a la huelga.',
  },
  {
    cuerpo: 'Constitución',
    etiqueta: 'Constitución art. 88 — Acción de protección',
    articulos: ['88'],
    descripcion:
      'Garantía jurisdiccional para el amparo directo y eficaz de los derechos constitucionales cuando exista vulneración por actos u omisiones de autoridad pública no judicial, por políticas públicas, o por particulares si la violación provoca daño grave, si presta servicios públicos impropios o hay subordinación o indefensión. Se tramita según la Ley Orgánica de Garantías Jurisdiccionales y Control Constitucional.',
  },

  // COGEP
  {
    cuerpo: 'COGEP',
    etiqueta: NODO_CUERPO.COGEP,
    articulos: [],
    descripcion:
      'Código Orgánico General de Procesos (Registro Oficial Suplemento 506, 2015). Regula la actividad procesal en todas las materias salvo la constitucional, electoral y penal: sistema oral por audiencias, procedimientos ordinario, sumario, ejecutivo, monitorio y voluntario, prueba, recursos (apelación, casación, aclaración y ampliación) y ejecución.',
  },
  {
    cuerpo: 'COGEP',
    etiqueta: 'COGEP arts. 73 a 77 — Términos y plazos',
    articulos: ['73', '74', '75', '76', '77'],
    descripcion:
      'Los términos se cuentan en días hábiles y los plazos en días calendario. Los términos y plazos corren desde el día siguiente a la notificación. Son improrrogables salvo disposición de la ley o acuerdo de las partes cuando la ley lo permite. Clave para calcular el vencimiento de la apelación, la casación, la contestación de la demanda y demás actuaciones.',
  },
  {
    cuerpo: 'COGEP',
    etiqueta: 'COGEP arts. 256 a 258 — Recurso de apelación',
    articulos: ['256', '257', '258'],
    descripcion:
      'Procede contra las sentencias y autos interlocutorios de primera instancia y contra las providencias para las que la ley lo conceda. Se interpone de manera oral en la audiencia y se fundamenta por escrito dentro del término de diez (10) días de notificada la sentencia o el auto por escrito; la contraparte contesta la fundamentación en el término de diez (10) días. Plazo de apelación: 10 días término (hábiles). Si no se fundamenta a tiempo, el recurso se tiene por no interpuesto. Puede concederse con efecto suspensivo, no suspensivo o diferido.',
  },
  {
    cuerpo: 'COGEP',
    etiqueta: 'COGEP arts. 266 a 277 — Recurso de casación',
    articulos: ['266', '267', '268', '277'],
    descripcion:
      'Procede contra sentencias y autos que pongan fin a los procesos de conocimiento dictados por las cortes provinciales y tribunales contencioso administrativo y tributario. Se interpone por escrito dentro del término de treinta (30) días posteriores a la ejecutoria de la sentencia o auto, o del auto que resuelva la aclaración o ampliación. Debe fundarse en las causales del art. 268 (errores in procedendo, falta de motivación, errónea valoración de la prueba, aplicación indebida, falta de aplicación o errónea interpretación de normas de derecho). Lo resuelve la Corte Nacional de Justicia.',
  },
  {
    cuerpo: 'COGEP',
    etiqueta:
      'COGEP arts. 253 a 255 — Aclaración, ampliación, revocatoria y reforma',
    articulos: ['253', '254', '255'],
    descripcion:
      'La aclaración procede si la sentencia o auto es oscuro; la ampliación, si no se resolvieron todos los asuntos sometidos a decisión o se omitió resolver sobre frutos, intereses o costas. Los autos de sustanciación admiten revocatoria y reforma. Se piden en la audiencia o por escrito dentro del término de tres (3) días de notificada la decisión por escrito; mientras se resuelven se interrumpe el término para apelar o casar.',
  },
  {
    cuerpo: 'COGEP',
    etiqueta:
      'COGEP arts. 289 a 291 y 332 a 333 — Procedimientos ordinario y sumario',
    articulos: ['289', '291', '332', '333'],
    descripcion:
      'Procedimiento ordinario: para lo que no tenga trámite especial; término de treinta (30) días para contestar la demanda; audiencia preliminar y audiencia de juicio. Procedimiento sumario: entre otros, controversias laborales, alimentos, divorcio contencioso, posesión y despido intempestivo; término de quince (15) días para contestar la demanda (diez en materia de niñez) y audiencia única con dos fases. En la demanda y la contestación se anuncia toda la prueba.',
  },
  {
    cuerpo: 'COGEP',
    etiqueta: 'COGEP art. 245 — Abandono del proceso',
    articulos: ['245', '246', '247'],
    descripcion:
      'Se declara el abandono del proceso en primera o segunda instancia o en casación cuando todas las partes cesan en su prosecución durante el término de ochenta (80) días contados desde la última diligencia o petición. No procede en causas de menores, alimentos ni en la etapa de ejecución, entre otras excepciones. Declarado el abandono, en primera instancia no se puede volver a demandar.',
  },

  // Código del Trabajo
  {
    cuerpo: 'Código del Trabajo',
    etiqueta: NODO_CUERPO['Código del Trabajo'],
    articulos: [],
    descripcion:
      'Código del Trabajo de Ecuador (codificación de 2005, con reformas). Regula las relaciones entre empleadores y trabajadores: contrato individual, jornada, remuneraciones adicionales, terminación del contrato, visto bueno, desahucio, despido intempestivo e ineficaz, indemnizaciones y prescripción de las acciones laborales.',
  },
  {
    cuerpo: 'Código del Trabajo',
    etiqueta:
      'Código del Trabajo art. 172 — Visto bueno: causales del empleador',
    articulos: ['172'],
    descripcion:
      'El empleador puede dar por terminado el contrato, previo visto bueno del inspector del trabajo, por: 1) faltas repetidas e injustificadas de puntualidad o asistencia, o abandono del trabajo por más de tres días consecutivos sin causa justa dentro de un mismo mes; 2) indisciplina o desobediencia grave a los reglamentos internos legalmente aprobados; 3) falta de probidad o conducta inmoral; 4) injurias graves al empleador, su familia o representante; 5) ineptitud manifiesta para la labor; 6) denuncia injustificada ante el IESS; 7) no acatar las medidas de seguridad, prevención e higiene; 8) acoso laboral. Terminado por visto bueno no se paga indemnización por despido.',
  },
  {
    cuerpo: 'Código del Trabajo',
    etiqueta:
      'Código del Trabajo art. 173 — Visto bueno: causales del trabajador',
    articulos: ['173'],
    descripcion:
      'El trabajador puede dar por terminado el contrato, previo visto bueno, por: 1) injurias graves del empleador, su familia o representantes; 2) disminución o falta de pago o de puntualidad en el abono de la remuneración pactada; 3) exigencia de ejecutar una labor distinta a la convenida, salvo urgencia; 4) acoso laboral. Concedido el visto bueno, el trabajador tiene derecho a las indemnizaciones por despido intempestivo.',
  },
  {
    cuerpo: 'Código del Trabajo',
    etiqueta: 'Código del Trabajo arts. 183 y 621 — Trámite del visto bueno',
    articulos: ['183', '621', '622'],
    descripcion:
      'El visto bueno se pide por escrito al inspector del trabajo, que notifica a la otra parte y le concede dos (2) días para contestar; luego investiga y resuelve dentro del tercer día. Si lo pide el empleador puede pedir la suspensión inmediata del trabajador consignando la remuneración de un mes. La resolución del inspector no es definitiva: puede impugnarse ante el juez del trabajo, que la considera como informe.',
  },
  {
    cuerpo: 'Código del Trabajo',
    etiqueta:
      'Código del Trabajo arts. 188 y 185 — Despido intempestivo e indemnización',
    articulos: ['188', '185'],
    descripcion:
      'Despido intempestivo: el empleador termina el contrato sin causa legal ni visto bueno. Indemnización (art. 188): hasta tres años de servicio, tres meses de remuneración; más de tres años, un mes por cada año de servicio sin pasar de veinticinco meses; la fracción de año cuenta como año completo. Además se paga la bonificación por desahucio (art. 185): el 25 % de la última remuneración mensual por cada año de servicio. Se calcula con la última remuneración, incluidas las horas suplementarias y extraordinarias habituales.',
  },
  {
    cuerpo: 'Código del Trabajo',
    etiqueta: 'Código del Trabajo art. 195.1 a 195.3 — Despido ineficaz',
    articulos: ['195.1', '195.2', '195.3'],
    descripcion:
      'Es ineficaz el despido de una mujer embarazada o en período de lactancia y el de dirigentes sindicales en funciones. La acción se presenta ante el juez del trabajo en el plazo máximo de treinta (30) días desde el despido; el juez puede ordenar el reintegro inmediato. Declarada la ineficacia, la relación se entiende no interrumpida y se pagan las remuneraciones pendientes con un 10 % de recargo. Si la persona no acepta el reintegro, recibe además una indemnización equivalente a un año de remuneración, más la del despido intempestivo.',
  },
  {
    cuerpo: 'Código del Trabajo',
    etiqueta: 'Código del Trabajo art. 184 — Desahucio',
    articulos: ['184', '185'],
    descripcion:
      'Desahucio: aviso por escrito del trabajador al empleador de que quiere terminar el contrato, con al menos quince (15) días de anticipación, presentado ante el inspector del trabajo. El empleador paga la bonificación del 25 % de la última remuneración mensual por cada año de servicio (art. 185), y la liquidación de haberes pendientes (décimos, vacaciones no gozadas).',
  },
  {
    cuerpo: 'Código del Trabajo',
    etiqueta: 'Código del Trabajo arts. 47 y 55 — Jornada y horas extra',
    articulos: ['47', '55'],
    descripcion:
      'Jornada máxima: ocho horas diarias y cuarenta semanales. Horas suplementarias (después de la jornada, hasta las 24h00): recargo del 50 %, máximo cuatro al día y doce a la semana; entre las 24h00 y las 06h00, recargo del 100 %. Horas extraordinarias (sábados, domingos y feriados): recargo del 100 %. Requieren acuerdo escrito entre las partes.',
  },
  {
    cuerpo: 'Código del Trabajo',
    etiqueta:
      'Código del Trabajo arts. 635 y 636 — Prescripción de acciones laborales',
    articulos: ['635', '636'],
    descripcion:
      'Las acciones provenientes de los actos y contratos de trabajo prescriben en tres (3) años contados desde la terminación de la relación laboral. Prescriben en un mes las acciones del empleador para despedir o dar por terminado el contrato y las del trabajador para separarse con causa justa. La prescripción se interrumpe con la citación de la demanda o el reclamo ante el inspector.',
  },

  // LOPDP
  {
    cuerpo: 'LOPDP',
    etiqueta: NODO_CUERPO.LOPDP,
    articulos: [],
    descripcion:
      'Ley Orgánica de Protección de Datos Personales (Registro Oficial Suplemento 459, 26 de mayo de 2021). Regula el tratamiento de datos personales por entidades públicas y privadas: bases de legitimación, consentimiento, derechos del titular (ARCO y portabilidad), datos sensibles, seguridad, notificación de vulneraciones, delegado de protección de datos, transferencias internacionales y régimen sancionador de la Superintendencia de Protección de Datos.',
  },
  {
    cuerpo: 'LOPDP',
    etiqueta: 'LOPDP arts. 7 y 8 — Tratamiento legítimo y consentimiento',
    articulos: ['7', '8'],
    descripcion:
      'El tratamiento es legítimo solo si hay una base: consentimiento del titular, obligación legal, orden judicial, interés público, ejecución de un contrato o medidas precontractuales, interés vital o interés legítimo del responsable (art. 7). El consentimiento debe ser libre, específico, informado e inequívoco (art. 8); puede revocarse en cualquier momento sin efecto retroactivo. El responsable debe poder demostrar que lo obtuvo.',
  },
  {
    cuerpo: 'LOPDP',
    etiqueta: 'LOPDP arts. 12 a 17 — Derechos ARCO y portabilidad',
    articulos: ['12', '13', '14', '15', '16', '17'],
    descripcion:
      'Derechos del titular: información sobre el tratamiento (art. 12), acceso (13), rectificación y actualización (14), eliminación (15), oposición (16) y portabilidad (17), conocidos como derechos ARCO. Se ejercen ante el responsable del tratamiento, que debe responder sin costo; para el acceso, la rectificación y la eliminación el plazo es de quince (15) días. Si el responsable no responde o lo niega, el titular puede reclamar ante la Autoridad de Protección de Datos.',
  },
  {
    cuerpo: 'LOPDP',
    etiqueta: 'LOPDP arts. 25 y 26 — Datos sensibles',
    articulos: ['25', '26'],
    descripcion:
      'Son datos sensibles los de etnia, identidad de género, identidad cultural, religión, ideología, filiación política, pasado judicial, condición migratoria, orientación sexual, salud, datos biométricos y genéticos, entre otros (art. 4 y 25). Su tratamiento está prohibido salvo excepciones del art. 26, como el consentimiento explícito del titular, una obligación legal o la defensa de un derecho en un proceso judicial. Los datos de niñas, niños y adolescentes tienen protección reforzada.',
  },
  {
    cuerpo: 'LOPDP',
    etiqueta: 'LOPDP arts. 43 y 46 — Vulneración de seguridad de los datos',
    articulos: ['37', '43', '46'],
    descripcion:
      'El responsable debe aplicar medidas de seguridad técnicas y organizativas adecuadas al riesgo (art. 37). Ante una vulneración de la seguridad de los datos debe notificar a la Autoridad de Protección de Datos en un término máximo de cinco (5) días desde que la conoce (art. 43) y al titular sin dilación cuando pueda afectar sus derechos (art. 46), indicando qué pasó, los datos afectados y las medidas tomadas.',
  },
  {
    cuerpo: 'LOPDP',
    etiqueta:
      'LOPDP arts. 48, 71 y 72 — Delegado de protección de datos y sanciones',
    articulos: ['48', '71', '72'],
    descripcion:
      'Debe designarse un delegado de protección de datos cuando el tratamiento lo haga el sector público, cuando se traten a gran escala datos sensibles o cuando el tratamiento requiera control sistemático de titulares (art. 48). Las infracciones leves y graves se sancionan con multas calculadas sobre el volumen de negocios del ejercicio anterior (para el sector privado, de 0,1 % a 0,7 % las leves y de 0,7 % a 1 % las graves), además de medidas correctivas.',
  },
];

const etiquetaDe = (cuerpo: CuerpoNormativo, articulo: string): string => {
  const norma = NORMAS_BASE.find(
    (n) => n.cuerpo === cuerpo && n.articulos.includes(articulo),
  );
  if (!norma) throw new Error(`Falta ${cuerpo} art. ${articulo}`);
  return norma.etiqueta;
};

/**
 * Aristas del conjunto: cada artículo con su cuerpo normativo (CITA_NORMA) y
 * algunos cruces que ayudan al asistente a encadenar normas
 * (RELACIONADO_CON). El RAG manda hasta 5 relaciones por nodo.
 */
export const RELACIONES_BASE: readonly RelacionBase[] = [
  ...NORMAS_BASE.filter((n) => n.articulos.length > 0).map((n) => ({
    origen: n.etiqueta,
    destino: NODO_CUERPO[n.cuerpo],
    relacion: 'CITA_NORMA' as const,
  })),
  // Derecho a recurrir (Constitución) → apelación y casación (COGEP).
  {
    origen: etiquetaDe('Constitución', '76'),
    destino: etiquetaDe('COGEP', '256'),
    relacion: 'RELACIONADO_CON',
  },
  {
    origen: etiquetaDe('Constitución', '76'),
    destino: etiquetaDe('COGEP', '266'),
    relacion: 'RELACIONADO_CON',
  },
  // Términos (COGEP) → cómputo de los recursos.
  {
    origen: etiquetaDe('COGEP', '73'),
    destino: etiquetaDe('COGEP', '256'),
    relacion: 'RELACIONADO_CON',
  },
  {
    origen: etiquetaDe('COGEP', '73'),
    destino: etiquetaDe('COGEP', '266'),
    relacion: 'RELACIONADO_CON',
  },
  // Despido intempestivo: se demanda en procedimiento sumario (COGEP).
  {
    origen: etiquetaDe('Código del Trabajo', '188'),
    destino: etiquetaDe('COGEP', '332'),
    relacion: 'RELACIONADO_CON',
  },
  // Visto bueno: causales → trámite.
  {
    origen: etiquetaDe('Código del Trabajo', '172'),
    destino: etiquetaDe('Código del Trabajo', '183'),
    relacion: 'RELACIONADO_CON',
  },
  {
    origen: etiquetaDe('Código del Trabajo', '173'),
    destino: etiquetaDe('Código del Trabajo', '183'),
    relacion: 'RELACIONADO_CON',
  },
  {
    origen: etiquetaDe('Código del Trabajo', '173'),
    destino: etiquetaDe('Código del Trabajo', '188'),
    relacion: 'RELACIONADO_CON',
  },
  // Principios laborales (Constitución) → despido.
  {
    origen: etiquetaDe('Constitución', '326'),
    destino: etiquetaDe('Código del Trabajo', '188'),
    relacion: 'RELACIONADO_CON',
  },
  // Protección de datos (Constitución) → LOPDP.
  {
    origen: etiquetaDe('Constitución', '66.19'),
    destino: etiquetaDe('LOPDP', '12'),
    relacion: 'RELACIONADO_CON',
  },
  {
    origen: etiquetaDe('Constitución', '66.19'),
    destino: etiquetaDe('LOPDP', '8'),
    relacion: 'RELACIONADO_CON',
  },
];
