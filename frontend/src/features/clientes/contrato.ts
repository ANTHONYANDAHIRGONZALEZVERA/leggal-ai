import { t } from '@lingui/core/macro';
import type { CasoResumen, PersonaRef } from '@/features/casos/contrato';

// Clientes (diseños ClientesLista, ClienteFicha y ClienteForm). Propuesta del
// frontend hasta el contrato del backend: docs/api/casos-clientes-borrador-frontend.md.
// Son datos de la empresa: el token debe traer empresa y el rol, permiso en "clientes".

export const RUTAS_CLIENTES = {
  lista: '/clients',
  uno: (id: string) => `/clients/${encodeURIComponent(id)}`,
} as const;

export const TIPOS_CLIENTE = [
  { valor: 'persona', get titulo() { return t`Persona natural`; } },
  { valor: 'empresa', get titulo() { return t`Empresa`; } },
] as const;
export type TipoCliente = (typeof TIPOS_CLIENTE)[number]['valor'];

/** Fila de la lista. `identificacion`: cédula (persona) o RUC (empresa). */
export type ClienteResumen = { id: string; tipo: TipoCliente; nombre: string; identificacion: string; totalCasos: number };

/** GET /clients/:id: la ficha completa, con sus casos. */
export type Cliente = ClienteResumen & {
  contactoPrincipal: string | null;
  correo: string | null;
  telefono: string | null;
  direccion: string | null;
  notas: string | null;
  responsable: PersonaRef | null;
  creadoEn: string;
  casos: CasoResumen[];
};

/** Cuerpo de POST /clients y PATCH /clients/:id: todo junto, como lo deja el formulario. */
export type CambioCliente = {
  tipo: TipoCliente;
  nombre: string;
  identificacion: string;
  contactoPrincipal: string | null;
  correo: string | null;
  telefono: string | null;
  direccion: string | null;
  notas: string | null;
};
