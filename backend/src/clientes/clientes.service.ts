import { HttpStatus, Injectable } from '@nestjs/common';
import { filaAuditoria } from '../auditoria/fila-auditoria';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  ClienteRespuesta,
  DatosNuevoCliente,
  FiltroClientes,
} from './esquemas';

/** Clientes de la lista, como máximo (v1, sin paginación). */
export const MAX_LISTA_CLIENTES = 200;

const CON_AUTOR = {
  creadoPor: { select: { id: true, nombre: true, nombreVisible: true } },
} as const;
type FilaCliente = Prisma.ClienteGetPayload<{ include: typeof CON_AUTOR }>;

const aCliente = (c: FilaCliente): ClienteRespuesta => ({
  id: c.id,
  tipo: c.tipo,
  nombre: c.nombre,
  identificacion: c.identificacion,
  creadoPor: c.creadoPor
    ? {
        id: c.creadoPor.id,
        nombre: c.creadoPor.nombreVisible ?? c.creadoPor.nombre,
      }
    : null,
  creadoEn: c.creadoEn.toISOString(),
});

/**
 * Clientes del despacho, versión mínima (docs/api/clientes.md). La empresa
 * sale siempre del token y RLS filtra cada consulta: un cliente de otra
 * empresa no se ve ni se puede usar.
 */
@Injectable()
export class ClientesService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(
    filtro: FiltroClientes,
    sesion: SesionActual,
  ): Promise<ClienteRespuesta[]> {
    const q = filtro.q || undefined;
    const filas = await this.prisma.cliente.findMany({
      where: {
        tenantId: empresaDe(sesion),
        ...(q && {
          OR: [
            { nombre: { contains: q, mode: 'insensitive' } },
            { identificacion: { startsWith: q } },
          ],
        }),
      },
      include: CON_AUTOR,
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
      take: MAX_LISTA_CLIENTES,
    });
    return filas.map(aCliente);
  }

  async detalle(id: string, sesion: SesionActual): Promise<ClienteRespuesta> {
    const fila = await this.prisma.cliente.findFirst({
      where: { id, tenantId: empresaDe(sesion) },
      include: CON_AUTOR,
    });
    if (!fila) throw clienteNoEncontrado();
    return aCliente(fila);
  }

  async crear(
    datos: DatosNuevoCliente,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<ClienteRespuesta> {
    const tenantId = empresaDe(sesion);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const fila = await tx.cliente.create({
          data: { ...datos, tenantId, creadoPorId: sesion.usuarioId },
          include: CON_AUTOR,
        });
        await tx.auditoria.createMany({
          data: [
            filaAuditoria({
              tenantId,
              actorId: sesion.usuarioId,
              accion: 'cliente.crear',
              entidad: { tipo: 'cliente', id: fila.id },
              contexto,
              // Sin nombre ni identificación: son datos del cliente.
              detalle: { tipo: fila.tipo },
            }),
          ],
        });
        return aCliente(fila);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ErrorApi(
          HttpStatus.CONFLICT,
          'CLIENTE_EXISTENTE',
          'Ese cliente ya está registrado en tu empresa.',
          { identificacion: 'Ya es cliente de tu empresa' },
        );
      }
      throw error;
    }
  }
}

export const clienteNoEncontrado = () =>
  new ErrorApi(
    HttpStatus.NOT_FOUND,
    'NO_ENCONTRADO',
    'No encontramos ese cliente en tu empresa.',
  );

function empresaDe(sesion: SesionActual): string {
  if (!sesion.empresaId)
    throw new Error('Clientes: ruta sin empresa en el token');
  return sesion.empresaId;
}
