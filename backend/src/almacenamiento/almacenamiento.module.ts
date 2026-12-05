import { Global, Module } from '@nestjs/common';
import { type Entorno, ENTORNO } from '../config/entorno';
import {
  ALMACENAMIENTO,
  type Almacenamiento,
  AlmacenamientoLocal,
  AlmacenamientoMemoria,
} from './almacenamientos';
import { ArchivosController } from './archivos.controller';

/** Elige dónde guardar según ALMACENAMIENTO_TRANSPORTE (ya validado). */
export function crearAlmacenamiento(entorno: Entorno): Almacenamiento {
  return entorno.ALMACENAMIENTO_TRANSPORTE === 'memoria'
    ? new AlmacenamientoMemoria()
    : new AlmacenamientoLocal(entorno.ARCHIVOS_CARPETA);
}

// Global: la foto de perfil hoy, el logo de la empresa y los documentos después.
@Global()
@Module({
  controllers: [ArchivosController],
  providers: [
    {
      provide: ALMACENAMIENTO,
      inject: [ENTORNO],
      useFactory: crearAlmacenamiento,
    },
  ],
  exports: [ALMACENAMIENTO],
})
export class AlmacenamientoModule {}
