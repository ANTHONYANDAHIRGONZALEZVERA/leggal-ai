import { Global, Logger, Module } from '@nestjs/common';
import {
  type Entorno,
  ENTORNO,
  transporteNotificaciones,
} from '../config/entorno';
import {
  NotificacionesService,
  TRANSPORTE_PUSH,
} from './notificaciones.service';
import {
  TransporteConsola,
  TransporteExpo,
  TransporteMemoria,
  type TransportePush,
} from './transportes';

/** Elige el transporte según NOTIFICACIONES_TRANSPORTE (ya validado). */
export function crearTransportePush(entorno: Entorno): TransportePush {
  switch (transporteNotificaciones(entorno)) {
    case 'expo':
      return new TransporteExpo(entorno.EXPO_ACCESS_TOKEN);
    case 'memoria':
      return new TransporteMemoria();
    case 'consola':
      new Logger('Push').warn(
        'NOTIFICACIONES_TRANSPORTE=consola: los avisos push no se envían, salen en esta consola.',
      );
      return new TransporteConsola();
  }
}

// Global: empresas avisa al decidir solicitudes, y vendrán más eventos.
@Global()
@Module({
  providers: [
    {
      provide: TRANSPORTE_PUSH,
      inject: [ENTORNO],
      useFactory: crearTransportePush,
    },
    NotificacionesService,
  ],
  exports: [NotificacionesService],
})
export class NotificacionesModule {}
