import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  ConsultasUsuarioController,
  UsuariosController,
} from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

/** Datos de la persona: el onboarding (B34) y las consultas de @usuario (B33). */
@Module({
  imports: [AuthModule],
  controllers: [UsuariosController, ConsultasUsuarioController],
  providers: [UsuariosService],
})
export class UsuariosModule {}
