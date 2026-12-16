import type { CasoRef } from '@/features/documentos/contrato';
import {
  MAXIMOS_REVISION,
  type EstadoRevision,
  type RevisionIa,
  type VistaRevision,
} from '@/features/revision/contrato';

import { exigirPermiso, negado } from './mock-administracion';
import { datosDe, nuevoId, type DocumentoGuardado, type EscritoEnRevision } from './mock-datos';
import type { HerramientasTrabajo } from './mock-trabajo';

// Bandeja de revisión de la IA en la API simulada, según
// docs/api/revision-ia-borrador-frontend.md. Junta dos fuentes: los escritos
// que alguien envió desde "Redactar" y los documentos que la IA ya analizó.
// Los documentos se deciden en su pantalla (PATCH /documents/:id/review).

type Cuerpo = Record<string, unknown>;
type Persona = { id: string; nombre: string; nombreVisible: string | null };

const nombreDe = (p: Persona) => p.nombreVisible ?? p.nombre;

const ESTADOS_DE: Record<VistaRevision, EstadoRevision[]> = {
  pendientes: ['pendiente'],
  aprobadas: ['aprobada'],
  corregidas: ['corregida', 'rechazada'],
};

export function crearRutasRevision(h: HerramientasTrabajo) {
  const { responder, fallar } = h;
  const exigir = (persona: Persona, sid: string, modulo: 'aprobar_ia' | 'asistente_ia', nivel: 'ver' | 'editar') =>
    exigirPermiso(h, persona, sid, modulo, nivel);
  const invalido = (campos: Record<string, string>) => fallar(400, 'VALIDACION', 'Revisa los datos enviados.', campos);

  const casoRef = (empresaId: string, casoId: string | null): CasoRef | null => {
    const c = datosDe(empresaId).casos.find((k) => k.id === casoId);
    return c ? { id: c.id, numero: c.numero, titulo: c.titulo } : null;
  };
  const deEscrito = (e: EscritoEnRevision, empresaId: string): RevisionIa => {
    const { casoId, ...resto } = e;
    return { ...resto, tipo: 'escrito', documentoId: null, caso: casoRef(empresaId, casoId) };
  };
  // Un documento entra a la bandeja cuando la IA lo analizó (pendiente) y
  // sale de pendientes cuando un abogado aprueba sus datos.
  const deDocumento = (d: DocumentoGuardado, empresaId: string): RevisionIa | null => {
    if (d.estado === 'sin_analizar') return null;
    return {
      id: `doc:${d.id}`,
      tipo: 'documento',
      titulo: d.nombre,
      texto: d.resumen ?? '',
      notas: [],
      caso: casoRef(empresaId, d.casoId),
      documentoId: d.id,
      estado: d.estado === 'pendiente' ? 'pendiente' : d.corregido ? 'corregida' : 'aprobada',
      enviadoPor: d.subidoPor,
      enviadoEn: d.subidoEn,
      revisadoPor: d.revisadoPor,
      revisadoEn: d.revisadoEn,
      motivo: null,
    };
  };
  const todas = (empresaId: string) => {
    const datos = datosDe(empresaId);
    return [
      ...datos.escritos.map((e) => deEscrito(e, empresaId)),
      ...datos.documentos.flatMap((d) => deDocumento(d, empresaId) ?? []),
    ];
  };

  return {
    'GET /ai-reviews': ({ vista }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'aprobar_ia', 'ver');
      if (negado(g)) return g;
      if (typeof vista !== 'string' || !(vista in ESTADOS_DE))
        return invalido({ vista: 'Usa pendientes, aprobadas o corregidas' });
      const lista = todas(g.empresaId);
      const estados = ESTADOS_DE[vista as VistaRevision];
      // Pendientes: lo más viejo primero (lo que más espera). Las demás: lo último decidido primero.
      const fecha = (r: RevisionIa) => (vista === 'pendientes' ? r.enviadoEn : (r.revisadoEn ?? r.enviadoEn));
      const revisiones = lista
        .filter((r) => estados.includes(r.estado))
        .sort((a, b) => (vista === 'pendientes' ? fecha(a).localeCompare(fecha(b)) : fecha(b).localeCompare(fecha(a))));
      return responder(200, { revisiones, pendientes: lista.filter((r) => r.estado === 'pendiente').length });
    },
    // Enviar un borrador de "Redactar escrito": lo puede hacer quien redacta.
    'POST /ai-reviews': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'asistente_ia', 'editar');
      if (negado(g)) return g;
      const errores: Record<string, string> = {};
      for (const clave of Object.keys(cuerpo))
        if (!['tipoEscrito', 'texto', 'notasRevision', 'casoId'].includes(clave)) errores[clave] = 'Campo no permitido';
      const { tipoEscrito, texto, notasRevision, casoId } = cuerpo;
      if (typeof tipoEscrito !== 'string' || !tipoEscrito.trim()) errores.tipoEscrito = 'Es obligatorio';
      if (typeof texto !== 'string' || !texto.trim()) errores.texto = 'Es obligatorio';
      else if (texto.length > MAXIMOS_REVISION.texto) errores.texto = `Hasta ${MAXIMOS_REVISION.texto} caracteres`;
      const notas = notasRevision ?? [];
      if (!Array.isArray(notas) || notas.length > MAXIMOS_REVISION.notas || notas.some((n) => typeof n !== 'string'))
        errores.notasRevision = `Hasta ${MAXIMOS_REVISION.notas} notas`;
      const caso = typeof casoId === 'string' ? casoRef(g.empresaId, casoId) : null;
      if (casoId !== undefined && !caso) errores.casoId = 'Ese caso no existe';
      if (Object.keys(errores).length) return invalido(errores);
      const escrito: EscritoEnRevision = {
        id: nuevoId('rev'),
        titulo: (tipoEscrito as string).trim(),
        texto: texto as string,
        notas: notas as string[],
        casoId: caso?.id ?? null,
        estado: 'pendiente',
        enviadoPor: { id: persona.id, nombre: nombreDe(persona) },
        enviadoEn: new Date().toISOString(),
        revisadoPor: null,
        revisadoEn: null,
        motivo: null,
      };
      datosDe(g.empresaId).escritos.push(escrito);
      return responder(201, deEscrito(escrito, g.empresaId));
    },
    'PATCH /ai-reviews/:id': ({ id, ...cuerpo }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'aprobar_ia', 'editar');
      if (negado(g)) return g;
      if (typeof id === 'string' && id.startsWith('doc:'))
        return fallar(409, 'REVISAR_EN_DOCUMENTO', 'Los datos de un documento se aprueban desde el documento.');
      const escrito = datosDe(g.empresaId).escritos.find((e) => e.id === id);
      if (!escrito) return fallar(404, 'NO_ENCONTRADO', 'No encontramos esa revisión.');
      if (escrito.estado !== 'pendiente') return fallar(409, 'YA_REVISADA', 'Alguien ya revisó este escrito.');
      const { decision, texto, motivo } = cuerpo;
      let cambio: Partial<EscritoEnRevision>;
      if (decision === 'aprobar') cambio = { estado: 'aprobada' };
      else if (decision === 'corregir') {
        if (typeof texto !== 'string' || !texto.trim()) return invalido({ texto: 'Escribe el texto corregido' });
        if (texto.length > MAXIMOS_REVISION.texto) return invalido({ texto: `Hasta ${MAXIMOS_REVISION.texto} caracteres` });
        cambio = { estado: 'corregida', texto };
      } else if (decision === 'rechazar') {
        if (typeof motivo !== 'string' || !motivo.trim()) return invalido({ motivo: 'Cuenta por qué lo rechazas' });
        if (motivo.length > MAXIMOS_REVISION.motivo) return invalido({ motivo: `Hasta ${MAXIMOS_REVISION.motivo} caracteres` });
        cambio = { estado: 'rechazada', motivo: motivo.trim() };
      } else return invalido({ decision: 'Usa aprobar, corregir o rechazar' });
      Object.assign(escrito, cambio, {
        revisadoPor: { id: persona.id, nombre: nombreDe(persona) },
        revisadoEn: new Date().toISOString(),
      });
      return responder(200, deEscrito(escrito, g.empresaId));
    },
  };
}
