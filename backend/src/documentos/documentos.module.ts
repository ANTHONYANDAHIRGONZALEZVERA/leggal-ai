import { Module } from '@nestjs/common';
import { IaModule } from '../ia/ia.module';
import { PermisosModule } from '../permisos/permisos.module';
import { DocumentosController } from './documentos.controller';
import { DocumentosService } from './documentos.service';
import { SubidaController } from './subida.controller';

/**
 * Documentos de la empresa (docs/api/documentos.md). El almacenamiento es
 * global (AlmacenamientoModule); el análisis usa IaService.
 */
@Module({
  imports: [PermisosModule, IaModule],
  controllers: [SubidaController, DocumentosController],
  providers: [DocumentosService],
})
export class DocumentosModule {}
