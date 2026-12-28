import { Module } from '@nestjs/common';
import { PermisosModule } from '../permisos/permisos.module';
import { ClientesController } from './clientes.controller';
import { ClientesService } from './clientes.service';

/** Clientes, versión mínima (docs/api/clientes.md). */
@Module({
  imports: [PermisosModule],
  controllers: [ClientesController],
  providers: [ClientesService],
})
export class ClientesModule {}
