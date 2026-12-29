# Perfil y seguridad: borrador del frontend

> **Propuesta, no contrato.** La escribió el frontend para "Editar perfil" y
> "Seguridad" (F41), y ya la usa la API simulada (`frontend/src/services/api/mock.ts`).
> Cuando Joel escriba el contrato, ese manda: se ajusta la app y se borra este archivo.

Formato de error: el de [`auth.md`](auth.md#formato-de-error-estándar). Las tres
rutas son protegidas y **no exigen `tid`**: son de la persona, no de una empresa.

## `GET /users/me/perfil`
Devuelve el usuario y lo que guardó el onboarding (2/5). `/auth/me` no trae el
perfil profesional, por eso hace falta esta ruta.
```json
{
  "usuario": { "id": "...", "nombre": "...", "nombreVisible": "Ana Demo", "nombreUsuario": "ana.demo", "correo": "...", "correoVerificado": true, "...": "..." },
  "perfil": {
    "telefono": "+593 99 123 4567",
    "perfilProfesional": { "rol": "abogado", "materias": ["laboral", "civil"], "matricula": "17-2015-123" }
  }
}
```
`telefono` es `null` si no lo puso.

## `PATCH /users/me/perfil`
El cuerpo trae todos los campos juntos, como los deja el formulario:
```json
{ "nombreVisible": "Ana Demo", "nombreUsuario": "ana.demo", "telefono": null,
  "perfilProfesional": { "rol": "contador", "materias": ["tributario"], "matricula": null } }
```
- **Reglas:** las mismas de `PATCH /users/me/onboarding` ([`empresas.md`](empresas.md)).
- **`telefono`:** es opcional. Si viene, usa solo dígitos, `+`, espacios o guiones, y tiene de 7 a 15 dígitos.
- **`matricula`:** solo se guarda si `rol` es `abogado`.
- **Respuestas:**
  - **200** `{ "usuario": UsuarioApi, "perfil": {...} }`;
  - **400 VALIDACION**, con `campos` (`nombreVisible`, `nombreUsuario`, `telefono`, `matricula`…);
  - **409 USUARIO_EN_USO**, con `campos.nombreUsuario`.
- **@usuario anterior:** queda libre para otra persona.
- **El correo no se cambia aquí:** necesita verificación (B27).

## `POST /auth/logout-others` (F41)
"Cerrar sesión en otros dispositivos": revoca **todas las sesiones de la
persona menos la del token** (su `sid`), y sus refresh dejan de servir.
- **204**: también responde así si no había otras sesiones.
- **Al otro teléfono:** su próxima petición recibe `401 SESION_REVOCADA` y la app lo lleva al login.
- **Lo que no tiene ruta aún:** la verificación en dos pasos y cambiar la contraseña con la sesión abierta. La app los muestra como "Pronto".
