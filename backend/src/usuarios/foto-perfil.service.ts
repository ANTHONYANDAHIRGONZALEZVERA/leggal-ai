import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  ALMACENAMIENTO,
  type Almacenamiento,
} from '../almacenamiento/almacenamientos';
import { claveAvatar } from '../almacenamiento/claves';
import { tipoDeImagen } from '../almacenamiento/firma-imagen';
import { filaAuditoria } from '../auditoria/fila-auditoria';
import type { UsuarioApi } from '../auth/esquemas';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { aUsuarioApi } from '../auth/usuario-api';
import { ErrorApi } from '../comun/errores/error-api';
import { LimitadorVentana } from '../comun/limite/limitador-ventana';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Tope del archivo: un JPEG de 512 × 512 (lo que envía la app) pesa ~100 KB. */
export const MAXIMO_BYTES_FOTO = 5 * 1024 * 1024;
/** Subidas por persona y por hora: cambiar la foto es raro; llenar el disco, no. */
export const SUBIDAS_FOTO_POR_HORA = 10;
const HORA_MS = 60 * 60 * 1000;

/** Lo que deja multer del campo `foto` (en memoria, ya con el tope aplicado). */
export interface ArchivoSubido {
  buffer: Buffer;
  size: number;
}

export const fotoInvalida = (mensaje: string) =>
  ErrorApi.validacion({ foto: mensaje });

/**
 * Foto de perfil (POST y DELETE /users/me/avatar). El archivo va primero al
 * almacenamiento y después a la base; el anterior se borra solo cuando la
 * base ya apunta al nuevo. Si algo falla a mitad, lo peor que queda es un
 * archivo huérfano, nunca una persona apuntando a un archivo que no existe.
 */
@Injectable()
export class FotoPerfilService {
  private readonly logger = new Logger(FotoPerfilService.name);
  private readonly limitador = new LimitadorVentana(
    SUBIDAS_FOTO_POR_HORA,
    HORA_MS,
  );

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ALMACENAMIENTO) private readonly almacenamiento: Almacenamiento,
  ) {}

  async subir(
    sesion: SesionActual,
    archivo: ArchivoSubido | undefined,
    contexto: ContextoPeticion,
  ): Promise<UsuarioApi> {
    const esperaMs = this.limitador.registrar(sesion.usuarioId);
    if (esperaMs !== null) {
      throw new ErrorApi(
        HttpStatus.TOO_MANY_REQUESTS,
        'DEMASIADOS_INTENTOS',
        'Cambiaste la foto muchas veces. Espera un rato y vuelve a probar.',
        null,
        esperaMs / 1000,
      );
    }
    if (!archivo || archivo.size === 0) {
      throw fotoInvalida('Adjunta una imagen JPEG, PNG o WEBP.');
    }
    // El tipo sale de los bytes, nunca del Content-Type ni del nombre.
    const tipo = tipoDeImagen(archivo.buffer);
    if (!tipo) {
      throw fotoInvalida('La foto tiene que ser una imagen JPEG, PNG o WEBP.');
    }

    const clave = claveAvatar(sesion.usuarioId, tipo);
    await this.almacenamiento.guardar(clave, archivo.buffer);
    let resultado: { usuario: UsuarioApi; anterior: string | null };
    try {
      resultado = await this.prisma.$transaction(async (tx) => {
        const anterior = await this.bloquear(tx, sesion.usuarioId);
        const usuario = await tx.usuario.update({
          where: { id: sesion.usuarioId },
          data: { fotoClave: clave },
        });
        await tx.auditoria.createMany({
          data: this.evento(sesion, contexto, 'usuario.cambiar_foto', {
            reemplazo: anterior !== null,
            tipo: tipo.mime,
            bytes: archivo.size,
          }),
        });
        return { usuario: aUsuarioApi(usuario), anterior };
      });
    } catch (error) {
      await this.borrarSinFallar(clave);
      throw error;
    }
    if (resultado.anterior) await this.borrarSinFallar(resultado.anterior);
    return resultado.usuario;
  }

  /** Vuelve a las iniciales. Idempotente: sin foto no hace nada. */
  async quitar(
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<void> {
    const anterior = await this.prisma.$transaction(async (tx) => {
      const actual = await this.bloquear(tx, sesion.usuarioId);
      if (!actual) return null;
      await tx.usuario.update({
        where: { id: sesion.usuarioId },
        data: { fotoClave: null },
      });
      await tx.auditoria.createMany({
        data: this.evento(sesion, contexto, 'usuario.quitar_foto', {}),
      });
      return actual;
    });
    if (anterior) await this.borrarSinFallar(anterior);
  }

  /**
   * Bloquea la fila de la persona hasta el commit y devuelve su foto actual.
   * Con dos subidas a la vez, la segunda espera y ve la foto de la primera:
   * así cada una borra la que de verdad reemplazó y no queda ninguna perdida.
   */
  private async bloquear(
    tx: Prisma.TransactionClient,
    usuarioId: string,
  ): Promise<string | null> {
    const [fila] = await tx.$queryRaw<{ foto_clave: string | null }[]>`
      SELECT foto_clave FROM usuarios WHERE id = ${usuarioId}::uuid FOR UPDATE`;
    return fila?.foto_clave ?? null;
  }

  /** Es de la persona, no de una empresa: va sin tenant_id. */
  private evento(
    sesion: SesionActual,
    contexto: ContextoPeticion,
    accion: string,
    detalle: Prisma.InputJsonObject,
  ) {
    return filaAuditoria({
      tenantId: null,
      actorId: sesion.usuarioId,
      accion,
      entidad: { tipo: 'usuario', id: sesion.usuarioId },
      contexto,
      detalle,
    });
  }

  /** Un archivo que no se pudo borrar queda huérfano; no rompe la petición. */
  private async borrarSinFallar(clave: string): Promise<void> {
    try {
      await this.almacenamiento.borrar(clave);
    } catch (error) {
      this.logger.warn(
        `No se pudo borrar ${clave}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
