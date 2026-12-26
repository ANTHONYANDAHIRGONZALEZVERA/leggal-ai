import {
  MAXIMOS_IA,
  type NivelRiesgo,
  type OperacionIa,
  type RespuestaAnalisis,
  type RespuestaConsulta,
  type RespuestaConsumo,
  type RespuestaRedaccion,
  type RespuestaTranscripcion,
} from '@/features/asistente/contrato';
import { quitarAcentos } from '@/utils/texto';

import { exigirPermiso, negado } from './mock-administracion';
import { datosDe } from './mock-datos';
import type { HerramientasTrabajo } from './mock-trabajo';

// Asistente de IA en la API simulada, con el contrato de Joel (docs/api/ia.md).
// Como su ProveedorSimulado: sin modelo, responde siempre igual a la misma
// entrada y nunca repite el texto recibido. Valida como el servidor (campos
// estrictos y topes) para que las pantallas vean los mismos errores.

type Cuerpo = Record<string, unknown>;
type Persona = { id: string };

export const ADVERTENCIA_LEGAL =
  'Respuesta generada por IA con fines orientativos. No reemplaza el criterio de un abogado: revísala antes de usarla con un cliente o ante una autoridad.';

/** Lo que "oye" la API simulada en cualquier audio. */
export const TRANSCRIPCION_SIMULADA = '¿Qué audiencias tengo esta semana y quién es el responsable?';

/** Tokens aproximados (4 caracteres por token, como el servidor cuando el proveedor no informa). */
const tokens = (...textos: string[]) => Math.ceil(textos.join('').length / 4);

type Campo = { obligatorio: boolean; maximo: number };
/** Valida un cuerpo estricto: campos de más (también tenantId), vacíos o largos → 400 con `campos`. */
function validar(cuerpo: Cuerpo, campos: Record<string, Campo | 'libre'>) {
  const errores: Record<string, string> = {};
  for (const clave of Object.keys(cuerpo)) if (!(clave in campos)) errores[clave] = 'Campo no permitido';
  for (const [clave, regla] of Object.entries(campos)) {
    if (regla === 'libre') continue;
    const valor = cuerpo[clave];
    if (valor === undefined) {
      if (regla.obligatorio) errores[clave] = 'Es obligatorio';
      continue;
    }
    if (typeof valor !== 'string' || !valor.trim()) errores[clave] = 'Escribe algo';
    else if (valor.trim().length > regla.maximo) errores[clave] = `Hasta ${regla.maximo} caracteres`;
  }
  return errores;
}

const NIVELES: { patron: RegExp; descripcion: string; nivel: NivelRiesgo }[] = [
  {
    patron: /penalidad|multa|clausula penal/,
    descripcion: 'Fija una penalidad: revisa su monto y cuándo se cobra.',
    nivel: 'alto',
  },
  {
    patron: /renovacion automatica|se renovara/,
    descripcion: 'Se renueva solo: anota la fecha para avisar si no se quiere seguir.',
    nivel: 'medio',
  },
  { patron: /garantia|deposito/, descripcion: 'Menciona una garantía: confirma el monto y cómo se devuelve.', nivel: 'bajo' },
  {
    patron: /despido|terminacion unilateral/,
    descripcion: 'Prevé una terminación unilateral: revisa la indemnización.',
    nivel: 'alto',
  },
];

const ROLES = [
  'arrendador',
  'arrendataria',
  'arrendatario',
  'arrendadora',
  'actor',
  'actora',
  'demandado',
  'demandada',
  'empleador',
  'trabajador',
  'trabajadora',
  'vendedor',
  'comprador',
];

function analizar(contenido: string): Omit<RespuestaAnalisis, 'advertenciaLegal' | 'tokensUsados'> {
  const plano = quitarAcentos(contenido).toLowerCase();
  const fechas = [...contenido.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b|\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)].map((m) =>
    m[1] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[6]}-${m[5].padStart(2, '0')}-${m[4].padStart(2, '0')}`,
  );
  const partes = ROLES.flatMap((rol) => {
    const m = new RegExp(`${rol}[a-z]*:?\\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?: [A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){1,3})`, 'i').exec(
      contenido.normalize('NFC'),
    );
    return m ? [{ nombre: m[1], rol }] : [];
  }).filter((p, i, todas) => todas.findIndex((x) => x.nombre === p.nombre) === i);
  const riesgos = NIVELES.filter((n) => n.patron.test(plano)).map(({ descripcion, nivel }) => ({ descripcion, nivel }));
  const palabras = contenido.trim().split(/\s+/).length;
  return {
    resumen: `Documento de ${palabras} palabras${fechas.length ? ` con ${fechas.length} fecha(s)` : ''}${partes.length ? ` y ${partes.length} parte(s) identificada(s)` : ''}.`,
    partes,
    fechasClave: [...new Set(fechas)].map((fecha, i) => ({
      fecha,
      descripcion: i === 0 ? 'Primera fecha del documento' : 'Fecha mencionada',
    })),
    riesgos,
    recomendaciones: riesgos.length
      ? ['Revisa con el cliente los puntos marcados antes de firmar o responder.']
      : ['No se encontraron cláusulas de riesgo típicas; igual revísalo completo.'],
  };
}

/** Hora de Ecuador: UTC-5 todo el año (sin horario de verano). */
const DESFASE_ECUADOR_MS = 5 * 60 * 60 * 1000;
const dos = (n: number) => String(n).padStart(2, '0');

/** El mes en curso en hora de Ecuador, como el servidor: [desde, hasta). */
export function mesEnEcuador(ahora = Date.now()) {
  const local = new Date(ahora - DESFASE_ECUADOR_MS);
  const anio = local.getUTCFullYear();
  const mes = local.getUTCMonth() + 1;
  const siguiente = mes === 12 ? { anio: anio + 1, mes: 1 } : { anio, mes: mes + 1 };
  return {
    desde: `${anio}-${dos(mes)}-01T00:00:00-05:00`,
    hasta: `${siguiente.anio}-${dos(siguiente.mes)}-01T00:00:00-05:00`,
    zonaHoraria: 'America/Guayaquil',
  };
}

const OPERACIONES: OperacionIa[] = ['consultar', 'analizar_documento', 'redactar'];

// Las frases van en minúscula para poder ir después de "Con los datos del caso";
// sin caso, la respuesta empezaba en minúscula ("los plazos dependen…").
function responder(consulta: string, conContexto: boolean, mensajesPrevios: number) {
  const texto = redactarRespuesta(consulta, conContexto, mensajesPrevios);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function redactarRespuesta(consulta: string, conContexto: boolean, mensajesPrevios: number) {
  const q = quitarAcentos(consulta).toLowerCase();
  const base = conContexto ? 'Con los datos del caso que me diste: ' : '';
  if (/plazo|apelar|apelacion|termino/.test(q))
    return `${base}los plazos dependen del tipo de proceso. Revisa el COGEP y confirma la fecha de notificación: desde ahí se cuenta.`;
  if (/riesgo|clausula/.test(q))
    return `${base}conviene revisar penalidades, renovaciones automáticas y garantías. Analiza el documento para verlas una por una.`;
  if (/redact|escrito|demanda|notificac/.test(q))
    return `${base}puedo prepararte un borrador. Usa "Redactar escrito" con el tipo de escrito y los datos de las partes.`;
  if (mensajesPrevios > 0) return `${base}sigo con lo que veníamos hablando. ¿Quieres que lo resuma o que prepare un borrador?`;
  return `${base}puedo responder consultas legales, analizar documentos y redactar borradores. ¿Por dónde empezamos?`;
}

export function crearRutasAsistente(h: HerramientasTrabajo) {
  const { fallar } = h;
  const exigir = (persona: Persona, sid: string) => exigirPermiso(h, persona, sid, 'asistente_ia', 'editar');
  const invalido = (campos: Record<string, string>) => fallar(400, 'VALIDACION', 'Revisa los datos enviados.', campos);
  const ok = (datos: unknown) => h.responder(200, datos);
  // Como consumos_ia: una fila por respuesta correcta, solo con números.
  const anotar = (empresaId: string, operacion: OperacionIa, entrada: number, salida: number) =>
    datosDe(empresaId).consumos.push({
      operacion,
      tokensEntrada: entrada,
      tokensSalida: salida,
      creadoEn: new Date().toISOString(),
    });

  return {
    'POST /ia/consultar': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid);
      if (negado(g)) return g;
      const errores = validar(cuerpo, {
        consulta: { obligatorio: true, maximo: MAXIMOS_IA.consulta },
        contexto: { obligatorio: false, maximo: MAXIMOS_IA.contexto },
        historial: 'libre',
      });
      const historial = cuerpo.historial;
      if (historial !== undefined) {
        const valido =
          Array.isArray(historial) &&
          historial.length <= MAXIMOS_IA.mensajesHistorial &&
          historial.every(
            (m) =>
              typeof m === 'object' &&
              m !== null &&
              Object.keys(m).every((k) => k === 'rol' || k === 'contenido') &&
              ['usuario', 'asistente'].includes((m as Cuerpo).rol as string) &&
              typeof (m as Cuerpo).contenido === 'string' &&
              ((m as Cuerpo).contenido as string).trim().length > 0 &&
              ((m as Cuerpo).contenido as string).length <= MAXIMOS_IA.mensajeHistorial,
          );
        if (!valido) errores.historial = `Hasta ${MAXIMOS_IA.mensajesHistorial} mensajes de usuario o asistente`;
      }
      if (Object.keys(errores).length) return invalido(errores);
      const consulta = (cuerpo.consulta as string).trim();
      const respuesta = responder(consulta, typeof cuerpo.contexto === 'string', Array.isArray(historial) ? historial.length : 0);
      anotar(g.empresaId, 'consultar', tokens(consulta), tokens(respuesta));
      return ok({
        respuesta,
        advertenciaLegal: ADVERTENCIA_LEGAL,
        tokensUsados: tokens(consulta, respuesta),
      } satisfies RespuestaConsulta);
    },
    // Propuesta del frontend (borrador): la API simulada no oye el audio, así
    // que transcribe siempre la misma pregunta. Valida el cuerpo como lo haría
    // el servidor: audio en base64, m4a y hasta un minuto.
    'POST /ia/transcribir': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid);
      if (negado(g)) return g;
      const errores: Record<string, string> = {};
      for (const clave of Object.keys(cuerpo))
        if (!['audio', 'formato', 'duracionMs'].includes(clave)) errores[clave] = 'Campo no permitido';
      if (typeof cuerpo.audio !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(cuerpo.audio)) errores.audio = 'Audio en base64';
      if (cuerpo.formato !== 'm4a') errores.formato = 'Solo m4a';
      const ms = cuerpo.duracionMs;
      if (typeof ms !== 'number' || ms <= 0 || ms > MAXIMOS_IA.audioMs) errores.duracionMs = 'Hasta un minuto';
      if (Object.keys(errores).length) return invalido(errores);
      return ok({ texto: TRANSCRIPCION_SIMULADA } satisfies RespuestaTranscripcion);
    },
    'POST /ia/analizar-documento': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid);
      if (negado(g)) return g;
      const errores = validar(cuerpo, {
        titulo: { obligatorio: false, maximo: MAXIMOS_IA.titulo },
        tipoDocumento: { obligatorio: false, maximo: MAXIMOS_IA.tipo },
        contenido: { obligatorio: true, maximo: MAXIMOS_IA.documento },
      });
      if (Object.keys(errores).length) return invalido(errores);
      const contenido = cuerpo.contenido as string;
      const resultado = analizar(contenido);
      anotar(g.empresaId, 'analizar_documento', tokens(contenido), tokens(resultado.resumen));
      return ok({
        ...resultado,
        advertenciaLegal: ADVERTENCIA_LEGAL,
        tokensUsados: tokens(contenido, resultado.resumen),
      } satisfies RespuestaAnalisis);
    },
    'POST /ia/redactar': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid);
      if (negado(g)) return g;
      const errores = validar(cuerpo, {
        tipoEscrito: { obligatorio: true, maximo: MAXIMOS_IA.tipo },
        jurisdiccion: { obligatorio: false, maximo: MAXIMOS_IA.tipo },
        instrucciones: { obligatorio: true, maximo: MAXIMOS_IA.instrucciones },
        datosPartes: 'libre',
      });
      const partes = cuerpo.datosPartes;
      if (partes !== undefined) {
        const valido =
          typeof partes === 'object' &&
          partes !== null &&
          !Array.isArray(partes) &&
          Object.keys(partes).length <= MAXIMOS_IA.datosPartes &&
          Object.entries(partes).every(
            ([k, v]) =>
              k.trim().length > 0 &&
              k.length <= MAXIMOS_IA.claveParte &&
              typeof v === 'string' &&
              v.length <= MAXIMOS_IA.valorParte,
          );
        if (!valido) errores.datosPartes = `Hasta ${MAXIMOS_IA.datosPartes} datos`;
      }
      if (Object.keys(errores).length) return invalido(errores);
      const tipo = (cuerpo.tipoEscrito as string).trim();
      const jurisdiccion = typeof cuerpo.jurisdiccion === 'string' ? cuerpo.jurisdiccion.trim() : 'Ecuador';
      const datos = (partes ?? {}) as Record<string, string>;
      const nombres = Object.entries(datos).filter(([, v]) => v.trim());
      const comparece = nombres.length ? nombres.map(([k, v]) => `${v} (${k})`).join(', ') : '[NOMBRE DEL COMPARECIENTE]';
      const borrador = [
        `SEÑOR JUEZ DE LA UNIDAD JUDICIAL DE [CIUDAD] (${jurisdiccion.toUpperCase()})`,
        '',
        `${comparece}, dentro del proceso N.º [N.º DE PROCESO], comparezco y presento ${tipo.toLowerCase()} en los siguientes términos:`,
        '',
        'Primero. [HECHOS PRINCIPALES SEGÚN LAS INSTRUCCIONES].',
        'Segundo. Fundamento mi pedido en las normas aplicables de la legislación ecuatoriana.',
        '',
        'Pido que se acepte este escrito y se dé el trámite correspondiente.',
        '',
        'Firma: [NOMBRE DEL ABOGADO], matrícula [N.º DE MATRÍCULA]',
      ].join('\n');
      const marcadores = [...new Set(borrador.match(/\[[^\]]+\]/g) ?? [])];
      anotar(g.empresaId, 'redactar', tokens(cuerpo.instrucciones as string), tokens(borrador));
      return ok({
        borrador,
        notasRevision: marcadores.map((m) => `Completar ${m}`),
        advertenciaLegal: ADVERTENCIA_LEGAL,
        tokensUsados: tokens(cuerpo.instrucciones as string, borrador),
      } satisfies RespuestaRedaccion);
    },
    // Panel de consumo: Administración en ver (no gasta cuota ni cuenta para el límite).
    'GET /ia/consumo': (_c: Cuerpo, persona: Persona, sid: string) => {
      const g = exigirPermiso(h, persona, sid, 'administracion', 'ver');
      if (negado(g)) return g;
      const periodo = mesEnEcuador();
      const [desde, hasta] = [Date.parse(periodo.desde), Date.parse(periodo.hasta)];
      const delMes = datosDe(g.empresaId).consumos.filter((c) => {
        const t = Date.parse(c.creadoEn);
        return t >= desde && t < hasta;
      });
      const sumar = (filas: typeof delMes) => {
        const tokensEntrada = filas.reduce((n, c) => n + c.tokensEntrada, 0);
        const tokensSalida = filas.reduce((n, c) => n + c.tokensSalida, 0);
        return { peticiones: filas.length, tokensEntrada, tokensSalida, tokensTotales: tokensEntrada + tokensSalida };
      };
      return ok({
        periodo,
        ...sumar(delMes),
        porOperacion: OPERACIONES.map((operacion) => ({ operacion, ...sumar(delMes.filter((c) => c.operacion === operacion)) })),
      } satisfies RespuestaConsumo);
    },
  };
}
