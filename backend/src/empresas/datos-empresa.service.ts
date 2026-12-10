import { HttpStatus, Injectable } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import { type Empresa, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { empresaDeEquipo, filaAuditoria } from './administracion';
import {
  type DatosEditarEmpresa,
  type DatosEmpresa,
  type ResumenAdministracion,
  TAMANOS_EQUIPO,
} from './esquemas';

/** Cómo se guarda el tamaño → cómo viaja en la API ("de_1_a_5" → "1-5"). */
const TAMANO_API = Object.fromEntries(
  Object.entries(TAMANOS_EQUIPO).map(([api, bd]) => [bd, api]),
) as Record<NonNullable<Empresa['tamanoEquipo']>, DatosEmpresa['tamanoEquipo']>;

/**
 * B42: datos de la empresa y contadores de "Administrar empresa" (solo
 * Administración). El :id de la ruta tiene que ser la empresa del token: la
 * empresa sale siempre del tid, y la URL solo se comprueba contra él.
 */
@Injectable()
export class DatosEmpresaService {
  constructor(private readonly prisma: PrismaService) {}

  /** GET /tenants/:id. */
  async datos(id: string, sesion: SesionActual): Promise<DatosEmpresa> {
    const tenantId = await this.empresaDeLaRuta(id, sesion);
    return aDatosEmpresa(
      await this.prisma.empresa.findUniqueOrThrow({ where: { id: tenantId } }),
    );
  }

  /**
   * PATCH /tenants/:id: razón social y RUC. Si nada cambia no escribe ni deja
   * fila en la bitácora. Un RUC nuevo vuelve a "sin verificar": la
   * verificación del SRI era del RUC anterior.
   */
  async actualizar(
    id: string,
    datos: DatosEditarEmpresa,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<DatosEmpresa> {
    const tenantId = await this.empresaDeLaRuta(id, sesion);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const actual = await tx.empresa.findUniqueOrThrow({
          where: { id: tenantId },
        });
        const cambiaNombre =
          datos.razonSocial !== undefined &&
          datos.razonSocial !== actual.nombre;
        const cambiaRuc = datos.ruc !== undefined && datos.ruc !== actual.ruc;
        if (!cambiaNombre && !cambiaRuc) return aDatosEmpresa(actual);

        const empresa = await tx.empresa.update({
          where: { id: tenantId },
          data: {
            ...(cambiaNombre && { nombre: datos.razonSocial }),
            ...(cambiaRuc && { ruc: datos.ruc, verificada: false }),
          },
        });
        await tx.auditoria.createMany({
          data: filaAuditoria(
            tenantId,
            sesion,
            contexto,
            'empresa.actualizar',
            { tipo: 'empresa', id: tenantId },
            {
              antes: {
                ...(cambiaNombre && { razonSocial: actual.nombre }),
                ...(cambiaRuc && { ruc: actual.ruc }),
              },
              despues: {
                ...(cambiaNombre && { razonSocial: empresa.nombre }),
                ...(cambiaRuc && { ruc: empresa.ruc }),
              },
            },
          ),
        });
        return aDatosEmpresa(empresa);
      });
    } catch (error) {
      // El único dato único que se edita aquí es el RUC.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const mensaje = 'Ya hay una empresa registrada con este RUC.';
        throw new ErrorApi(HttpStatus.CONFLICT, 'RUC_EN_USO', mensaje, {
          ruc: mensaje,
        });
      }
      throw error;
    }
  }

  /** GET /tenants/:id/admin-summary: los contadores, en una sola ida. */
  async resumen(
    id: string,
    sesion: SesionActual,
  ): Promise<ResumenAdministracion> {
    const tenantId = await this.empresaDeLaRuta(id, sesion);
    const ahora = new Date();
    // Una transacción (una conexión, la misma foto de los datos) con el
    // contexto de RLS aplicado una sola vez.
    const [
      miembrosActivos,
      miembrosSuspendidos,
      solicitudesPendientes,
      codigosVigentes,
    ] = await this.prisma.$transaction(async (tx) => {
      const contar = (estado: 'activa' | 'suspendida' | 'en_espera') =>
        tx.membresia.count({ where: { tenantId, estado } });
      return Promise.all([
        contar('activa'),
        contar('suspendida'),
        contar('en_espera'),
        // La misma regla que estadoCodigo() === 'vigente', pero en la base.
        tx.invitacion.count({
          where: {
            tenantId,
            revocadoEn: null,
            AND: [
              { OR: [{ venceEn: null }, { venceEn: { gt: ahora } }] },
              {
                OR: [
                  { usosMaximos: null },
                  { usos: { lt: tx.invitacion.fields.usosMaximos } },
                ],
              },
            ],
          },
        }),
      ]);
    });
    return {
      miembrosActivos,
      miembrosSuspendidos,
      solicitudesPendientes,
      codigosVigentes,
    };
  }

  /**
   * La empresa de la URL tiene que ser la del token: una ajena responde
   * 403 SIN_ACCESO_EMPRESA (como switch-tenant) aunque la persona también
   * sea Administradora allá. Para administrarla, primero cambia a ella.
   */
  private async empresaDeLaRuta(
    id: string,
    sesion: SesionActual,
  ): Promise<string> {
    if (id !== sesion.empresaId) {
      throw new ErrorApi(
        HttpStatus.FORBIDDEN,
        'SIN_ACCESO_EMPRESA',
        'Esa no es la empresa en la que estás. Cambia a ella para administrarla.',
      );
    }
    return empresaDeEquipo(this.prisma, sesion);
  }
}

function aDatosEmpresa(empresa: Empresa): DatosEmpresa {
  return {
    id: empresa.id,
    nombre: empresa.nombre,
    verificada: empresa.verificada,
    tipo: empresa.tipo,
    ruc: empresa.ruc,
    tamanoEquipo: empresa.tamanoEquipo
      ? TAMANO_API[empresa.tamanoEquipo]
      : null,
    plan: empresa.plan,
    creadaEn: empresa.creadoEn.toISOString(),
  };
}
