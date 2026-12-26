import type { Actividad, ActividadResumen, CambioActividad } from '@/features/agenda/contrato';
import { esquemaActividad, fechaLarga, tituloTipo } from '@/features/agenda/esquemas';
import { tituloEstado } from '@/features/casos/esquemas';
import type { CasoRef, DatoExtraido, Documento, DocumentoResumen, TipoArchivo } from '@/features/documentos/contrato';

import { ESTADOS_DOCUMENTO, problemaArchivo, tipoDeArchivo } from '@/features/documentos/esquemas';
import type { ClaveModulo } from '@/features/administracion/catalogo';
import { quitarAcentos } from '@/utils/texto';

import type { RespuestaTransporte } from './cliente';
import { consentimientosDe } from './mock-cuenta';
import { equipoActivo, exigirPermiso, negado } from './mock-administracion';
import { datosDe, nuevoId, type ActividadGuardada, type DocumentoGuardado } from './mock-datos';
import type { HerramientasTrabajo } from './mock-trabajo';
import { registrarEstado } from './mock-guardado';

// Documentos, Agenda y Búsqueda en la API simulada, según
// docs/api/docs-agenda-asistente-borrador-frontend.md. Los datos viven en
// mock-datos.ts. Cada ruta revisa el permiso del rol como el guard del backend.

type Cuerpo = Record<string, unknown>;
type Persona = { id: string; nombre: string; nombreVisible: string | null };

const nombreDe = (p: Persona) => p.nombreVisible ?? p.nombre;
const normalizar = (t: string) => quitarAcentos(t).toLowerCase();

/** Archivos que la app pidió subir (clave → datos), para no registrar uno que no existe. */
let subidas = new Map<string, { nombre: string; tipo: TipoArchivo; tamano: number }>();
export function reiniciarSubidas() {
  subidas = new Map();
}
registrarEstado('subidas', () => subidas, (e) => {
  subidas = e;
});

/** Lo que "la IA" saca de un documento recién analizado (en el backend real lo hace el modelo). */
function extraer(doc: DocumentoGuardado, empresaId: string): { resumen: string; datos: DatoExtraido[] } {
  const caso = datosDe(empresaId).casos.find((c) => c.id === doc.casoId);
  const cliente = caso && datosDe(empresaId).clientes.find((c) => c.id === caso.clienteId);
  return {
    resumen: `Documento "${doc.nombre}"${caso ? ` del caso ${caso.numero} (${caso.titulo.toLowerCase()})` : ''}. Revisa los datos extraídos antes de usarlos.`,
    datos: [
      { clave: 'partes', titulo: 'Partes', valor: cliente ? `${cliente.nombre} vs. [Contraparte]` : '[Partes]' },
      { clave: 'objeto', titulo: 'Objeto', valor: caso?.titulo ?? '[Objeto]' },
      { clave: 'fecha', titulo: 'Fecha', valor: new Date().toLocaleDateString('es-EC') },
      { clave: 'cuantia', titulo: 'Cuantía', valor: '[No indicada]' },
    ],
  };
}

export function crearRutasDocumentosAgenda(h: HerramientasTrabajo) {
  const { responder, fallar } = h;
  const exigir = (persona: Persona, sid: string, modulo: ClaveModulo, nivel: 'ver' | 'editar') =>
    exigirPermiso(h, persona, sid, modulo, nivel);

  const casoRef = (empresaId: string, casoId: string | null): CasoRef | null => {
    const c = datosDe(empresaId).casos.find((k) => k.id === casoId);
    return c ? { id: c.id, numero: c.numero, titulo: c.titulo } : null;
  };
  const resumenDoc = (d: DocumentoGuardado, empresaId: string): DocumentoResumen => ({
    id: d.id,
    nombre: d.nombre,
    tipo: d.tipo,
    tamano: d.tamano,
    paginas: d.paginas,
    caso: casoRef(empresaId, d.casoId),
    estado: d.estado,
    subidoPor: d.subidoPor,
    subidoEn: d.subidoEn,
  });
  const detalleDoc = (d: DocumentoGuardado, empresaId: string): Documento => {
    const { casoId: _c, ...resto } = d;
    return { ...resto, caso: casoRef(empresaId, d.casoId) };
  };
  const resumenAct = (a: ActividadGuardada, empresaId: string): ActividadResumen => ({
    id: a.id,
    tipo: a.tipo,
    titulo: a.titulo,
    fecha: a.fecha,
    lugar: a.lugar,
    caso: casoRef(empresaId, a.casoId),
    responsable: a.responsable,
    completada: a.completada,
  });
  const detalleAct = (a: ActividadGuardada, empresaId: string): Actividad => ({
    ...resumenAct(a, empresaId),
    notas: a.notas,
    recordatorios: a.recordatorios,
    preparacion: a.preparacion,
    documentos: datosDe(empresaId)
      .documentos.filter((d) => a.documentoIds.includes(d.id))
      .map((d) => resumenDoc(d, empresaId)),
    creadoEn: a.creadoEn,
  });
  const noExiste = (que: string) => fallar(404, 'NO_ENCONTRADO', `Ese ${que} no existe o ya no tienes acceso.`);

  /** Agrega un paso a la trazabilidad del caso. */
  function anotarEnCaso(
    empresaId: string,
    casoId: string | null,
    tipo: 'documento' | 'plazo' | 'audiencia' | 'nota',
    titulo: string,
    autor: string,
  ) {
    const caso = datosDe(empresaId).casos.find((c) => c.id === casoId);
    if (!caso) return;
    const ahora = new Date().toISOString();
    caso.eventos.unshift({ id: nuevoId('ev'), tipo, titulo, detalle: null, fecha: ahora, autor });
    caso.actualizadoEn = ahora;
  }

  function leerActividad(
    cuerpo: Cuerpo,
    empresaId: string,
    persona: Persona,
  ): { cambio: CambioActividad } | { error: RespuestaTransporte } {
    const texto = (v: unknown) => (typeof v === 'string' ? v : '');
    const r = esquemaActividad.safeParse({
      tipo: cuerpo.tipo,
      titulo: texto(cuerpo.titulo),
      fecha: typeof cuerpo.fecha === 'string' ? new Date(cuerpo.fecha) : undefined,
      lugar: texto(cuerpo.lugar),
      casoId: typeof cuerpo.casoId === 'string' ? cuerpo.casoId : null,
      responsableId: texto(cuerpo.responsableId),
      recordatorios: Array.isArray(cuerpo.recordatorios) ? cuerpo.recordatorios : [],
      notas: texto(cuerpo.notas),
    });
    const campos: Record<string, string> = {};
    if (!r.success) for (const i of r.error.issues) campos[String(i.path[0])] ??= i.message;
    if (r.success && r.data.casoId && !casoRef(empresaId, r.data.casoId)) campos.casoId = 'Ese caso no existe';
    if (r.success && !equipoActivo(empresaId, persona).some((m) => m.id === r.data.responsableId))
      campos.responsableId = 'Elige a alguien del equipo';
    if (!r.success || Object.keys(campos).length > 0)
      return { error: fallar(400, 'VALIDACION', 'Revisa los datos marcados.', campos) };
    return { cambio: r.data };
  }

  return {
    // --- Documentos ---
    'GET /documents': ({ casoId }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'documentos', 'ver');
      if (negado(g)) return g;
      const lista = datosDe(g.empresaId).documentos.filter((d) => !casoId || d.casoId === casoId);
      return responder(200, { documentos: lista.map((d) => resumenDoc(d, g.empresaId)) });
    },
    'GET /documents/:id': ({ id }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'documentos', 'ver');
      if (negado(g)) return g;
      const doc = datosDe(g.empresaId).documentos.find((d) => d.id === id);
      return doc ? responder(200, detalleDoc(doc, g.empresaId)) : noExiste('documento');
    },
    // Paso 1 de subir: el backend real da una URL firmada (R2) para un PUT directo.
    'POST /documents/upload-url': ({ nombre, tamano }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'documentos', 'editar');
      if (negado(g)) return g;
      const n = typeof nombre === 'string' ? nombre.trim() : '';
      const t = typeof tamano === 'number' ? tamano : -1;
      const problema = !n ? 'Falta el nombre' : t < 0 ? 'Falta el tamaño' : problemaArchivo(n, t);
      if (problema) return fallar(400, 'VALIDACION', problema, { archivo: problema });
      const clave = nuevoId('arch');
      subidas.set(clave, { nombre: n, tipo: tipoDeArchivo(n)!, tamano: t });
      return responder(200, { clave, url: `mock://subidas/${clave}`, cabeceras: {} });
    },
    // Paso 2: registra el archivo ya subido.
    'POST /documents': ({ clave, casoId }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'documentos', 'editar');
      if (negado(g)) return g;
      const subida = typeof clave === 'string' ? subidas.get(clave) : undefined;
      if (!subida) return fallar(400, 'VALIDACION', 'El archivo no se subió.', { archivo: 'Vuelve a elegir el archivo' });
      const caso = typeof casoId === 'string' ? casoRef(g.empresaId, casoId) : null;
      if (casoId && !caso) return fallar(400, 'VALIDACION', 'Revisa los datos marcados.', { casoId: 'Ese caso no existe' });
      subidas.delete(clave as string);
      const doc: DocumentoGuardado = {
        id: nuevoId('doc'),
        ...subida,
        paginas: null,
        casoId: caso?.id ?? null,
        estado: 'sin_analizar',
        subidoPor: { id: persona.id, nombre: nombreDe(persona) },
        subidoEn: new Date().toISOString(),
        resumen: null,
        datos: [],
        revisadoPor: null,
        revisadoEn: null,
      };
      datosDe(g.empresaId).documentos.unshift(doc);
      anotarEnCaso(g.empresaId, doc.casoId, 'documento', `Se agregó "${doc.nombre}"`, nombreDe(persona));
      return responder(201, detalleDoc(doc, g.empresaId));
    },
    'POST /documents/:id/analyze': ({ id }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'documentos', 'editar');
      if (negado(g)) return g;
      const doc = datosDe(g.empresaId).documentos.find((d) => d.id === id);
      if (!doc) return noExiste('documento');
      if (!consentimientosDe(persona.id).iaConDocumentos)
        return fallar(403, 'SIN_CONSENTIMIENTO_IA', 'La persona no autorizó usar la IA con sus documentos.');
      if (doc.estado !== 'sin_analizar') return fallar(409, 'YA_ANALIZADO', 'Este documento ya fue analizado.');
      Object.assign(doc, extraer(doc, g.empresaId), {
        estado: 'pendiente',
        paginas: doc.paginas ?? (doc.tipo === 'imagen' ? 1 : 4),
      });
      return responder(200, detalleDoc(doc, g.empresaId));
    },
    // Aprobar lo extraído (con correcciones) pide además "aprobar_ia" (regla 1 de permisos).
    'PATCH /documents/:id/review': ({ id, datos, casoId }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'documentos', 'editar');
      if (negado(g)) return g;
      const aprobar = exigir(persona, sid, 'aprobar_ia', 'editar');
      if (negado(aprobar)) return aprobar;
      const doc = datosDe(g.empresaId).documentos.find((d) => d.id === id);
      if (!doc) return noExiste('documento');
      if (doc.estado === 'sin_analizar') return fallar(409, 'SIN_ANALIZAR', 'Primero analiza el documento.');
      const cambios = Array.isArray(datos) ? (datos as { clave?: unknown; valor?: unknown }[]) : [];
      const vacio = cambios.find((c) => typeof c.valor !== 'string' || !c.valor.trim());
      if (vacio)
        return fallar(400, 'VALIDACION', 'Revisa los datos marcados.', { [String(vacio.clave)]: 'No puede quedar vacío' });
      const caso = typeof casoId === 'string' ? casoRef(g.empresaId, casoId) : null;
      if (casoId && !caso) return fallar(400, 'VALIDACION', 'Revisa los datos marcados.', { casoId: 'Ese caso no existe' });
      let corregido = false;
      for (const c of cambios) {
        const dato = doc.datos.find((d) => d.clave === c.clave);
        const valor = (c.valor as string).trim();
        if (dato && dato.valor !== valor) {
          dato.valor = valor;
          corregido = true;
        }
      }
      const autor = { id: persona.id, nombre: nombreDe(persona) };
      Object.assign(doc, {
        estado: 'analizado',
        casoId: caso?.id ?? null,
        corregido,
        revisadoPor: autor,
        revisadoEn: new Date().toISOString(),
      });
      anotarEnCaso(g.empresaId, doc.casoId, 'documento', `Datos de "${doc.nombre}" aprobados`, autor.nombre);
      return responder(200, detalleDoc(doc, g.empresaId));
    },

    // --- Agenda ---
    'GET /activities': (_c: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'actividades', 'ver');
      if (negado(g)) return g;
      const lista = [...datosDe(g.empresaId).actividades].sort((a, b) => a.fecha.localeCompare(b.fecha));
      return responder(200, { actividades: lista.map((a) => resumenAct(a, g.empresaId)) });
    },
    'GET /activities/:id': ({ id }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'actividades', 'ver');
      if (negado(g)) return g;
      const act = datosDe(g.empresaId).actividades.find((a) => a.id === id);
      return act ? responder(200, detalleAct(act, g.empresaId)) : noExiste('actividad');
    },
    'POST /activities': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'actividades', 'editar');
      if (negado(g)) return g;
      const leido = leerActividad(cuerpo, g.empresaId, persona);
      if ('error' in leido) return leido.error;
      const { casoId, responsableId, ...resto } = leido.cambio;
      const act: ActividadGuardada = {
        ...resto,
        id: nuevoId('act'),
        casoId,
        responsable: equipoActivo(g.empresaId, persona).find((m) => m.id === responsableId)!,
        completada: false,
        preparacion: [],
        documentoIds: [],
        creadoEn: new Date().toISOString(),
      };
      datosDe(g.empresaId).actividades.push(act);
      if (act.tipo === 'plazo' || act.tipo === 'audiencia') {
        anotarEnCaso(g.empresaId, casoId, act.tipo, `${tituloTipo(act.tipo)}: ${act.titulo}`, nombreDe(persona));
      }
      return responder(201, detalleAct(act, g.empresaId));
    },
    // Con "titulo" es el formulario completo; si no, solo marca completada o pasos de preparación.
    'PATCH /activities/:id': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'actividades', 'editar');
      if (negado(g)) return g;
      const act = datosDe(g.empresaId).actividades.find((a) => a.id === cuerpo.id);
      if (!act) return noExiste('actividad');
      if ('titulo' in cuerpo) {
        const leido = leerActividad(cuerpo, g.empresaId, persona);
        if ('error' in leido) return leido.error;
        const { casoId, responsableId, ...resto } = leido.cambio;
        Object.assign(act, resto, {
          casoId,
          responsable: equipoActivo(g.empresaId, persona).find((m) => m.id === responsableId)!,
        });
      }
      if (Array.isArray(cuerpo.preparacion)) {
        for (const paso of cuerpo.preparacion as { id?: unknown; hecho?: unknown }[]) {
          const propio = act.preparacion.find((p) => p.id === paso.id);
          if (propio && typeof paso.hecho === 'boolean') propio.hecho = paso.hecho;
        }
      }
      if (typeof cuerpo.completada === 'boolean' && cuerpo.completada !== act.completada) {
        act.completada = cuerpo.completada;
        if (act.completada)
          anotarEnCaso(
            g.empresaId,
            act.casoId,
            act.tipo === 'reunion' || act.tipo === 'tarea' ? 'nota' : act.tipo,
            `Completada: ${act.titulo}`,
            nombreDe(persona),
          );
      }
      return responder(200, detalleAct(act, g.empresaId));
    },

    // --- Búsqueda: solo en lo que su rol puede ver ---
    'GET /search': ({ q }: Cuerpo, persona: Persona, sid: string) => {
      const buscado = normalizar(typeof q === 'string' ? q.trim() : '');
      if (buscado.length < 2) return fallar(400, 'VALIDACION', 'Escribe al menos 2 letras.', { q: 'Escribe al menos 2 letras' });
      const ver = (modulo: ClaveModulo) => {
        const r = exigir(persona, sid, modulo, 'ver');
        return negado(r) ? null : r.empresaId;
      };
      const empresaId = ver('casos') ?? ver('clientes') ?? ver('documentos') ?? ver('actividades');
      if (!empresaId) {
        const r = exigir(persona, sid, 'casos', 'ver');
        return negado(r) ? r : fallar(403, 'SIN_PERMISO', 'No tienes permiso para hacer esto.');
      }
      const d = datosDe(empresaId);
      const coincide = (...textos: (string | null | undefined)[]) =>
        normalizar(textos.filter(Boolean).join(' ')).includes(buscado);
      const primeros = <T>(lista: T[]) => lista.slice(0, 10);
      return responder(200, {
        casos: ver('casos')
          ? primeros(
              d.casos
                .filter((c) => coincide(c.numero, c.titulo, c.descripcion, d.clientes.find((k) => k.id === c.clienteId)?.nombre))
                .map((c) => ({ id: c.id, titulo: c.titulo, detalle: `N.º ${c.numero} · ${tituloEstado(c.estado)}` })),
            )
          : [],
        clientes: ver('clientes')
          ? primeros(
              d.clientes
                .filter((c) => coincide(c.nombre, c.identificacion))
                .map((c) => {
                  const n = d.casos.filter((k) => k.clienteId === c.id).length;
                  return {
                    id: c.id,
                    titulo: c.nombre,
                    detalle: `${c.tipo === 'empresa' ? 'Empresa' : 'Persona'} · ${n === 1 ? '1 caso' : `${n} casos`}`,
                  };
                }),
            )
          : [],
        documentos: ver('documentos')
          ? primeros(
              d.documentos
                .filter((x) => coincide(x.nombre, x.resumen, ...x.datos.map((y) => y.valor)))
                .map((x) => {
                  const caso = d.casos.find((c) => c.id === x.casoId);
                  return {
                    id: x.id,
                    titulo: x.nombre,
                    detalle: [ESTADOS_DOCUMENTO[x.estado].titulo, caso && `N.º ${caso.numero}`].filter(Boolean).join(' · '),
                  };
                }),
            )
          : [],
        actividades: ver('actividades')
          ? primeros(
              d.actividades
                .filter((a) => coincide(a.titulo, a.notas, a.lugar))
                .map((a) => ({
                  id: a.id,
                  titulo: a.titulo,
                  detalle: `${tituloTipo(a.tipo)} · ${fechaLarga(a.fecha)}${a.completada ? ' · completada' : ''}`,
                })),
            )
          : [],
      });
    },
  };
}
