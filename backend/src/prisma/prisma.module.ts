import {
  Global,
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { conContextoBd } from './contexto-bd';
import { PrismaService } from './prisma.service';

// Global: una sola instancia (y un solo grupo de conexiones) para toda la API.
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule implements NestModule {
  // Cada petición arranca con su propio contexto de RLS, vacío: sin empresa
  // ni persona, PostgreSQL no muestra ninguna fila de las tablas con
  // tenant_id. El guard JWT lo completa (docs/api/rls.md).
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply((_peticion: Request, _respuesta: Response, seguir: NextFunction) =>
        conContextoBd(seguir),
      )
      .forRoutes({ path: '*ruta', method: RequestMethod.ALL });
  }
}
