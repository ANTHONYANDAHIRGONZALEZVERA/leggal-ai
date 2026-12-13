import { Module } from '@nestjs/common';
import { PermisosModule } from '../permisos/permisos.module';
import { GrafosController } from './grafos.controller';
import { GrafosService } from './grafos.service';

/** Grafo de conocimiento jurídico (docs/api/grafos.md). */
@Module({
  imports: [PermisosModule],
  controllers: [GrafosController],
  providers: [GrafosService],
})
export class GrafosModule {}
