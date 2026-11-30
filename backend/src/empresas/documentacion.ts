import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { ESQUEMA_ERROR } from '../comun/validacion/openapi';

// Respuestas de error que Swagger muestra en las rutas de administración
// (B38 y B40). Son las mismas en todas, así que se declaran una vez.

export const errorAdministracion = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });

export const ERRORES_ADMINISTRACION = () =>
  applyDecorators(
    errorAdministracion(
      401,
      'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
    ),
    errorAdministracion(
      403,
      'USUARIO_INACTIVO, EMPRESA_NO_ELEGIDA (token sin tid), SIN_ACCESO_EMPRESA, SIN_PERMISO (sin Administración) o ESPACIO_PERSONAL',
    ),
  );
