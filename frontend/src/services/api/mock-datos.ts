import type { ActividadResumen, PasoPreparacion, Recordatorio } from '@/features/agenda/contrato';
import type { Caso, PersonaRef } from '@/features/casos/contrato';
import type { Cliente } from '@/features/clientes/contrato';
import type { OperacionIa } from '@/features/asistente/contrato';
import type { Documento } from '@/features/documentos/contrato';
import type { RevisionIa } from '@/features/revision/contrato';
import { registrarEstado } from './mock-guardado';

// Datos de trabajo de cada empresa en la API simulada: casos, clientes,
// documentos y actividades (el historial del asistente vive en el teléfono). Juntos
// porque se cruzan (el próximo plazo de un caso sale de su agenda; una
// búsqueda mira todo). ACCONS arranca con los del diseño; las demás, vacías.

export type CasoGuardado = Omit<Caso, 'cliente' | 'responsable' | 'proximoPlazo'> & {
  clienteId: string | null;
  responsable: PersonaRef;
};
export type ClienteGuardado = Omit<Cliente, 'totalCasos' | 'casos'>;
export type DocumentoGuardado = Omit<Documento, 'caso'> & {
  casoId: string | null;
  /** Al aprobarlo, ¿se cambió algún dato? Lo usa la bandeja (aprobada o corregida). */
  corregido?: boolean;
};
/** Escrito enviado a revisión (los documentos salen de `documentos`). */
export type EscritoEnRevision = Omit<RevisionIa, 'caso' | 'tipo' | 'documentoId'> & { casoId: string | null };
/** Una fila de consumos_ia: solo números, nunca el texto. */
export type ConsumoGuardado = { operacion: OperacionIa; tokensEntrada: number; tokensSalida: number; creadoEn: string };
export type ActividadGuardada = Omit<ActividadResumen, 'caso'> & {
  casoId: string | null;
  notas: string | null;
  recordatorios: Recordatorio[];
  preparacion: PasoPreparacion[];
  documentoIds: string[];
  creadoEn: string;
};
type Almacen = {
  casos: CasoGuardado[];
  clientes: ClienteGuardado[];
  documentos: DocumentoGuardado[];
  actividades: ActividadGuardada[];
  escritos: EscritoEnRevision[];
  consumos: ConsumoGuardado[];
};

export const ACCONS = 'emp-accons';
const DIA = 24 * 60 * 60 * 1000;

let empresas = new Map<string, Almacen>();
let contador = 0;

/** Los datos de la empresa (se crean vacíos la primera vez). Se pueden cambiar en el lugar. */
export function datosDe(empresaId: string): Almacen {
  let datos = empresas.get(empresaId);
  if (!datos) {
    datos = { casos: [], clientes: [], documentos: [], actividades: [], escritos: [], consumos: [] };
    empresas.set(empresaId, datos);
  }
  return datos;
}

/** Id nuevo y único en esta ejecución del mock. */
export const nuevoId = (prefijo: string) => `${prefijo}-n${++contador}`;

/** A medianoche de hoy + días, a esa hora (hora local). */
function enDias(dias: number, hora = 0, minuto = 0) {
  const d = new Date();
  d.setHours(hora, minuto, 0, 0);
  return new Date(d.getTime() + dias * DIA).toISOString();
}

function datosAccons(): Almacen {
  const hace = (dias: number) => new Date(Date.now() - dias * DIA).toISOString();
  const maria = { id: 'usr-mflopez', nombre: 'María Fernanda López' };
  const carlos = { id: 'usr-candrade', nombre: 'Carlos Andrade' };
  const demo = { id: 'usr-demo', nombre: 'Usuario Demo' };

  const cliente = (
    id: string,
    tipo: 'persona' | 'empresa',
    nombre: string,
    identificacion: string,
    extra: Partial<ClienteGuardado> = {},
  ): ClienteGuardado => ({
    id,
    tipo,
    nombre,
    identificacion,
    contactoPrincipal: null,
    correo: null,
    telefono: null,
    direccion: null,
    notas: null,
    responsable: null,
    creadoEn: '2025-03-10T15:00:00.000Z',
    ...extra,
  });
  const clientes = [
    cliente('cli-1', 'persona', 'Pedro Salinas', '1712345675', {
      correo: 'pedro.salinas@gmail.com',
      telefono: '+593 99 456 7812',
      direccion: 'Av. Amazonas N24-12, Quito',
      responsable: maria,
    }),
    cliente('cli-2', 'empresa', 'Inmobiliaria Los Andes Cía. Ltda.', '1792345678001', {
      contactoPrincipal: 'Gabriela Mora',
      correo: 'legal@losandes.ec',
      telefono: '+593 2 245 9087',
      responsable: carlos,
    }),
    cliente('cli-3', 'empresa', 'Textiles del Pacífico S.A.', '0991234567001', {
      contactoPrincipal: 'Raúl Vera',
      correo: 'gerencia@textilespacifico.ec',
      responsable: demo,
    }),
    cliente('cli-4', 'empresa', 'Comercial Andina S.A.', '1791234567001', {
      contactoPrincipal: 'Lorena Paz',
      responsable: maria,
    }),
    cliente('cli-5', 'persona', 'Ana María Rivas', '0908765431', { telefono: '0987654321' }),
    cliente('cli-6', 'persona', 'Lucía Cevallos', '0104567896'),
  ];

  const evento = (
    id: string,
    tipo: Caso['eventos'][number]['tipo'],
    titulo: string,
    dias: number,
    autor: string | null,
    detalle: string | null = null,
  ) => ({
    id,
    tipo,
    titulo,
    detalle,
    fecha: hace(-dias),
    autor,
  });
  const caso = (
    c: Omit<CasoGuardado, 'creadoEn' | 'actualizadoEn' | 'eventos'> & { eventos?: Caso['eventos']; dias: number },
  ): CasoGuardado => {
    const { dias, eventos, ...resto } = c;
    return {
      ...resto,
      creadoEn: hace(dias + 30),
      actualizadoEn: hace(dias),
      eventos: eventos ?? [evento(`${c.id}-e1`, 'creado', 'Caso creado', -dias - 30, c.responsable.nombre)],
    };
  };
  const casos = [
    caso({
      id: 'cas-0142',
      numero: '0142',
      titulo: 'Despido intempestivo',
      materia: 'laboral',
      estado: 'en_tramite',
      clienteId: 'cli-1',
      responsable: maria,
      numeroJudicial: '17371-2026-00412',
      descripcion:
        'El trabajador fue despedido sin aviso tras 6 años. Se reclama la indemnización del artículo 188 del Código del Trabajo y los haberes pendientes.',
      dias: 0.1,
      eventos: [
        evento('e3', 'documento', 'Se agregó "Acta de finiquito.jpg"', -1, 'María Fernanda López'),
        evento('e2', 'audiencia', 'Audiencia preliminar fijada', -5, 'Carlos Andrade', 'Unidad Judicial de Trabajo de Quito'),
        evento('e1', 'creado', 'Caso creado', -20, 'María Fernanda López'),
      ],
    }),
    caso({
      id: 'cas-0138',
      numero: '0138',
      titulo: 'Terminación de arrendamiento',
      materia: 'civil',
      estado: 'pendiente',
      clienteId: 'cli-2',
      responsable: carlos,
      numeroJudicial: null,
      descripcion: 'El arrendatario dejó de pagar 4 meses. Se busca terminar el contrato y recuperar el local.',
      dias: 2,
    }),
    caso({
      id: 'cas-0131',
      numero: '0131',
      titulo: 'Reclamo administrativo',
      materia: 'tributario',
      estado: 'en_tramite',
      clienteId: 'cli-3',
      responsable: demo,
      numeroJudicial: null,
      descripcion: 'Reclamo por la glosa del impuesto a la renta 2024.',
      dias: 4,
    }),
    caso({
      id: 'cas-0119',
      numero: '0119',
      titulo: 'Reforma de estatutos',
      materia: 'societario',
      estado: 'cerrado',
      clienteId: 'cli-4',
      responsable: maria,
      numeroJudicial: null,
      descripcion: null,
      dias: 30,
    }),
  ];

  const documento = (
    d: Omit<DocumentoGuardado, 'resumen' | 'datos' | 'revisadoPor' | 'revisadoEn'> & Partial<DocumentoGuardado>,
  ): DocumentoGuardado => ({
    resumen: null,
    datos: [],
    revisadoPor: null,
    revisadoEn: null,
    ...d,
  });
  const documentos = [
    documento({
      id: 'doc-1',
      nombre: 'Demanda.pdf',
      tipo: 'pdf',
      tamano: 845_000,
      paginas: 8,
      casoId: 'cas-0142',
      estado: 'pendiente',
      subidoPor: maria,
      subidoEn: hace(3),
      resumen: 'Demanda laboral por despido intempestivo con reclamo de indemnización y haberes pendientes.',
      datos: [
        { clave: 'partes', titulo: 'Partes', valor: 'Pedro Salinas vs. Distribuidora El Sol S.A.' },
        { clave: 'pretension', titulo: 'Pretensión', valor: 'Indemnización por despido intempestivo' },
        { clave: 'fecha', titulo: 'Fecha de presentación', valor: '14/11/2026' },
        { clave: 'cuantia', titulo: 'Cuantía', valor: 'USD 18.400' },
      ],
    }),
    documento({
      id: 'doc-2',
      nombre: 'Contrato de trabajo.pdf',
      tipo: 'pdf',
      tamano: 1_320_000,
      paginas: 12,
      casoId: 'cas-0142',
      estado: 'analizado',
      subidoPor: maria,
      subidoEn: hace(10),
      resumen: 'Contrato indefinido desde 2020 con jornada completa. La cláusula 4 regula el plazo y la renovación.',
      datos: [
        { clave: 'partes', titulo: 'Partes', valor: 'Distribuidora El Sol S.A. y Pedro Salinas' },
        { clave: 'inicio', titulo: 'Inicio', valor: '02/03/2020' },
        { clave: 'remuneracion', titulo: 'Remuneración', valor: 'USD 1.150 mensuales' },
      ],
      revisadoPor: maria,
      revisadoEn: hace(9),
    }),
    documento({
      id: 'doc-3',
      nombre: 'Contestación.docx',
      tipo: 'docx',
      tamano: 96_000,
      paginas: 5,
      casoId: 'cas-0138',
      estado: 'analizado',
      subidoPor: carlos,
      subidoEn: hace(6),
      resumen: 'Borrador de contestación a la demanda de terminación.',
      revisadoPor: carlos,
      revisadoEn: hace(5),
    }),
    documento({
      id: 'doc-4',
      nombre: 'Acta de finiquito.jpg',
      tipo: 'imagen',
      tamano: 2_100_000,
      paginas: null,
      casoId: 'cas-0142',
      estado: 'sin_analizar',
      subidoPor: maria,
      subidoEn: hace(1),
    }),
    documento({
      id: 'doc-5',
      nombre: 'Poder especial.pdf',
      tipo: 'pdf',
      tamano: 410_000,
      paginas: 3,
      casoId: 'cas-0119',
      estado: 'pendiente',
      subidoPor: demo,
      subidoEn: hace(12),
      resumen: 'Poder especial para la reforma de estatutos.',
      datos: [
        { clave: 'otorgante', titulo: 'Otorgante', valor: 'Comercial Andina S.A.' },
        { clave: 'apoderado', titulo: 'Apoderado', valor: 'María Fernanda López' },
      ],
    }),
    documento({
      id: 'doc-6',
      nombre: 'Informe pericial.docx',
      tipo: 'docx',
      tamano: 230_000,
      paginas: 9,
      casoId: 'cas-0131',
      estado: 'sin_analizar',
      subidoPor: demo,
      subidoEn: hace(2),
    }),
    documento({
      id: 'doc-7',
      nombre: 'Contrato de arrendamiento.pdf',
      tipo: 'pdf',
      tamano: 990_000,
      paginas: 12,
      casoId: 'cas-0138',
      estado: 'analizado',
      subidoPor: carlos,
      subidoEn: hace(20),
      resumen:
        'Contrato de arrendamiento de local comercial con renovación automática salvo aviso previo por escrito. Incluye garantía y penalidad por terminación anticipada.',
      datos: [
        { clave: 'inicio', titulo: 'Inicio', valor: '01/02/2024' },
        { clave: 'plazo', titulo: 'Plazo', valor: '24 meses' },
        { clave: 'aviso', titulo: 'Aviso previo', valor: '60 días' },
        { clave: 'canon', titulo: 'Canon', valor: 'USD 1.800' },
      ],
      revisadoPor: carlos,
      revisadoEn: hace(19),
    }),
  ];

  const actividad = (
    a: Omit<ActividadGuardada, 'notas' | 'recordatorios' | 'preparacion' | 'documentoIds' | 'creadoEn' | 'completada' | 'lugar'> &
      Partial<ActividadGuardada>,
  ): ActividadGuardada => ({
    lugar: null,
    completada: false,
    notas: null,
    recordatorios: ['1d'],
    preparacion: [],
    documentoIds: [],
    creadoEn: hace(7),
    ...a,
  });
  const actividades = [
    actividad({
      id: 'act-1',
      tipo: 'tarea',
      titulo: 'Revisar contrato',
      fecha: enDias(0, 9),
      casoId: 'cas-0138',
      responsable: carlos,
    }),
    actividad({
      id: 'act-2',
      tipo: 'audiencia',
      titulo: 'Audiencia preliminar',
      fecha: enDias(2, 9, 30),
      lugar: 'Unidad Judicial de Trabajo, Quito',
      casoId: 'cas-0142',
      responsable: maria,
      recordatorios: ['1d', '3d'],
      notas: 'Llevar copia certificada del contrato.',
      preparacion: [
        { id: 'p1', texto: 'Revisar demanda y contestación', hecho: true },
        { id: 'p2', texto: 'Preparar pruebas documentales', hecho: false },
        { id: 'p3', texto: 'Confirmar asistencia del cliente', hecho: false },
      ],
      documentoIds: ['doc-1'],
    }),
    actividad({
      id: 'act-3',
      tipo: 'plazo',
      titulo: 'Contestar la demanda',
      fecha: enDias(2, 12),
      casoId: 'cas-0142',
      responsable: maria,
    }),
    actividad({
      id: 'act-4',
      tipo: 'reunion',
      titulo: 'Reunión con cliente',
      fecha: enDias(2, 16),
      lugar: 'Oficina ACCONS',
      casoId: 'cas-0142',
      responsable: demo,
    }),
    actividad({
      id: 'act-5',
      tipo: 'tarea',
      titulo: 'Redactar contestación',
      fecha: enDias(1, 10),
      casoId: 'cas-0131',
      responsable: demo,
    }),
    actividad({
      id: 'act-6',
      tipo: 'plazo',
      titulo: 'Responder requerimiento',
      fecha: enDias(4, 17),
      casoId: 'cas-0131',
      responsable: maria,
    }),
    actividad({
      id: 'act-7',
      tipo: 'audiencia',
      titulo: 'Audiencia en el SRI',
      fecha: enDias(6, 10),
      lugar: 'SRI, Av. Amazonas',
      casoId: 'cas-0131',
      responsable: demo,
    }),
    actividad({
      id: 'act-8',
      tipo: 'plazo',
      titulo: 'Presentar escrito de pruebas',
      fecha: enDias(-1, 17),
      casoId: 'cas-0138',
      responsable: carlos,
    }),
    actividad({
      id: 'act-9',
      tipo: 'tarea',
      titulo: 'Enviar poder especial',
      fecha: enDias(-3, 11),
      casoId: 'cas-0119',
      responsable: maria,
      completada: true,
    }),
  ];

  // Bandeja de revisión: un escrito por revisar y uno ya rechazado.
  const escritos: EscritoEnRevision[] = [
    {
      id: 'rev-1',
      titulo: 'Contestación a la demanda',
      texto:
        'SEÑOR JUEZ DE LA UNIDAD JUDICIAL DE TRABAJO DE [CIUDAD]\n\nDistribuidora El Sol S.A., dentro del proceso N.º [N.º DE PROCESO], contesto la demanda y propongo excepciones previas en los siguientes términos:\n\nPrimero. Niego los fundamentos de hecho y de derecho de la demanda.\nSegundo. Propongo la excepción de [EXCEPCIÓN].\n\nFirma: [NOMBRE DEL ABOGADO], matrícula [N.º DE MATRÍCULA]',
      notas: ['Completar [N.º DE PROCESO]', 'Completar [EXCEPCIÓN]', 'Revisar los fundamentos citados'],
      casoId: 'cas-0142',
      estado: 'pendiente',
      enviadoPor: carlos,
      enviadoEn: hace(0.05),
      revisadoPor: null,
      revisadoEn: null,
      motivo: null,
    },
    {
      id: 'rev-2',
      titulo: 'Escrito de impulso procesal',
      texto: 'SEÑOR JUEZ DE LA UNIDAD JUDICIAL CIVIL DE [CIUDAD]\n\nPido que se despache la causa y se fije fecha para la audiencia.',
      notas: [],
      casoId: 'cas-0138',
      estado: 'rechazada',
      enviadoPor: carlos,
      enviadoEn: hace(4),
      revisadoPor: maria,
      revisadoEn: hace(3),
      motivo: 'La causa ya tiene audiencia fijada; no hace falta.',
    },
  ];
  // Consumo de IA de este mes (pocos días atrás, para que caiga en el mes).
  const consumo = (operacion: OperacionIa, tokensEntrada: number, tokensSalida: number, minutos: number): ConsumoGuardado => ({
    operacion,
    tokensEntrada,
    tokensSalida,
    creadoEn: new Date(Date.now() - minutos * 60_000).toISOString(),
  });
  const consumos = [
    consumo('consultar', 220, 140, 30),
    consumo('consultar', 180, 95, 90),
    consumo('analizar_documento', 2_400, 610, 120),
    consumo('redactar', 520, 1_380, 200),
  ];

  return { casos, clientes, documentos, actividades, escritos, consumos };
}

export function reiniciarDatos() {
  empresas = new Map([[ACCONS, datosAccons()]]);
  contador = 0;
}
reiniciarDatos();
registrarEstado('datos', () => ({ empresas, contador }), (e) => {
  ({ empresas, contador } = e);
});
