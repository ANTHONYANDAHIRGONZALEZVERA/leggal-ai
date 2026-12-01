import type { CambioCaso, Caso, CasoResumen, EventoCaso, PersonaRef } from '@/features/casos/contrato';
import { esquemaCaso } from '@/features/casos/esquemas';
import type { CambioCliente, Cliente, ClienteResumen } from '@/features/clientes/contrato';
import { esquemaCliente } from '@/features/clientes/esquemas';

import type { RespuestaTransporte } from './cliente';
import type { EmpresaApi } from './contrato';
import { equipoActivo, exigirPermiso, negado } from './mock-administracion';

// Casos y Clientes en la API simulada, según
// docs/api/casos-clientes-borrador-frontend.md. Cada empresa tiene los suyos:
// ACCONS arranca con los del diseño y las demás, vacías. Cada ruta revisa el
// permiso del rol en "casos" o "clientes" (ver para leer, editar para cambiar).

type Cuerpo = Record<string, unknown>;
type Persona = { id: string; nombre: string; nombreVisible: string | null };

export type HerramientasTrabajo = {
  responder: (estado: number, cuerpo?: unknown) => RespuestaTransporte;
  fallar: (estado: number, codigo: string, mensaje: string, campos?: Record<string, string> | null) => RespuestaTransporte;
  empresaDeSesion: (sid: string) => string | undefined;
  empresasDe: (usuarioId: string) => EmpresaApi[];
};

type CasoGuardado = Omit<Caso, 'cliente' | 'responsable'> & { clienteId: string | null; responsable: PersonaRef };
type ClienteGuardado = Omit<Cliente, 'totalCasos' | 'casos'>;

const ACCONS = 'emp-accons';
const DIA = 24 * 60 * 60 * 1000;

let casos = new Map<string, CasoGuardado[]>();
let clientes = new Map<string, ClienteGuardado[]>();
let contador = 0;

function datosAccons() {
  const ahora = Date.now();
  const fecha = (dias: number) => new Date(ahora + dias * DIA).toISOString();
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
  const maria = { id: 'usr-mflopez', nombre: 'María Fernanda López' };
  const carlos = { id: 'usr-candrade', nombre: 'Carlos Andrade' };
  const demo = { id: 'usr-demo', nombre: 'Usuario Demo' };
  const listaClientes = [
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
    tipo: EventoCaso['tipo'],
    titulo: string,
    dias: number,
    autor: string | null,
    detalle: string | null = null,
  ): EventoCaso => ({
    id,
    tipo,
    titulo,
    detalle,
    fecha: fecha(dias),
    autor,
  });
  const caso = (
    c: Omit<CasoGuardado, 'creadoEn' | 'actualizadoEn' | 'eventos'> & { eventos?: EventoCaso[]; hace: number },
  ): CasoGuardado => {
    const { hace, eventos, ...resto } = c;
    return {
      ...resto,
      creadoEn: fecha(-hace - 30),
      actualizadoEn: fecha(-hace),
      eventos: eventos ?? [evento(`${c.id}-e1`, 'creado', 'Caso creado', -hace - 30, c.responsable.nombre)],
    };
  };
  const listaCasos = [
    caso({
      id: 'cas-0142',
      numero: '0142',
      titulo: 'Despido intempestivo',
      materia: 'laboral',
      estado: 'en_tramite',
      clienteId: 'cli-1',
      responsable: maria,
      proximoPlazo: { titulo: 'Contestar la demanda', fecha: fecha(2) },
      numeroJudicial: '17371-2026-00412',
      descripcion:
        'El trabajador fue despedido sin aviso tras 6 años. Se reclama la indemnización del artículo 188 del Código del Trabajo y los haberes pendientes.',
      hace: 0.1,
      eventos: [
        evento('e4', 'plazo', 'Plazo: contestar la demanda', 2, null, 'Vence en el juzgado de trabajo'),
        evento('e3', 'documento', 'Se agregó "Acta de finiquito.pdf"', -1, 'María Fernanda López'),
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
      proximoPlazo: null,
      numeroJudicial: null,
      descripcion: 'El arrendatario dejó de pagar 4 meses. Se busca terminar el contrato y recuperar el local.',
      hace: 2,
    }),
    caso({
      id: 'cas-0131',
      numero: '0131',
      titulo: 'Reclamo administrativo',
      materia: 'tributario',
      estado: 'en_tramite',
      clienteId: 'cli-3',
      responsable: demo,
      proximoPlazo: { titulo: 'Audiencia en el SRI', fecha: fecha(6) },
      numeroJudicial: null,
      descripcion: 'Reclamo por la glosa del impuesto a la renta 2024.',
      hace: 4,
    }),
    caso({
      id: 'cas-0119',
      numero: '0119',
      titulo: 'Reforma de estatutos',
      materia: 'societario',
      estado: 'cerrado',
      clienteId: 'cli-4',
      responsable: maria,
      proximoPlazo: null,
      numeroJudicial: null,
      descripcion: null,
      hace: 30,
    }),
  ];
  return { listaCasos, listaClientes };
}

export function reiniciarTrabajo() {
  const { listaCasos, listaClientes } = datosAccons();
  casos = new Map([[ACCONS, listaCasos]]);
  clientes = new Map([[ACCONS, listaClientes]]);
  contador = 0;
}
reiniciarTrabajo();

const casosDe = (empresaId: string) => casos.get(empresaId) ?? [];
const clientesDe = (empresaId: string) => clientes.get(empresaId) ?? [];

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
      proximoPlazo: c.proximoPlazo,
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
        id: `cas-${numero}-${++contador}`,
        numero,
        clienteId,
        responsable,
        proximoPlazo: null,
        creadoEn: ahora,
        actualizadoEn: ahora,
        eventos: [{ id: `ev-${contador}`, tipo: 'creado', titulo: 'Caso creado', detalle: null, fecha: ahora, autor }],
      };
      casos.set(g.empresaId, [nuevo, ...lista]);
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
          id: `ev-${++contador}`,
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
        id: `cli-n${++contador}`,
        responsable: { id: persona.id, nombre: persona.nombreVisible ?? persona.nombre },
        creadoEn: new Date().toISOString(),
      };
      clientes.set(g.empresaId, [...clientesDe(g.empresaId), nuevo]);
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
