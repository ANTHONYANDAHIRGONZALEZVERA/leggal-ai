import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AlmacenamientoModule } from './almacenamiento/almacenamiento.module';
import { AppService } from './app.service';
import { AuditoriaModule } from './auditoria/auditoria.module';
import { ClientesModule } from './clientes/clientes.module';
import { GrafosModule } from './grafos/grafos.module';
import { IaModule } from './ia/ia.module';
import { AuthModule } from './auth/auth.module';
import { FiltroErrores } from './comun/errores/filtro-errores';
import { LimiteGlobalModule } from './comun/limite/limite-global.module';
import { ConfiguracionModule } from './config/configuracion.module';
import { CorreoModule } from './correo/correo.module';
import { EmpresasModule } from './empresas/empresas.module';
import { NotificacionesModule } from './notificaciones/notificaciones.module';
import { PermisosModule } from './permisos/permisos.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { SaludModule } from './salud/salud.module';
import { TareasModule } from './tareas/tareas.module';
import { UsuariosModule } from './usuarios/usuarios.module';

@Module({
  // ConfiguracionModule va primero: valida el entorno antes que todo lo demás.
  imports: [
    ConfiguracionModule,
    PrismaModule,
    RedisModule,
    LimiteGlobalModule,
    CorreoModule,
    NotificacionesModule,
    AlmacenamientoModule,
    AuthModule,
    PermisosModule,
    EmpresasModule,
    UsuariosModule,
    AuditoriaModule,
    IaModule,
    ClientesModule,
    GrafosModule,
    // Tareas programadas (src/tareas). CRON_HABILITADO decide si las
    // automáticas hacen algo; el disparo manual funciona siempre.
    ScheduleModule.forRoot(),
    TareasModule,
    SaludModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Registrado aquí (y no en main.ts) para que también aplique en las
    // pruebas e2e, que crean la app sin pasar por main.ts.
    { provide: APP_FILTER, useClass: FiltroErrores },
  ],
})
export class AppModule {}
