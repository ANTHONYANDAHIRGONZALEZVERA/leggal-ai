import { Module } from '@nestjs/common';
import { IaModule } from '../ia/ia.module';
import { PermisosModule } from '../permisos/permisos.module';
import { TareasController } from './tareas.controller';
import { TareasProgramadasService } from './tareas-programadas.service';

/**
 * Tareas programadas (docs/api/tareas.md). ScheduleModule.forRoot() va en
 * AppModule: es uno solo para toda la app.
 */
@Module({
  imports: [PermisosModule, IaModule],
  controllers: [TareasController],
  providers: [TareasProgramadasService],
})
export class TareasModule {}
