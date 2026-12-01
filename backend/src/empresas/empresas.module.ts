import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EmpresasController } from './empresas.controller';
import { EmpresasService } from './empresas.service';
import { InvitacionesController } from './invitaciones.controller';
import { InvitacionesService } from './invitaciones.service';

/**
 * Empresas y espacio personal (B35) y unirse con un código (B39). Importa
 * AuthModule porque crear o entrar a una empresa abre la sesión dentro de
 * ella (AuthService.entrarAEmpresa).
 */
@Module({
  imports: [AuthModule],
  controllers: [EmpresasController, InvitacionesController],
  providers: [EmpresasService, InvitacionesService],
})
export class EmpresasModule {}
