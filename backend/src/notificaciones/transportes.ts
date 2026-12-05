import { Logger } from '@nestjs/common';

/** Un aviso para un teléfono, ya armado (avisos.ts). */
export interface AvisoPush {
  /** ExponentPushToken[...] */
  para: string;
  titulo: string;
  cuerpo: string;
  /** Solo tipo e ids: la app pide el detalle a la API con su sesión. */
  datos: Record<string, string>;
}

/** Qué pasó con cada aviso, en el mismo orden en que se enviaron. */
export type ResultadoPush =
  { token: string; ok: true } | { token: string; ok: false; error: string };

export interface TransportePush {
  enviar(avisos: AvisoPush[]): Promise<ResultadoPush[]>;
}

/** Error de Expo que dice que el token ya no sirve (app desinstalada...). */
export const NO_REGISTRADO = 'DeviceNotRegistered';

const URL_EXPO = 'https://exp.host/--/api/v2/push/send';
/** Expo acepta hasta 100 avisos por petición. */
const POR_LOTE = 100;
/** Canal de Android que crea la app al pedir el permiso. */
const CANAL_ANDROID = 'avisos';

interface TicketExpo {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

/**
 * El servicio push de Expo, por HTTP con fetch (sin expo-server-sdk). Lee los
 * "tickets" de la respuesta: un DeviceNotRegistered ahí ya alcanza para dar
 * de baja el token. Los recibos (que llegan minutos después) quedan para
 * cuando haya colas (BullMQ).
 */
export class TransporteExpo implements TransportePush {
  constructor(private readonly tokenAcceso?: string) {}

  async enviar(avisos: AvisoPush[]): Promise<ResultadoPush[]> {
    const resultados: ResultadoPush[] = [];
    for (let i = 0; i < avisos.length; i += POR_LOTE) {
      resultados.push(...(await this.lote(avisos.slice(i, i + POR_LOTE))));
    }
    return resultados;
  }

  private async lote(avisos: AvisoPush[]): Promise<ResultadoPush[]> {
    const respuesta = await fetch(URL_EXPO, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(this.tokenAcceso && {
          Authorization: `Bearer ${this.tokenAcceso}`,
        }),
      },
      body: JSON.stringify(
        avisos.map((a) => ({
          to: a.para,
          title: a.titulo,
          body: a.cuerpo,
          data: a.datos,
          sound: 'default',
          channelId: CANAL_ANDROID,
        })),
      ),
      signal: AbortSignal.timeout(10_000),
    });
    if (!respuesta.ok) {
      // Sin el cuerpo: puede repetir los tokens.
      throw new Error(`Expo respondió ${respuesta.status}`);
    }
    const { data } = (await respuesta.json()) as { data?: TicketExpo[] };
    return avisos.map((aviso, i) => {
      const ticket = data?.[i];
      return ticket?.status === 'ok'
        ? { token: aviso.para, ok: true }
        : {
            token: aviso.para,
            ok: false,
            error: ticket?.details?.error ?? ticket?.message ?? 'SinRespuesta',
          };
    });
  }
}

/** Desarrollo: el aviso sale en el log, con el token recortado. */
export class TransporteConsola implements TransportePush {
  private readonly logger = new Logger('Push');

  enviar(avisos: AvisoPush[]): Promise<ResultadoPush[]> {
    for (const aviso of avisos) {
      this.logger.log(
        `Para ${aviso.para.slice(0, 22)}…: "${aviso.titulo}" — ${aviso.cuerpo} ${JSON.stringify(aviso.datos)}`,
      );
    }
    return Promise.resolve(avisos.map((a) => ({ token: a.para, ok: true })));
  }
}

/**
 * Pruebas: guarda los avisos y responde DeviceNotRegistered para los tokens
 * que la prueba marque como dados de baja.
 */
export class TransporteMemoria implements TransportePush {
  readonly enviados: AvisoPush[] = [];
  readonly noRegistrados = new Set<string>();

  enviar(avisos: AvisoPush[]): Promise<ResultadoPush[]> {
    this.enviados.push(...avisos);
    return Promise.resolve(
      avisos.map((a) =>
        this.noRegistrados.has(a.para)
          ? { token: a.para, ok: false, error: NO_REGISTRADO }
          : { token: a.para, ok: true },
      ),
    );
  }

  para(token: string): AvisoPush[] {
    return this.enviados.filter((a) => a.para === token);
  }
}
