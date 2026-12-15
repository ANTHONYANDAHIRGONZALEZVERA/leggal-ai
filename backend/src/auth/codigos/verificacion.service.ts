import { HttpStatus, Injectable } from '@nestjs/common';
import { filaAuditoria } from '../../auditoria/fila-auditoria';
import { ErrorApi } from '../../comun/errores/error-api';
import type { ContextoPeticion } from '../../comun/peticion/contexto-peticion';
import { CorreoService } from '../../correo/correo.service';
import { correoVerificacion } from '../../correo/plantillas';
import { Prisma, type Usuario } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { UsuarioApi } from '../esquemas';
import type { SesionActual } from '../guardia/sesion-actual';
import { aUsuarioApi } from '../usuario-api';
import { AlmacenCodigos } from './almacen-codigos';

type Tx = Prisma.TransactionClient;
const TIPO = 'verificar_correo' as const;

const correoEnUso = () => {
  const mensaje = 'Ya existe una cuenta con este correo.';
  return new ErrorApi(HttpStatus.CONFLICT, 'CORREO_EN_USO', mensaje, {
    correo: mensaje,
  });
};

/**
 * B27, "Revisa tu correo": confirmar el correo con el código de 6 dígitos que
 * llega al registrarse, pedir otro y corregir un correo mal escrito.
 * Son rutas de la persona: funcionan con la sesión, sin empresa.
 */
@Injectable()
export class VerificacionCorreoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly almacen: AlmacenCodigos,
    private readonly correo: CorreoService,
  ) {}

  /**
   * Crea el código al registrarse, dentro de la misma transacción que la
   * cuenta. Se envía después del commit con enviarCodigo(): si el envío
   * falla, la cuenta igual queda creada y la persona pide otro.
   */
  emitirAlRegistrarse(tx: Tx, usuario: Usuario): Promise<string> {
    return this.almacen.emitir(tx, { usuarioId: usuario.id }, TIPO, {
      esperar: false,
    });
  }

  async enviarCodigo(usuario: Usuario, codigo: string): Promise<void> {
    await this.correo.enviar(
      usuario.correo,
      correoVerificacion({ nombre: usuario.nombre, codigo }),
    );
  }

  /**
   * POST /auth/verify-email. Idempotente: si el correo ya estaba verificado
   * responde 200 sin mirar el código.
   */
  async verificar(
    sesion: SesionActual,
    codigo: string,
    contexto: ContextoPeticion,
  ): Promise<UsuarioApi> {
    const usuario = usuarioDe(sesion);
    if (usuario.correoVerificadoEn) return aUsuarioApi(usuario);

    const { pendiente, correcto } = await this.almacen.revisar(
      { usuarioId: usuario.id },
      TIPO,
      codigo,
    );
    if (!correcto) return this.almacen.fallar(pendiente);

    return this.prisma.$transaction(async (tx) => {
      await this.almacen.consumir(tx, pendiente);
      const alDia = await tx.usuario.update({
        where: { id: usuario.id },
        data: { correoVerificadoEn: new Date() },
      });
      await tx.auditoria.createMany({
        data: filaAuditoria({
          tenantId: null,
          actorId: usuario.id,
          accion: 'auth.verificar_correo',
          entidad: { tipo: 'usuario', id: usuario.id },
          contexto,
        }),
      });
      return aUsuarioApi(alDia);
    });
  }

  /**
   * POST /auth/verify-email/resend. Si ya está verificado no envía nada. El
   * código anterior deja de servir (solo vale el último).
   */
  async reenviar(sesion: SesionActual): Promise<void> {
    const usuario = usuarioDe(sesion);
    if (usuario.correoVerificadoEn) return;
    const codigo = await this.prisma.$transaction((tx) =>
      this.almacen.emitir(tx, { usuarioId: usuario.id }, TIPO, {
        esperar: true,
      }),
    );
    await this.enviarCodigo(usuario, codigo);
  }

  /**
   * PATCH /auth/email: corrige el correo **antes de verificarlo** y envía un
   * código al nuevo; el enviado al anterior deja de servir. Al mismo correo
   * cuenta como reenviar (respeta los 45 s); a uno distinto no espera (quien
   * se equivocó al escribirlo no tiene por qué), pero sí el tope por hora.
   */
  async cambiarCorreo(
    sesion: SesionActual,
    nuevo: string,
    contexto: ContextoPeticion,
  ): Promise<UsuarioApi> {
    const usuario = usuarioDe(sesion);
    if (usuario.correoVerificadoEn) {
      throw new ErrorApi(
        HttpStatus.CONFLICT,
        'CORREO_YA_VERIFICADO',
        'Tu correo ya está verificado.',
      );
    }
    const mismo = nuevo === usuario.correo;
    try {
      const { alDia, codigo } = await this.prisma.$transaction(async (tx) => {
        const codigoNuevo = await this.almacen.emitir(
          tx,
          { usuarioId: usuario.id },
          TIPO,
          { esperar: mismo },
        );
        if (mismo) return { alDia: usuario, codigo: codigoNuevo };
        const actualizado = await tx.usuario.update({
          where: { id: usuario.id },
          data: { correo: nuevo },
        });
        await tx.auditoria.createMany({
          data: filaAuditoria({
            tenantId: null,
            actorId: usuario.id,
            accion: 'auth.cambiar_correo',
            entidad: { tipo: 'usuario', id: usuario.id },
            contexto,
            detalle: { correoAnterior: usuario.correo, correoNuevo: nuevo },
          }),
        });
        return { alDia: actualizado, codigo: codigoNuevo };
      });
      await this.enviarCodigo(alDia, codigo);
      return aUsuarioApi(alDia);
    } catch (error) {
      // El índice único de correo resuelve también dos cambios simultáneos.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw correoEnUso();
      }
      throw error;
    }
  }
}

/** JwtAuthGuard ya cargó a la persona (estas rutas no permiten sesión cerrada). */
function usuarioDe(sesion: SesionActual): Usuario {
  if (!sesion.usuario) {
    throw new Error('Ruta de verificación sin JwtAuthGuard');
  }
  return sesion.usuario;
}
