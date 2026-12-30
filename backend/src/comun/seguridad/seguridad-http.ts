import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import type { Entorno } from '../../config/entorno';
import { origenPermitido } from './origenes';

/** Rutas de Swagger (solo existen fuera de producción). */
const RUTAS_DOCS = /^\/docs(-json)?(\/|$)/;

/**
 * Cabeceras de seguridad, CORS y proxy (B12). Va en una función, y no en
 * main.ts, para que las pruebas e2e armen la app igual que en producción.
 * El límite de peticiones es un guard global (AppModule), así que aplica
 * también sin esta función.
 */
export function configurarSeguridadHttp(
  app: INestApplication,
  entorno: Entorno,
): void {
  const express = app as NestExpressApplication;
  const produccion = entorno.NODE_ENV === 'production';

  // Detrás de Caddy/Nginx, req.ip sale de X-Forwarded-For; sin esto todas
  // las personas tendrían la IP del proxy y compartirían el límite.
  if (entorno.PROXIES_DE_CONFIANZA > 0) {
    express.set('trust proxy', entorno.PROXIES_DE_CONFIANZA);
  }

  // La API solo responde JSON: la política más cerrada posible. Las fotos
  // (GET /archivos/...) ponen la suya, igual de cerrada.
  const paraApi = helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
  });
  // Swagger UI (solo desarrollo) necesita cargar sus scripts y estilos: usa
  // la política por defecto de helmet, que los permite desde el mismo origen.
  const paraDocs = helmet();
  app.use((peticion: Request, respuesta: Response, seguir: NextFunction) =>
    RUTAS_DOCS.test(peticion.path)
      ? paraDocs(peticion, respuesta, seguir)
      : paraApi(peticion, respuesta, seguir),
  );

  app.enableCors({
    // Un origen no permitido no recibe Access-Control-Allow-Origin y el
    // navegador corta la respuesta. No se responde un error: para curl o la
    // app no cambia nada.
    origin: (
      origen: string | undefined,
      responder: (error: Error | null, permitir?: boolean) => void,
    ) =>
      responder(
        null,
        !origen || origenPermitido(origen, entorno.CORS_ORIGENES, produccion),
      ),
    // La API usa el token en Authorization, nunca cookies.
    credentials: false,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'X-Dispositivo',
      'X-Version-App',
    ],
    // Retry-After para que la app sepa cuánto esperar en un 429.
    // Las de POST /ia/tts: la app web lee la velocidad para su reproductor.
    exposedHeaders: [
      'Retry-After',
      'X-Voz',
      'X-Velocidad-Voz',
      'X-Duracion-Audio-Ms',
      'X-Tokens-Usados',
    ],
    maxAge: 600,
  });
}
