import { Logger } from '@nestjs/common';
import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import {
  cronHabilitado,
  type Entorno,
  validarEntorno,
} from '../config/entorno';
import type { EstadoIndiceEmpresa, RagService } from '../ia/rag.service';
import type { PrismaService } from '../prisma/prisma.service';
import { TareasProgramadasService } from './tareas-programadas.service';

const BASE = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRETO: 'x'.repeat(32),
  VERSION_TERMINOS: '1.0',
  VERSION_PRIVACIDAD: '1.0',
};
const SESION: SesionActual = {
  usuarioId: '11111111-1111-4111-8111-111111111111',
  sesionId: '22222222-2222-4222-8222-222222222222',
  empresaId: '33333333-3333-4333-8333-333333333333',
};
const CONTEXTO: ContextoPeticion = {
  dispositivo: { plataforma: 'web', cliente: 'web' } as never,
  versionApp: null,
  ip: '127.0.0.1',
};
const ESTADO: EstadoIndiceEmpresa = {
  nodos: 3,
  conDescripcion: 2,
  reindexados: 0,
  porTipo: [{ tipo: 'norma', nodos: 3 }],
};
const SANO = { trigger: true, indice: true, diccionario: true };

describe('CRON_HABILITADO', () => {
  it('sin valor: encendido solo en producción; con valor, manda el valor', () => {
    expect(cronHabilitado(validarEntorno({ ...BASE, NODE_ENV: 'test' }))).toBe(
      false,
    );
    expect(
      cronHabilitado(validarEntorno({ ...BASE, NODE_ENV: 'development' })),
    ).toBe(false);
    expect(
      cronHabilitado({
        ...validarEntorno({ ...BASE, NODE_ENV: 'test' }),
        NODE_ENV: 'production',
      }),
    ).toBe(true);
    expect(
      cronHabilitado(
        validarEntorno({ ...BASE, NODE_ENV: 'test', CRON_HABILITADO: 'true' }),
      ),
    ).toBe(true);
    expect(
      cronHabilitado(
        validarEntorno({ ...BASE, NODE_ENV: 'test', CRON_HABILITADO: 'false' }),
      ),
    ).toBe(false);
  });
});

describe('TareasProgramadasService', () => {
  function armar(opciones: { habilitado?: boolean; candado?: boolean } = {}) {
    const borrados: { modelo: string; where: unknown }[] = [];
    const eventos: Record<string, unknown>[] = [];
    const tx = {
      $queryRaw: jest.fn(() =>
        Promise.resolve([{ obtenido: opciones.candado ?? true }]),
      ),
      sesion: {
        deleteMany: jest.fn(({ where }: { where: unknown }) => {
          borrados.push({ modelo: 'sesion', where });
          return Promise.resolve({ count: 4 });
        }),
      },
      codigoVerificacion: {
        deleteMany: jest.fn(({ where }: { where: unknown }) => {
          borrados.push({ modelo: 'codigo', where });
          return Promise.resolve({ count: 7 });
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
      auditoria: {
        createMany: jest.fn(({ data }: { data: Record<string, unknown>[] }) => {
          eventos.push(...data);
          return Promise.resolve({ count: data.length });
        }),
      },
    };
    const rag = {
      revisarEstructura: jest.fn(() => Promise.resolve(SANO)),
      sincronizarEmpresa: jest.fn(() => Promise.resolve(ESTADO)),
    };
    const entorno = validarEntorno({
      ...BASE,
      NODE_ENV: 'test',
      CRON_HABILITADO: String(opciones.habilitado ?? true),
    }) as Entorno;
    const servicio = new TareasProgramadasService(
      prisma as unknown as PrismaService,
      rag as unknown as RagService,
      entorno,
    );
    return { servicio, prisma, rag, borrados, eventos, tx };
  }

  let log: jest.SpyInstance;
  let error: jest.SpyInstance;
  beforeEach(() => {
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('limpieza: borra sesiones vencidas o cerradas hace más de 30 días y códigos vencidos hace más de 1 día', async () => {
    const { servicio, borrados } = armar();
    const ahora = new Date('2026-12-17T09:00:00Z');
    expect(await servicio.limpiarVencidos(ahora)).toEqual({
      sesiones: 4,
      codigos: 7,
    });
    expect(borrados).toEqual([
      {
        modelo: 'sesion',
        where: {
          OR: [
            { venceEn: { lt: new Date('2026-11-17T09:00:00Z') } },
            { revocadoEn: { lt: new Date('2026-11-17T09:00:00Z') } },
          ],
        },
      },
      {
        modelo: 'codigo',
        where: { venceEn: { lt: new Date('2026-12-16T09:00:00Z') } },
      },
    ]);
  });

  it('limpieza: si otra instancia tiene el candado de PostgreSQL, no borra nada', async () => {
    const { servicio, borrados } = armar({ candado: false });
    expect(await servicio.limpiarVencidos()).toBeNull();
    expect(borrados).toEqual([]);
  });

  it('con CRON_HABILITADO=false las automáticas no hacen nada', async () => {
    const { servicio, prisma, rag } = armar({ habilitado: false });
    await servicio.limpiezaNocturna();
    await servicio.revisionNocturnaRag();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(rag.revisarEstructura).not.toHaveBeenCalled();
  });

  it('un fallo en una automática se registra y no se lanza (no tumba el servidor)', async () => {
    const { servicio, prisma } = armar();
    prisma.$transaction.mockRejectedValueOnce(new Error('se cayó la base'));
    await expect(servicio.limpiezaNocturna()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('se cayó la base'),
      expect.any(String),
    );
  });

  it('revisión de las 03:00: registra si el índice está sano o dañado', async () => {
    const { servicio, rag } = armar();
    await servicio.revisionNocturnaRag();
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('Índice del RAG sano'),
    );
    rag.revisarEstructura.mockResolvedValueOnce({ ...SANO, trigger: false });
    await servicio.revisionNocturnaRag();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('Índice del RAG dañado'),
    );
  });

  it('sincronizar a mano: solo la empresa del token, con un evento en su bitácora sin etiquetas', async () => {
    const { servicio, rag, eventos } = armar();
    const respuesta = await servicio.sincronizarRag(SESION, CONTEXTO);
    expect(rag.sincronizarEmpresa).toHaveBeenCalledWith(SESION.empresaId);
    expect(respuesta).toMatchObject({
      estructura: SANO,
      empresa: ESTADO,
      duracionMs: expect.any(Number),
    });
    expect(eventos).toEqual([
      expect.objectContaining({
        tenantId: SESION.empresaId,
        actorId: SESION.usuarioId,
        accion: 'tareas.rag_sincronizar',
        detalle: expect.objectContaining({ nodos: 3, reindexados: 0 }),
      }),
    ]);
  });

  it('nunca dos a la vez: la segunda sincronización de la misma empresa recibe 409 TAREA_EN_CURSO', async () => {
    const { servicio, rag } = armar();
    let terminar!: () => void;
    rag.sincronizarEmpresa.mockImplementationOnce(
      () => new Promise((resolver) => (terminar = () => resolver(ESTADO))),
    );
    const primera = servicio.sincronizarRag(SESION, CONTEXTO);
    await new Promise(setImmediate);
    await expect(
      servicio.sincronizarRag(SESION, CONTEXTO),
    ).rejects.toMatchObject({
      codigo: 'TAREA_EN_CURSO',
    });
    // Otra empresa sí puede.
    await expect(
      servicio.sincronizarRag(
        { ...SESION, empresaId: '44444444-4444-4444-8444-444444444444' },
        CONTEXTO,
      ),
    ).resolves.toBeDefined();
    terminar();
    await primera;
    // Al terminar se suelta el candado.
    await expect(
      servicio.sincronizarRag(SESION, CONTEXTO),
    ).resolves.toBeDefined();
  });

  it('las dos tareas quedan registradas con la zona horaria de Ecuador', async () => {
    const entorno = validarEntorno({ ...BASE, NODE_ENV: 'test' });
    const modulo = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot()],
      providers: [
        {
          provide: TareasProgramadasService,
          useFactory: () =>
            new TareasProgramadasService(
              {} as PrismaService,
              {} as RagService,
              entorno,
            ),
        },
      ],
    }).compile();
    await modulo.init();
    const registro = modulo.get(SchedulerRegistry);
    const rag = registro.getCronJob('rag-revision');
    const limpieza = registro.getCronJob('limpieza');
    expect(rag.cronTime.source).toBe('0 3 * * *');
    expect(limpieza.cronTime.source).toBe('0 4 * * *');
    expect(rag.cronTime.timeZone).toBe('America/Guayaquil');
    expect(limpieza.cronTime.timeZone).toBe('America/Guayaquil');
    await modulo.close();
  });
});
