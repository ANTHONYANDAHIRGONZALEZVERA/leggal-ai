import type { Materia, Rol } from '@/features/onboarding/esquemas';
import type { UsuarioApi } from '@/services/api/contrato';

// "Editar perfil" y "Seguridad" (F41). Propuesta del frontend hasta el
// contrato del backend: docs/api/perfil-seguridad-borrador-frontend.md.

export const RUTAS_PERFIL = {
  perfil: '/users/me/perfil',
  /** POST sube o reemplaza la foto; DELETE la quita (contrato de Joel: docs/api/usuarios.md). */
  foto: '/users/me/avatar',
  cerrarOtrasSesiones: '/auth/logout-others',
} as const;

/** Lo que guardó el onboarding (2/5) y lo que se edita después. */
export type PerfilApi = {
  telefono: string | null;
  perfilProfesional: { rol: Rol; materias: Materia[]; matricula: string | null };
};

/** GET y PATCH /users/me/perfil: el usuario (nombre, @usuario, correo) y su perfil. */
export type RespuestaPerfil = { usuario: UsuarioApi; perfil: PerfilApi };

/** Cuerpo de PATCH /users/me/perfil: todo junto, como lo deja el formulario. */
export type CambioPerfil = { nombreVisible: string; nombreUsuario: string } & PerfilApi;

/** POST /users/me/avatar → el usuario con su `fotoUrl` nueva. */
export type RespuestaFoto = { usuario: UsuarioApi };
