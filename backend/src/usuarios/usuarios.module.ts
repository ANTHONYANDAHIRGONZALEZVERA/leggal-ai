import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DispositivoPerfilController } from './dispositivo-perfil.controller';
import { FotoPerfilService } from './foto-perfil.service';
import { PreferenciasVozController } from './preferencias-voz.controller';
import { PreferenciasVozService } from './preferencias-voz.service';
import {
  ConsultasUsuarioController,
  UsuariosController,
} from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

/**
 * Datos de la persona: el onboarding (B34), las consultas de @usuario (B33),
 * la foto de perfil, los tokens push de sus teléfonos y la voz del asistente.
 */
@Module({
  imports: [AuthModule],
  controllers: [
    UsuariosController,
    ConsultasUsuarioController,
    DispositivoPerfilController,
    PreferenciasVozController,
  ],
  providers: [UsuariosService, FotoPerfilService, PreferenciasVozService],
})
export class UsuariosModule {}
