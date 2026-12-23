import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { filaAuditoria } from '../../auditoria/fila-auditoria';
import { ErrorApi } from '../../comun/errores/error-api';
import type { ContextoPeticion } from '../../comun/peticion/contexto-peticion';
import { Prisma, type Usuario } from '../../generated/prisma/client';
import { desactivarTokensPush } from '../../notificaciones/tokens-push';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth.service';
import type { DatosGoogle, RespuestaSesion } from '../esquemas';
import {
  type CuentaGoogle,
  GoogleNoDisponible,
  VERIFICADOR_GOOGLE,
  type VerificadorGoogle,
} from './verificador-google';

/**
 * B32, POST /auth/google: la app manda el idToken que le dio Google y aquí se
 * verifica (la app nunca decide quién es la persona). Después se busca la
 * cuenta, se vincula o se crea, y se abre la sesión igual que el login.
 */
@Injectable()
export class GoogleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    @Inject(VERIFICADOR_GOOGLE)
    private readonly verificador: VerificadorGoogle | null,
  ) {}

  async entrar(
    datos: DatosGoogle,
    contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    const cuenta = await this.verificar(datos.idToken);
    let usuario: Usuario;
    try {
      usuario = await this.buscarOCrear(cuenta, datos, contexto);
    } catch (error) {
      // Dos pedidos a la vez con la misma cuenta nueva: uno crea y el otro
      // choca con un índice único. Al repetir, este ya la encuentra.
      if (!esDuplicado(error)) throw error;
      usuario = await this.buscarOCrear(cuenta, datos, contexto);
    }
    if (usuario.estado !== 'activo') {
      await this.auth.loginFallido(
        usuario.id,
        'usuario_inactivo',
        contexto,
        'google',
      );
      throw new ErrorApi(
        HttpStatus.FORBIDDEN,
        'USUARIO_INACTIVO',
        'Tu cuenta está suspendida. Escríbenos si crees que es un error.',
      );
    }
    return this.auth.entrar(usuario, contexto, { metodo: 'google' });
  }

  private async verificar(idToken: string): Promise<CuentaGoogle> {
    if (!this.verificador) {
      throw googleNoDisponible();
    }
    let cuenta: CuentaGoogle | null;
    try {
      cuenta = await this.verificador.verificar(idToken);
    } catch (error) {
      if (error instanceof GoogleNoDisponible) throw googleNoDisponible();
      throw error;
    }
    if (!cuenta) {
      throw new ErrorApi(
        HttpStatus.UNAUTHORIZED,
        'GOOGLE_TOKEN_INVALIDO',
        'No pudimos confirmar tu cuenta de Google. Inténtalo de nuevo.',
      );
    }
    // Sin esto, alguien podría crear una cuenta de Google con un correo
    // ajeno (sin verificarlo) y entrar a la cuenta de su dueño.
    if (!cuenta.correoVerificado) {
      throw new ErrorApi(
        HttpStatus.FORBIDDEN,
        'GOOGLE_CORREO_NO_VERIFICADO',
        'Tu cuenta de Google no tiene el correo verificado. Verifícalo en Google o entra con tu correo y contraseña.',
      );
    }
    return { ...cuenta, correo: cuenta.correo.trim().toLowerCase() };
  }

  /** La cuenta vinculada; si no hay, la del mismo correo; si no, una nueva. */
  private async buscarOCrear(
    cuenta: CuentaGoogle,
    datos: DatosGoogle,
    contexto: ContextoPeticion,
  ): Promise<Usuario> {
    const identidad = await this.prisma.identidadExterna.findUnique({
      where: {
        proveedor_idProveedor: { proveedor: 'google', idProveedor: cuenta.sub },
      },
      include: { usuario: true },
    });
    if (identidad) {
      return identidad.usuario;
    }
    const existente = await this.prisma.usuario.findUnique({
      where: { correo: cuenta.correo },
    });
    if (existente) {
      return this.vincular(existente, cuenta, contexto);
    }
    // Cuenta nueva: igual que en "Crea tu cuenta", hace falta aceptar los
    // Términos. La app los muestra y repite el pedido con aceptaTerminos.
    if (!datos.aceptaTerminos) {
      throw new ErrorApi(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'TERMINOS_REQUERIDOS',
        'Para crear tu cuenta con Google, acepta los Términos y la Política de privacidad.',
      );
    }
    return this.crear(cuenta, contexto);
  }

  /**
   * Vincula Google a una cuenta que ya existe con ese correo. Google acaba de
   * probar que el correo es de quien entra.
   */
  private async vincular(
    usuario: Usuario,
    cuenta: CuentaGoogle,
    contexto: ContextoPeticion,
  ): Promise<Usuario> {
    const sinVerificar = usuario.correoVerificadoEn === null;
    return this.prisma.$transaction(async (tx) => {
      await tx.identidadExterna.create({
        data: {
          usuarioId: usuario.id,
          proveedor: 'google',
          idProveedor: cuenta.sub,
          correo: cuenta.correo,
        },
      });
      let vinculado = usuario;
      if (sinVerificar) {
        // Si el correo nunca se verificó, quien puso la contraseña pudo ser
        // otra persona que registró este correo antes que su dueño, para
        // esperarlo adentro. Se borra esa contraseña y se cierran sus
        // sesiones: la cuenta queda solo para quien probó el correo. Si la
        // contraseña era del dueño, la recupera con "¿Olvidaste tu contraseña?".
        const ahora = new Date();
        vinculado = await tx.usuario.update({
          where: { id: usuario.id },
          data: { correoVerificadoEn: ahora, hashContrasena: null },
        });
        await tx.sesion.updateMany({
          where: { usuarioId: usuario.id, revocadoEn: null },
          data: { revocadoEn: ahora },
        });
        await desactivarTokensPush(tx, usuario.id);
      }
      await tx.auditoria.createMany({
        data: filaAuditoria({
          tenantId: null,
          actorId: usuario.id,
          accion: 'auth.google_vinculado',
          entidad: { tipo: 'usuario', id: usuario.id },
          contexto,
          detalle: { correoSinVerificar: sinVerificar },
        }),
      });
      return vinculado;
    });
  }

  /** Cuenta nueva, sin contraseña y con el correo ya verificado por Google. */
  private async crear(
    cuenta: CuentaGoogle,
    contexto: ContextoPeticion,
  ): Promise<Usuario> {
    return this.prisma.$transaction(async (tx) => {
      const usuario = await tx.usuario.create({
        data: {
          nombre: nombreDe(cuenta),
          correo: cuenta.correo,
          correoVerificadoEn: new Date(),
        },
      });
      await this.auth.guardarAceptaciones(tx, usuario.id, contexto);
      await tx.identidadExterna.create({
        data: {
          usuarioId: usuario.id,
          proveedor: 'google',
          idProveedor: cuenta.sub,
          correo: cuenta.correo,
        },
      });
      await tx.auditoria.createMany({
        data: filaAuditoria({
          tenantId: null,
          actorId: usuario.id,
          accion: 'auth.registro',
          entidad: { tipo: 'usuario', id: usuario.id },
          contexto,
          detalle: { metodo: 'google' },
        }),
      });
      return usuario;
    });
  }
}

const googleNoDisponible = () =>
  new ErrorApi(
    HttpStatus.SERVICE_UNAVAILABLE,
    'GOOGLE_NO_DISPONIBLE',
    'Entrar con Google no está disponible ahora. Usa tu correo o inténtalo más tarde.',
  );

/**
 * El nombre de Google, con las mismas reglas que "Crea tu cuenta" (3 a 80
 * caracteres). Si Google no lo da o es muy corto, la parte del correo antes
 * de la @; la persona lo corrige en el onboarding.
 */
export function nombreDe(
  cuenta: Pick<CuentaGoogle, 'nombre' | 'correo'>,
): string {
  const nombre = cuenta.nombre?.trim() ?? '';
  const elegido = nombre.length >= 3 ? nombre : cuenta.correo.split('@')[0];
  return elegido.slice(0, 80);
}

function esDuplicado(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
