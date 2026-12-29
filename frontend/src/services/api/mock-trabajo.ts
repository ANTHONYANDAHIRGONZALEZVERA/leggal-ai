import type { CambioCaso, Caso, CasoResumen } from '@/features/casos/contrato';
import { esquemaCaso } from '@/features/casos/esquemas';
import type { CambioCliente, Cliente, ClienteResumen } from '@/features/clientes/contrato';
import { esquemaCliente } from '@/features/clientes/esquemas';

import type { RespuestaTransporte } from './cliente';
import type { EmpresaApi } from './contrato';
import { equipoActivo, exigirPermiso, negado } from './mock-administracion';
import { datosDe, nuevoId, reiniciarDatos, type CasoGuardado, type ClienteGuardado } from './mock-datos';

// Casos y Clientes en la API simulada, según
// docs/api/casos-clientes-borrador-frontend.md. Los datos viven en
// mock-datos.ts. Cada ruta revisa el permiso del rol en "casos" o "clientes"
// (ver para leer, editar para cambiar).

type Cuerpo = Record<string, unknown>;
type Persona = { id: string; nombre: string; nombreVisible: string | null };

export type HerramientasTrabajo = {
  responder: (estado: number, cuerpo?: unknown) => RespuestaTransporte;
  fallar: (estado: number, codigo: string, mensaje: string, campos?: Record<string, string> | null) => RespuestaTransporte;
  empresaDeSesion: (sid: string) => string | undefined;
  empresasDe: (usuarioId: string) => EmpresaApi[];
};

/** Lo usan las pruebas y mock.ts: vuelve a los datos del diseño. */
export const reiniciarTrabajo = reiniciarDatos;

const casosDe = (empresaId: string) => datosDe(empresaId).casos;
const clientesDe = (empresaId: string) => datosDe(empresaId).clientes;

/** El próximo plazo o audiencia sin cumplir del caso (también si ya venció): sale de su agenda. */
export function proximoPlazo(empresaId: string, casoId: string): CasoResumen['proximoPlazo'] {
  const pendientes = datosDe(empresaId)
    .actividades.filter((a) => a.casoId === casoId && !a.completada && (a.tipo === 'plazo' || a.tipo === 'audiencia'))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  return pendientes[0] ? { titulo: pendientes[0].titulo, fecha: pendientes[0].fecha } : null;
}

export function crearRutasTrabajo(h: HerramientasTrabajo) {
  const { responder, fallar } = h;
  const exigir = (persona: Persona, sid: string, modulo: 'casos' | 'clientes', nivel: 'ver' | 'editar') =>
    exigirPermiso(h, persona, sid, modulo, nivel);

  function resumenCaso(c: CasoGuardado, empresaId: string): CasoResumen {
    const cliente = clientesDe(empresaId).find((cl) => cl.id === c.clienteId);
    return {
      id: c.id,
      numero: c.numero,
      titulo: c.titulo,
      materia: c.materia,
      estado: c.estado,
      cliente: cliente ? { id: cliente.id, nombre: cliente.nombre } : null,
      responsable: c.responsable,
      proximoPlazo: proximoPlazo(empresaId, c.id),
      actualizadoEn: c.actualizadoEn,
    };
  }
  const detalleCaso = (c: CasoGuardado, empresaId: string): Caso => ({
    ...resumenCaso(c, empresaId),
    numeroJudicial: c.numeroJudicial,
    descripcion: c.descripcion,
    creadoEn: c.creadoEn,
    eventos: c.eventos,
  });
  const resumenCliente = (c: ClienteGuardado, empresaId: string): ClienteResumen => ({
    id: c.id,
    tipo: c.tipo,
    nombre: c.nombre,
    identificacion: c.identificacion,
    totalCasos: casosDe(empresaId).filter((k) => k.clienteId === c.id).length,
  });
  const detalleCliente = (c: ClienteGuardado, empresaId: string): Cliente => ({
    ...c,
    ...resumenCliente(c, empresaId),
    casos: casosDe(empresaId)
      .filter((k) => k.clienteId === c.id)
      .map((k) => resumenCaso(k, empresaId)),
  });

  /** Valida el cuerpo de un caso con las mismas reglas que la app, más que el cliente y el responsable existan. */
  function leerCaso(
    cuerpo: Cuerpo,
    empresaId: string,
    persona: Persona,
  ): { cambio: CambioCaso } | { error: RespuestaTransporte } {
    const { id: _id, ...datos } = cuerpo;
    const r = esquemaCaso.safeParse({
      ...datos,
      numeroJudicial: datos.numeroJudicial ?? '',
      descripcion: datos.descripcion ?? '',
    });
    const campos: Record<string, string> = {};
    if (!r.success) for (const i of r.error.issues) campos[String(i.path[0])] ??= i.message;
    if (r.success && r.data.clienteId && !clientesDe(empresaId).some((c) => c.id === r.data.clienteId))
      campos.clienteId = 'Ese cliente no existe';
    if (r.success && !equipoActivo(empresaId, persona).some((m) => m.id === r.data.responsableId))
      campos.responsableId = 'Elige a alguien del equipo';
    if (!r.success || Object.keys(campos).length > 0)
      return { error: fallar(400, 'VALIDACION', 'Revisa los datos marcados.', campos) };
    return { cambio: r.data };
  }

  function leerCliente(
    cuerpo: Cuerpo,
    empresaId: string,
    propioId?: string,
  ): { cambio: CambioCliente } | { error: RespuestaTransporte } {
    const { id: _id, ...datos } = cuerpo;
    const texto = (v: unknown) => (typeof v === 'string' ? v : '');
    const r = esquemaCliente.safeParse({
      tipo: datos.tipo,
      nombre: texto(datos.nombre),
      identificacion: texto(datos.identificacion),
      contactoPrincipal: texto(datos.contactoPrincipal),
      correo: texto(datos.correo),
      telefono: texto(datos.telefono),
      direccion: texto(datos.direccion),
      notas: texto(datos.notas),
    });
    if (!r.success) {
      const campos: Record<string, string> = {};
      for (const i of r.error.issues) campos[String(i.path[0])] ??= i.message;
      return { error: fallar(400, 'VALIDACION', 'Revisa los datos marcados.', campos) };
    }
    const repetido = clientesDe(empresaId).find((c) => c.identificacion === r.data.identificacion && c.id !== propioId);
    if (repetido) {
      return {
        error: fallar(409, 'CLIENTE_EXISTENTE', `Ya tienes a ${repetido.nombre} con esa identificación.`, {
          identificacion: `Ya existe: ${repetido.nombre}`,
        }),
      };
    }
    return { cambio: r.data };
  }

  return {
    // --- Casos ---
    'GET /cases': (_c: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'casos', 'ver');
      if (negado(g)) return g;
      return responder(200, { casos: casosDe(g.empresaId).map((c) => resumenCaso(c, g.empresaId)) });
    },
    'GET /cases/responsables': (_c: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'casos', 'ver');
      if (negado(g)) return g;
      return responder(200, { responsables: equipoActivo(g.empresaId, persona) });
    },
    'GET /cases/:id': ({ id }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'casos', 'ver');
      if (negado(g)) return g;
      const caso = casosDe(g.empresaId).find((c) => c.id === id);
      return caso
        ? responder(200, detalleCaso(caso, g.empresaId))
        : fallar(404, 'NO_ENCONTRADO', 'Ese caso no existe o ya no tienes acceso.');
    },
    'POST /cases': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'casos', 'editar');
      if (negado(g)) return g;
      const leido = leerCaso(cuerpo, g.empresaId, persona);
      if ('error' in leido) return leido.error;
      const { clienteId, responsableId, ...resto } = leido.cambio;
      const lista = casosDe(g.empresaId);
      const mayor = lista.reduce((n, c) => Math.max(n, Number(c.numero)), 0);
      const numero = String(mayor + 1).padStart(4, '0');
      const ahora = new Date().toISOString();
      const responsable = equipoActivo(g.empresaId, persona).find((m) => m.id === responsableId)!;
      const autor = persona.nombreVisible ?? persona.nombre;
      const nuevo: CasoGuardado = {
        ...resto,
        id: nuevoId(`cas-${numero}`),
        numero,
        clienteId,
        responsable,
        creadoEn: ahora,
        actualizadoEn: ahora,
        eventos: [{ id: nuevoId('ev'), tipo: 'creado', titulo: 'Caso creado', detalle: null, fecha: ahora, autor }],
      };
      lista.unshift(nuevo);
      return responder(201, detalleCaso(nuevo, g.empresaId));
    },
    'PATCH /cases/:id': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'casos', 'editar');
      if (negado(g)) return g;
      const caso = casosDe(g.empresaId).find((c) => c.id === cuerpo.id);
      if (!caso) return fallar(404, 'NO_ENCONTRADO', 'Ese caso no existe o ya no tienes acceso.');
      const leido = leerCaso(cuerpo, g.empresaId, persona);
      if ('error' in leido) return leido.error;
      const { clienteId, responsableId, ...resto } = leido.cambio;
      const ahora = new Date().toISOString();
      const autor = persona.nombreVisible ?? persona.nombre;
      // La trazabilidad registra el cambio de estado (diseño Caso → Trazabilidad).
      if (resto.estado !== caso.estado) {
        const de = { en_tramite: 'En trámite', pendiente: 'Pendiente', cerrado: 'Cerrado' };
        caso.eventos.unshift({
          id: nuevoId('ev'),
          tipo: 'estado',
          titulo: `Estado: ${de[caso.estado]} → ${de[resto.estado]}`,
          detalle: null,
          fecha: ahora,
          autor,
        });
      }
      Object.assign(caso, resto, {
        clienteId,
        responsable: equipoActivo(g.empresaId, persona).find((m) => m.id === responsableId)!,
        actualizadoEn: ahora,
      });
      return responder(200, detalleCaso(caso, g.empresaId));
    },

    // --- Clientes ---
    'GET /clients': (_c: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'clientes', 'ver');
      if (negado(g)) return g;
      return responder(200, { clientes: clientesDe(g.empresaId).map((c) => resumenCliente(c, g.empresaId)) });
    },
    'GET /clients/:id': ({ id }: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'clientes', 'ver');
      if (negado(g)) return g;
      const cliente = clientesDe(g.empresaId).find((c) => c.id === id);
      return cliente
        ? responder(200, detalleCliente(cliente, g.empresaId))
        : fallar(404, 'NO_ENCONTRADO', 'Ese cliente no existe o ya no tienes acceso.');
    },
    'POST /clients': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'clientes', 'editar');
      if (negado(g)) return g;
      const leido = leerCliente(cuerpo, g.empresaId);
      if ('error' in leido) return leido.error;
      const nuevo: ClienteGuardado = {
        ...leido.cambio,
        id: nuevoId('cli'),
        responsable: { id: persona.id, nombre: persona.nombreVisible ?? persona.nombre },
        creadoEn: new Date().toISOString(),
      };
      clientesDe(g.empresaId).push(nuevo);
      return responder(201, detalleCliente(nuevo, g.empresaId));
    },
    'PATCH /clients/:id': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const g = exigir(persona, sid, 'clientes', 'editar');
      if (negado(g)) return g;
      const cliente = clientesDe(g.empresaId).find((c) => c.id === cuerpo.id);
      if (!cliente) return fallar(404, 'NO_ENCONTRADO', 'Ese cliente no existe o ya no tienes acceso.');
      const leido = leerCliente(cuerpo, g.empresaId, cliente.id);
      if ('error' in leido) return leido.error;
      Object.assign(cliente, leido.cambio);
      return responder(200, detalleCliente(cliente, g.empresaId));
    },
  };
}
