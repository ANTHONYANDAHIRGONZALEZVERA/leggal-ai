import { Injectable } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import type {
  CambioPreferenciasVoz,
  RespuestaPreferenciasVoz,
} from '../ia/esquemas';
import {
  preferenciasVoz,
  VELOCIDAD_VOZ,
  VOCES_GEMINI,
  VOZ_POR_DEFECTO,
} from '../ia/voz';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Voz del asistente de la persona (GET/PATCH /users/me/voice). Es de la
 * persona, no de la empresa: vale igual en todas sus empresas. Se guarda en
 * perfiles; null = la de por defecto.
 */
@Injectable()
export class PreferenciasVozService {
  constructor(private readonly prisma: PrismaService) {}

  async ver(sesion: SesionActual): Promise<RespuestaPreferenciasVoz> {
    const perfil = await this.prisma.perfil.findUnique({
      where: { usuarioId: sesion.usuarioId },
      select: { vozAsistente: true, velocidadVoz: true },
    });
    return respuesta(perfil);
  }

  /** Crea el perfil si todavía no existe (persona que no terminó el onboarding). */
  async cambiar(
    sesion: SesionActual,
    cambio: CambioPreferenciasVoz,
  ): Promise<RespuestaPreferenciasVoz> {
    const datos = {
      ...(cambio.vozAsistente !== undefined && {
        vozAsistente: cambio.vozAsistente,
      }),
      ...(cambio.velocidadVoz !== undefined && {
        velocidadVoz: cambio.velocidadVoz,
      }),
    };
    const perfil = await this.prisma.perfil.upsert({
      where: { usuarioId: sesion.usuarioId },
      create: { usuarioId: sesion.usuarioId, ...datos },
      update: datos,
      select: { vozAsistente: true, velocidadVoz: true },
    });
    return respuesta(perfil);
  }
}

function respuesta(
  perfil: { vozAsistente: string | null; velocidadVoz: number | null } | null,
): RespuestaPreferenciasVoz {
  const { voz, velocidad } = preferenciasVoz(perfil);
  return {
    preferencias: { vozAsistente: voz, velocidadVoz: velocidad },
    opciones: {
      voces: [...VOCES_GEMINI],
      velocidad: { ...VELOCIDAD_VOZ },
      vozPorDefecto: VOZ_POR_DEFECTO,
    },
  };
}
