import { fechaLarga, hora, tituloTipo } from '@/features/agenda/esquemas';
import type { Conversacion, ConversacionResumen, Mensaje, RespuestaIa } from '@/features/asistente/contrato';
import type { CasoRef, DocumentoResumen } from '@/features/documentos/contrato';
import { quitarAcentos } from '@/utils/texto';

import { exigirPermiso, negado } from './mock-administracion';
import { datosDe, nuevoId, type ConversacionGuardada } from './mock-datos';
import type { HerramientasTrabajo } from './mock-trabajo';

// Asistente jurídico en la API simulada (docs/api/docs-agenda-asistente-borrador-frontend.md).
// No hay modelo de IA: responde con reglas simples, pero con los datos reales
// de la empresa (agenda, documentos y el caso), para ver las pantallas como
// serán. Cada persona ve solo sus conversaciones.

type Cuerpo = Record<string, unknown>;
type Persona = { id: string; nombre: string; nombreVisible: string | null };

const DIA = 24 * 60 * 60 * 1000;
const TODAS: RespuestaIa['acciones'] = ['crear_actividad', 'ver_riesgos', 'redactar_notificacion', 'comparar'];

/** Lo que responde "la IA" según la pregunta y el contexto (caso y documento). */
function responderIa(texto: string, empresaId: string, c: ConversacionGuardada): RespuestaIa {
  const d = datosDe(empresaId);
  const q = quitarAcentos(texto).toLowerCase();
  const caso = d.casos.find((k) => k.id === c.casoId);
  const doc = d.documentos.find((x) => x.id === c.documentoId);
  const citasDoc = doc ? (doc.id === 'doc-7' ? ['Cláusula 4 · pág. 3', 'Cláusula 9 · pág. 7'] : [`${doc.nombre} · pág. 1`]) : [];
  const vacia = { titulo: null, datos: [], citas: [], acciones: [] };

  if (/riesgo/.test(q)) {
    return {
      titulo: 'Riesgos a revisar',
      texto: doc
        ? `En "${doc.nombre}" hay dos puntos que conviene revisar antes de actuar.`
        : 'Para revisar riesgos con precisión, adjunta el documento. Por ahora, estos son los puntos típicos:',
      datos: [
        { titulo: 'Penalidad', valor: 'Terminación anticipada con multa' },
        { titulo: 'Aviso previo', valor: 'Debe ser por escrito y a tiempo' },
      ],
      citas: citasDoc,
      acciones: ['redactar_notificacion', 'crear_actividad'],
    };
  }
  if (/notificac|redact|borrador|escrito/.test(q)) {
    const destinatario = caso ? (d.clientes.find((k) => k.id === caso.clienteId)?.nombre ?? '[Destinatario]') : '[Destinatario]';
    return {
      ...vacia,
      titulo: 'Borrador',
      texto: `Señor/a ${destinatario}:\n\nPor medio de la presente le notificamos ${caso ? `respecto del caso N.º ${caso.numero} (${caso.titulo.toLowerCase()})` : 'el asunto indicado'}… [completar].\n\nAtentamente,\n[Abogado responsable]`,
      acciones: ['crear_actividad'],
    };
  }
  if (/audiencia|plazo|agenda|semana|vence|pendiente/.test(q)) {
    const ahora = Date.now();
    const proximas = d.actividades
      .filter(
        (a) =>
          !a.completada &&
          Date.parse(a.fecha) >= ahora - DIA &&
          Date.parse(a.fecha) <= ahora + 7 * DIA &&
          (!caso || a.casoId === caso.id),
      )
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
    const cuenta = (tipo: string) => proximas.filter((a) => a.tipo === tipo).length;
    return {
      ...vacia,
      titulo: 'Tus próximos 7 días',
      texto:
        proximas.length === 0
          ? 'No tienes audiencias ni plazos en los próximos 7 días.'
          : `Tienes ${cuenta('audiencia')} audiencia(s), ${cuenta('plazo')} plazo(s) y ${proximas.length - cuenta('audiencia') - cuenta('plazo')} otra(s) actividad(es).`,
      datos: proximas.map((a) => ({
        titulo: `${tituloTipo(a.tipo)} · ${fechaLarga(a.fecha)} ${hora(a.fecha)}`,
        valor: a.titulo,
      })),
      acciones: ['crear_actividad'],
    };
  }
  if (doc && /resum|extrae|fecha|obligacion|clave|que dice/.test(q)) {
    return {
      titulo: 'Resumen generado',
      texto: doc.resumen ?? `"${doc.nombre}" aún no fue analizado. Analízalo en Docs para que pueda resumirlo.`,
      datos: doc.datos.map((x) => ({ titulo: x.titulo, valor: x.valor })),
      citas: citasDoc,
      acciones: TODAS,
    };
  }
  if (/compar/.test(q)) {
    return {
      ...vacia,
      texto:
        'Para comparar, abre otro documento del caso y pregúntame desde ahí: te muestro las diferencias cláusula por cláusula.',
    };
  }
  if (caso) {
    return {
      ...vacia,
      titulo: `Caso N.º ${caso.numero}`,
      texto: `${caso.titulo}. ${caso.descripcion ?? 'Sin descripción todavía.'} ¿Quieres que revise sus plazos, resuma un documento o redacte un escrito?`,
      acciones: ['crear_actividad', 'redactar_notificacion'],
    };
  }
  return {
    ...vacia,
    texto:
      'Puedo resumir documentos, revisar riesgos, decirte tus audiencias y plazos, o redactar un borrador. Pregúntame sobre un caso o adjunta un documento.',
  };
}

export function crearRutasAsistente(h: HerramientasTrabajo) {
  const { responder, fallar } = h;
  const exigir = (persona: Persona, sid: string, nivel: 'ver' | 'editar') =>
    exigirPermiso(h, persona, sid, 'asistente_ia', nivel);

  const casoRef = (empresaId: string, id: string | null): CasoRef | null => {
    const c = datosDe(empresaId).casos.find((k) => k.id === id);
    return c ? { id: c.id, numero: c.numero, titulo: c.titulo } : null;
  };
  const docRef = (empresaId: string, id: string | null): DocumentoResumen | null => {
    const x = datosDe(empresaId).documentos.find((k) => k.id === id);
    if (!x) return null;
    const { resumen: _r, datos: _d, revisadoPor: _p, revisadoEn: _e, casoId, ...resto } = x;
    return { ...resto, caso: casoRef(empresaId, casoId) };
  };
  const resumen = (c: ConversacionGuardada, empresaId: string): ConversacionResumen => ({
    id: c.id,
    titulo: c.titulo,
    ultimo: c.mensajes.at(-1)?.texto.slice(0, 90) ?? '',
    tipo: c.tipo,
    caso: casoRef(empresaId, c.casoId),
    actualizadaEn: c.actualizadaEn,
  });
  const detalle = (c: ConversacionGuardada, empresaId: string): Conversacion => {
    const { ultimo: _u, ...r } = resumen(c, empresaId);
    return { ...r, documento: docRef(empresaId, c.documentoId), mensajes: c.mensajes };
  };
  const propia = (empresaId: string, persona: Persona, id: unknown) =>
    datosDe(empresaId).conversaciones.find((c) => c.id === id && c.usuarioId === persona.id);
  const noExiste = () => fallar(404, 'NO_ENCONTRADO', 'Esa conversación no existe.');

  return {
    'GET /assistant/conversations': (_c: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'ver');
      if (negado(g)) return g;
      const lista = datosDe(g.empresaId)
        .conversaciones.filter((c) => c.usuarioId === persona.id && c.mensajes.length > 0)
        .sort((a, b) => b.actualizadaEn.localeCompare(a.actualizadaEn));
      return responder(200, { conversaciones: lista.map((c) => resumen(c, g.empresaId)) });
    },
    'POST /assistant/conversations': ({ casoId, documentoId }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'editar');
      if (negado(g)) return g;
      const doc = typeof documentoId === 'string' ? datosDe(g.empresaId).documentos.find((x) => x.id === documentoId) : undefined;
      if (documentoId && !doc) return fallar(400, 'VALIDACION', 'Revisa los datos.', { documentoId: 'Ese documento no existe' });
      const caso = typeof casoId === 'string' ? casoRef(g.empresaId, casoId) : null;
      if (casoId && !caso) return fallar(400, 'VALIDACION', 'Revisa los datos.', { casoId: 'Ese caso no existe' });
      const nueva: ConversacionGuardada = {
        id: nuevoId('con'),
        usuarioId: persona.id,
        titulo: 'Nueva conversación',
        tipo: doc ? 'documento' : 'texto',
        casoId: caso?.id ?? doc?.casoId ?? null,
        documentoId: doc?.id ?? null,
        actualizadaEn: new Date().toISOString(),
        mensajes: [],
      };
      datosDe(g.empresaId).conversaciones.push(nueva);
      return responder(201, detalle(nueva, g.empresaId));
    },
    'GET /assistant/conversations/:id': ({ id }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'ver');
      if (negado(g)) return g;
      const c = propia(g.empresaId, persona, id);
      return c ? responder(200, detalle(c, g.empresaId)) : noExiste();
    },
    'POST /assistant/conversations/:id/messages': ({ id, texto }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'editar');
      if (negado(g)) return g;
      const c = propia(g.empresaId, persona, id);
      if (!c) return noExiste();
      const pregunta = typeof texto === 'string' ? texto.trim() : '';
      if (!pregunta || pregunta.length > 2000)
        return fallar(400, 'VALIDACION', 'Escribe tu pregunta.', { texto: 'Escribe tu pregunta (hasta 2000 caracteres)' });
      const ahora = new Date().toISOString();
      const respuesta = responderIa(pregunta, g.empresaId, c);
      const mensajes: [Mensaje, Mensaje] = [
        { id: nuevoId('msg'), rol: 'persona', texto: pregunta, creadoEn: ahora, respuesta: null },
        { id: nuevoId('msg'), rol: 'asistente', texto: respuesta.texto, creadoEn: ahora, respuesta },
      ];
      if (c.mensajes.length === 0) c.titulo = pregunta.length > 60 ? `${pregunta.slice(0, 57)}…` : pregunta;
      if (respuesta.titulo === 'Borrador') c.tipo = 'redaccion';
      c.mensajes.push(...mensajes);
      c.actualizadaEn = ahora;
      return responder(200, { mensajes, conversacion: resumen(c, g.empresaId) });
    },
  };
}
