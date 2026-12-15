import { HttpStatus, Injectable } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import { filaAuditoria } from '../auditoria/fila-auditoria';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import { type Empresa, Prisma } from '../generated/prisma/client';
import { aplicarRolesBase } from '../permisos/roles-base';
import { usarEmpresaEnTransaccion } from '../prisma/contexto-bd';
import { PrismaService } from '../prisma/prisma.service';
import type { DatosNuevaEmpresa, RespuestaEmpresaCreada } from './esquemas';

type Tx = Prisma.TransactionClient;

/** Nombre del espacio personal: la app lo muestra tal cual. */
export const NOMBRE_ESPACIO_PERSONAL = 'Espacio personal';

@Injectable()
export class EmpresasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  /**
   * B35, POST /tenants. Crea una empresa (quien la crea queda como
   * Administrador) o el espacio personal, y devuelve la sesión ya dentro de
   * ella. `creada` es false cuando el espacio personal ya existía (200).
   */
  async crear(
    datos: DatosNuevaEmpresa,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<{ respuesta: RespuestaEmpresaCreada; creada: boolean }> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (datos.tipo === 'personal') {
          return this.espacioPersonal(tx, sesion, contexto);
        }
        const empresa = await tx.empresa.create({
          data: {
            nombre: datos.razonSocial,
            ruc: datos.ruc,
            tamanoEquipo: datos.tamanoEquipo,
            tipo: 'empresa',
          },
        });
        return {
          respuesta: await this.entrarComoAdministrador(
            tx,
            empresa,
            sesion,
            contexto,
          ),
          creada: true,
        };
      });
    } catch (error) {
      // El índice único del RUC resuelve también dos altas simultáneas. Solo
      // al crear una empresa: es el único dato único que viene de la persona.
      if (
        datos.tipo === 'empresa' &&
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

  /**
   * Idempotente: si la persona ya tiene su espacio personal, entra en él en
   * lugar de crear otro (la app lo pide de nuevo si el paso siguiente falla).
   * El candado por persona evita que dos peticiones al mismo tiempo creen dos
   * espacios: la segunda espera a que la primera termine y lo encuentra.
   */
  private async espacioPersonal(
    tx: Tx,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ) {
    const clave = `espacio-personal:${sesion.usuarioId}`;
    await tx.$executeRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${clave}::text))`;

    const existente = await tx.membresia.findFirst({
      // Solo el espacio que creó la persona: si entró al de otra con un
      // código, ese no es el suyo y no debe devolverse como propio.
      where: {
        usuarioId: sesion.usuarioId,
        origen: 'creador',
        empresa: { tipo: 'personal' },
      },
      include: { empresa: true },
    });
    if (existente) {
      return {
        respuesta: {
          ...(await this.auth.entrarAEmpresa(
            tx,
            sesion,
            existente.empresa.id,
            contexto,
          )),
          empresa: aResumen(existente.empresa),
        },
        creada: false,
      };
    }

    const empresa = await tx.empresa.create({
      data: { nombre: NOMBRE_ESPACIO_PERSONAL, tipo: 'personal' },
    });
    return {
      respuesta: await this.entrarComoAdministrador(
        tx,
        empresa,
        sesion,
        contexto,
      ),
      creada: true,
    };
  }

  /**
   * Copia los roles base en la empresa nueva, deja a quien la creó como
   * Administrador activo y abre la sesión dentro de ella. Todo en la misma
   * transacción: no puede quedar una empresa sin roles o sin administrador.
   */
  private async entrarComoAdministrador(
    tx: Tx,
    empresa: Empresa,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<RespuestaEmpresaCreada> {
    // Cruce explícito de RLS (B36): el token todavía no tiene esta empresa,
    // pero quien la acaba de crear tiene que poder llenarla. Solo dura esta
    // transacción.
    await usarEmpresaEnTransaccion(tx, empresa.id, 'crear_empresa');
    await aplicarRolesBase(tx, empresa.id);
    const administrador = await tx.rol.findUniqueOrThrow({
      where: {
        tenantId_clave: { tenantId: empresa.id, clave: 'administrador' },
      },
    });
    await tx.membresia.create({
      data: {
        tenantId: empresa.id,
        usuarioId: sesion.usuarioId,
        rolId: administrador.id,
        estado: 'activa',
        origen: 'creador',
        aprobadoEn: new Date(),
      },
    });
    await tx.auditoria.createMany({
      data: filaAuditoria({
        tenantId: empresa.id,
        actorId: sesion.usuarioId,
        accion: 'empresa.crear',
        entidad: { tipo: 'empresa', id: empresa.id },
        contexto,
        detalle: { tipo: empresa.tipo },
      }),
    });
    return {
      ...(await this.auth.entrarAEmpresa(tx, sesion, empresa.id, contexto)),
      empresa: aResumen(empresa),
    };
  }
}

/** La empresa como la ve la app: sin RUC ni datos internos. */
export const aResumen = (empresa: Empresa) => ({
  id: empresa.id,
  nombre: empresa.nombre,
  verificada: empresa.verificada,
  tipo: empresa.tipo,
});
