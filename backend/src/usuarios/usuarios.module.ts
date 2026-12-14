import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DispositivoPerfilController } from './dispositivo-perfil.controller';
import { FotoPerfilService } from './foto-perfil.service';
import {
  ConsultasUsuarioController,
  UsuariosController,
} from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

/**
 * Datos de la persona: el onboarding (B34), las consultas de @usuario (B33),
 * la foto de perfil y los tokens push de sus teléfonos.
 */
@Module({
  imports: [AuthModule],
  controllers: [
    UsuariosController,
    ConsultasUsuarioController,
    DispositivoPerfilController,
  ],
  providers: [UsuariosService, FotoPerfilService],
})
export class UsuariosModule {}
