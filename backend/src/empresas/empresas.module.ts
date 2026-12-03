import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermisosModule } from '../permisos/permisos.module';
import { CodigosController } from './codigos.controller';
import { CodigosService } from './codigos.service';
import { EmpresasController } from './empresas.controller';
import { EmpresasService } from './empresas.service';
import { InvitacionesController } from './invitaciones.controller';
import { InvitacionesService } from './invitaciones.service';
import { SolicitudesController } from './solicitudes.controller';
import { SolicitudesService } from './solicitudes.service';

/**
 * Empresas y espacio personal (B35), unirse con un código (B39) y la
 * administración de códigos (B38) y solicitudes (B40). Importa AuthModule
 * porque crear o entrar a una empresa abre la sesión dentro de ella
 * (AuthService.entrarAEmpresa), y PermisosModule porque las rutas de
 * administración van con @RequierePermiso().
 */
@Module({
  imports: [AuthModule, PermisosModule],
  controllers: [
    EmpresasController,
    InvitacionesController,
    CodigosController,
    SolicitudesController,
  ],
  providers: [
    EmpresasService,
    InvitacionesService,
    CodigosService,
    SolicitudesService,
  ],
})
export class EmpresasModule {}
