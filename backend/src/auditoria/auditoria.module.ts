import { Module } from '@nestjs/common';
import { PermisosModule } from '../permisos/permisos.module';
import { AuditoriaController } from './auditoria.controller';
import { AuditoriaService } from './auditoria.service';

/**
 * Bitácora (B46/B47). Las filas las escribe cada módulo con filaAuditoria()
 * dentro de su propia transacción; este módulo solo las lee.
 */
@Module({
  imports: [PermisosModule],
  controllers: [AuditoriaController],
  providers: [AuditoriaService],
})
export class AuditoriaModule {}
