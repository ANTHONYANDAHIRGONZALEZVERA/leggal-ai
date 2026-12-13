import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { type Entorno, ENTORNO } from '../config/entorno';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AlmacenCodigos } from './codigos/almacen-codigos';
import { CodigosController } from './codigos/codigos.controller';
import {
  LIMITES_RECUPERACION,
  limitesPorDefecto,
  RecuperacionService,
} from './codigos/recuperacion.service';
import { VerificacionCorreoService } from './codigos/verificacion.service';
import { JwtAuthGuard } from './guardia/jwt-auth.guard';
import { TokensService } from './tokens.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ENTORNO],
      useFactory: (entorno: Entorno) => ({
        secret: entorno.JWT_SECRETO,
        // Algoritmo fijo al firmar y al verificar: así nadie puede mandar un
        // token con otro algoritmo (por ejemplo "none") y que se acepte.
        signOptions: {
          algorithm: 'HS256',
          expiresIn: entorno.JWT_ACCESO_SEGUNDOS,
        },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  // CodigosController: verificar el correo (B27) y recuperar la contraseña (B28).
  controllers: [AuthController, CodigosController],
  providers: [
    AuthService,
    TokensService,
    JwtAuthGuard,
    AlmacenCodigos,
    VerificacionCorreoService,
    RecuperacionService,
    { provide: LIMITES_RECUPERACION, useFactory: limitesPorDefecto },
  ],
  // AuthService: las empresas (B35, B39) abren la sesión en la empresa nueva.
  exports: [AuthService, TokensService, JwtAuthGuard],
})
export class AuthModule {}
