import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CachePermisos } from './cache-permisos';
import { PermisosGuard } from './permisos.guard';

/**
 * Los módulos con rutas protegidas por @RequierePermiso() importan este
 * módulo: trae PermisosGuard y, a través de AuthModule, lo que necesita
 * JwtAuthGuard (TokensService). Exporta CachePermisos para que quien cambie
 * membresías o permisos invalide la caché del guard.
 */
@Module({
  imports: [AuthModule],
  providers: [PermisosGuard, CachePermisos],
  exports: [AuthModule, PermisosGuard, CachePermisos],
})
export class PermisosModule {}
