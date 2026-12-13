import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermisosModule } from '../permisos/permisos.module';
import { CodigosController } from './codigos.controller';
import { CodigosService } from './codigos.service';
import { DatosEmpresaController } from './datos-empresa.controller';
import { DatosEmpresaService } from './datos-empresa.service';
import { EmpresasController } from './empresas.controller';
import { EmpresasService } from './empresas.service';
import { InvitacionesController } from './invitaciones.controller';
import { InvitacionesService } from './invitaciones.service';
import { MiembrosController } from './miembros.controller';
import { MiembrosService } from './miembros.service';
import { RolesController } from './roles.controller';
import { RolesService } from './roles.service';
import { SolicitudesController } from './solicitudes.controller';
import { SolicitudesService } from './solicitudes.service';

/**
 * Empresas y espacio personal (B35), unirse con un código (B39) y la
 * administración de la empresa: códigos (B38), solicitudes (B40), miembros
 * (B41), datos y contadores (B42) y permisos por rol (B44). Importa AuthModule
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
    MiembrosController,
    DatosEmpresaController,
    RolesController,
  ],
  providers: [
    EmpresasService,
    InvitacionesService,
    CodigosService,
    SolicitudesService,
    MiembrosService,
    DatosEmpresaService,
    RolesService,
  ],
})
export class EmpresasModule {}
