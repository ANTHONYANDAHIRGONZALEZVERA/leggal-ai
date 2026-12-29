import { Global, Logger, Module } from '@nestjs/common';
import { type Entorno, ENTORNO, transporteCorreo } from '../config/entorno';
import { CorreoService, TRANSPORTE_CORREO } from './correo.service';
import {
  type Transporte,
  TransporteConsola,
  TransporteMemoria,
  TransporteResend,
  TransporteSmtp,
} from './transportes';

/** Elige el transporte según CORREO_TRANSPORTE (ya validado al arrancar). */
export function crearTransporte(entorno: Entorno): Transporte {
  switch (transporteCorreo(entorno)) {
    case 'resend':
      return new TransporteResend(
        entorno.RESEND_API_KEY ?? '',
        entorno.CORREO_REMITENTE,
      );
    case 'smtp':
      // El entorno ya exigió host, usuario y clave con smtp.
      return new TransporteSmtp({
        host: entorno.SMTP_HOST ?? '',
        puerto: entorno.SMTP_PUERTO,
        usuario: entorno.SMTP_USUARIO ?? '',
        clave: entorno.SMTP_CLAVE ?? '',
        remitente: entorno.CORREO_REMITENTE,
      });
    case 'memoria':
      return new TransporteMemoria();
    case 'consola':
      new Logger('Correo').warn(
        'CORREO_TRANSPORTE=consola: los correos no se envían y el código sale en esta consola.',
      );
      return new TransporteConsola();
  }
}

// Global: cualquier módulo puede enviar correos con CorreoService.
@Global()
@Module({
  providers: [
    {
      provide: TRANSPORTE_CORREO,
      inject: [ENTORNO],
      useFactory: crearTransporte,
    },
    CorreoService,
  ],
  exports: [CorreoService],
})
export class CorreoModule {}
