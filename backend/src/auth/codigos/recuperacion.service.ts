import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { filaAuditoria } from '../../auditoria/fila-auditoria';
import { ErrorApi } from '../../comun/errores/error-api';
import { LimitadorVentana } from '../../comun/limite/limitador-ventana';
import type { ContextoPeticion } from '../../comun/peticion/contexto-peticion';
import { type Entorno, ENTORNO } from '../../config/entorno';
import { CorreoService } from '../../correo/correo.service';
import { correoRecuperacion } from '../../correo/plantillas';
import type { Usuario } from '../../generated/prisma/client';
import { desactivarTokensPush } from '../../notificaciones/tokens-push';
import { PrismaService } from '../../prisma/prisma.service';
import type { DatosRestablecerContrasena } from '../esquemas';
import { AlmacenCodigos, EsperaReenvio } from './almacen-codigos';
import { huellaCorreo } from './codigo-correo';

const TIPO = 'recuperar_contrasena' as const;
const QUINCE_MINUTOS_MS = 15 * 60 * 1000;

/**
 * Límites por IP de las dos rutas públicas: cortan a quien recorre muchos
 * correos (para averiguar cuáles existen o para mandar correos a terceros).
 * Se inyectan para que las pruebas puedan usar otros números. En memoria del
 * proceso, como el de B33 (con varias instancias, B12 los pasa a Redis).
 */
export interface LimitesRecuperacion {
  olvide: LimitadorVentana;
  restablecer: LimitadorVentana;
}
export const LIMITES_RECUPERACION = Symbol('LIMITES_RECUPERACION');
export const limitesPorDefecto = (): LimitesRecuperacion => ({
  olvide: new LimitadorVentana(10, QUINCE_MINUTOS_MS),
  restablecer: new LimitadorVentana(30, QUINCE_MINUTOS_MS),
});

/**
 * B28, "¿Olvidaste tu contraseña?", **sin revelar qué correos tienen
 * cuenta**. Con o sin cuenta se hace exactamente lo mismo:
 *
 * - forgot: responde siempre 204 y registra un código pendiente por la
 *   huella del correo, exista o no la cuenta. Solo si existe se manda el
 *   correo, y **sin esperar** al proveedor: si no, la respuesta tardaría más
 *   justo cuando la cuenta existe.
 * - reset: revisa siempre el código pendiente de esa huella (que existe en
 *   los dos casos, así la comparación se hace siempre contra un hash real)
 *   y solo al final mira si hay alguien a quien cambiarle la contraseña. Sin
 *   cuenta, hasta el código "correcto" es un intento fallido.
 */
@Injectable()
export class RecuperacionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly almacen: AlmacenCodigos,
    private readonly correo: CorreoService,
    @Inject(ENTORNO) private readonly entorno: Entorno,
    @Inject(LIMITES_RECUPERACION) private readonly limites: LimitesRecuperacion,
  ) {}

  /** POST /auth/password/forgot. */
  async olvide(correo: string, contexto: ContextoPeticion): Promise<void> {
    this.limitarIp(this.limites.olvide, contexto);
    const cuenta = await this.cuentaCon(correo);
    const dueno = {
      huellaCorreo: huellaCorreo(correo, this.entorno.JWT_SECRETO),
    };

    // Muy seguido (45 s) o sobre el tope por hora: no se emite otro, pero la
    // respuesta es la misma 204 (si no, diría que se pidió hace poco).
    let codigo: string | null = null;
    try {
      codigo = await this.prisma.$transaction((tx) =>
        this.almacen.emitir(tx, dueno, TIPO, { esperar: true }),
      );
    } catch (error) {
      if (!(error instanceof EsperaReenvio)) throw error;
    }

    await this.prisma.auditoria.createMany({
      data: filaAuditoria({
        tenantId: null,
        // Sin cuenta, sin actor: no se guarda el correo que escribieron.
        actorId: cuenta?.id ?? null,
        accion: 'auth.olvide_contrasena',
        ...(cuenta && { entidad: { tipo: 'usuario', id: cuenta.id } }),
        contexto,
        detalle: { emitido: codigo !== null },
      }),
    });

    if (codigo && cuenta) {
      this.correo.enviarSinEsperar(
        cuenta.correo,
        correoRecuperacion({ nombre: cuenta.nombre, codigo }),
      );
    }
  }

  /**
   * POST /auth/password/reset. Con el código correcto y la cuenta: cambia la
   * contraseña, cierra **todas** sus sesiones y, como el código llegó a su
   * correo, lo da por verificado.
   */
  async restablecer(
    { correo, codigo, contrasena }: DatosRestablecerContrasena,
    contexto: ContextoPeticion,
  ): Promise<void> {
    this.limitarIp(this.limites.restablecer, contexto);
    const dueno = {
      huellaCorreo: huellaCorreo(correo, this.entorno.JWT_SECRETO),
    };

    // 410 sin código o vencido y 429 al sexto: iguales con o sin cuenta.
    const { pendiente, correcto } = await this.almacen.revisar(
      dueno,
      TIPO,
      codigo,
    );
    const cuenta = await this.cuentaCon(correo);
    if (!correcto || !cuenta) return this.almacen.fallar(pendiente);

    const hashContrasena = await argon2.hash(contrasena, {
      type: argon2.argon2id,
    });
    await this.prisma.$transaction(async (tx) => {
      await this.almacen.consumir(tx, pendiente);
      const ahora = new Date();
      await tx.usuario.update({
        where: { id: cuenta.id },
        data: {
          hashContrasena,
          correoVerificadoEn: cuenta.correoVerificadoEn ?? ahora,
        },
      });
      // Todas, también la de este teléfono si tenía una: quien cambió la
      // contraseña puede ser porque se la robaron.
      const { count } = await tx.sesion.updateMany({
        where: { usuarioId: cuenta.id, revocadoEn: null },
        data: { revocadoEn: ahora },
      });
      // Y ningún teléfono sigue recibiendo avisos de esta cuenta.
      await desactivarTokensPush(tx, cuenta.id);
      await tx.auditoria.createMany({
        data: filaAuditoria({
          tenantId: null,
          actorId: cuenta.id,
          accion: 'auth.restablecer_contrasena',
          entidad: { tipo: 'usuario', id: cuenta.id },
          contexto,
          detalle: { sesionesCerradas: count },
        }),
      });
    });
  }

  /** La cuenta con ese correo, si existe y no está dada de baja. */
  private async cuentaCon(correo: string): Promise<Usuario | null> {
    const usuario = await this.prisma.usuario.findUnique({ where: { correo } });
    return usuario && usuario.estado !== 'eliminado' ? usuario : null;
  }

  private limitarIp(limitador: LimitadorVentana, contexto: ContextoPeticion) {
    const esperaMs = limitador.registrar(contexto.ip ?? 'sin-ip');
    if (esperaMs !== null) {
      throw new ErrorApi(
        HttpStatus.TOO_MANY_REQUESTS,
        'DEMASIADOS_INTENTOS',
        'Hiciste demasiados intentos. Espera un momento y vuelve a probar.',
        null,
        esperaMs / 1000,
      );
    }
  }
}
