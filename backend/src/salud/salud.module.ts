import { Module } from '@nestjs/common';
import { SaludController } from './salud.controller';
import {
  ESPERA_SALUD_MS,
  ESPERA_SALUD_POR_DEFECTO,
  SaludService,
} from './salud.service';

/** B21: GET /health/live y GET /health/ready (sin @nestjs/terminus). */
@Module({
  controllers: [SaludController],
  providers: [
    SaludService,
    // Inyectable para que las pruebas no esperen 2 s a un componente colgado.
    { provide: ESPERA_SALUD_MS, useValue: ESPERA_SALUD_POR_DEFECTO },
  ],
})
export class SaludModule {}
