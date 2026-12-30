import { t } from '@lingui/core/macro';
import { z } from 'zod';

import { cedulaValida, LARGO_RUC, problemaRuc } from '@/features/empresas/esquemas';
import { problemaTelefono } from '@/features/perfil/esquemas';
import { quitarAcentos } from '@/utils/texto';

import type { CambioCliente, ClienteResumen, TipoCliente } from './contrato';

export const LARGO_CEDULA = 10;

/** Qué le falta a la cédula o al RUC según el tipo; null si está bien. */
export function problemaIdentificacion(tipo: TipoCliente, identificacion: string): string | null {
  if (tipo === 'empresa') return problemaRuc(identificacion);
  if (!/^\d{10}$/.test(identificacion)) return t`La cédula tiene 10 dígitos`;
  return cedulaValida(identificacion) ? null : t`Revisa la cédula: el último dígito no coincide`;
}

export const largoIdentificacion = (tipo: TipoCliente) => (tipo === 'empresa' ? LARGO_RUC : LARGO_CEDULA);

// "Nuevo cliente" / "Editar cliente" (diseño ClienteForm). Persona natural:
// nombres y cédula. Empresa: razón social, RUC y contacto principal.
export const esquemaCliente = z
  .object({
    tipo: z.enum(['persona', 'empresa']),
    nombre: z.string().trim().max(120, { error: () => t`Máximo 120 caracteres` }),
    identificacion: z.string().trim(),
    contactoPrincipal: z.string().trim().max(80, { error: () => t`Máximo 80 caracteres` }),
    correo: z.string().trim().toLowerCase(),
    telefono: z.string().trim(),
    direccion: z.string().trim().max(160, { error: () => t`Máximo 160 caracteres` }),
    notas: z.string().trim().max(1000, { error: () => t`Máximo 1000 caracteres` }),
  })
  .superRefine(({ tipo, nombre, identificacion, correo, telefono }, ctx) => {
    const falta = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (nombre.length < 3 || !/\p{L}/u.test(nombre))
      falta('nombre', tipo === 'empresa' ? t`Ingresa la razón social` : t`Ingresa nombres y apellidos`);
    const id = problemaIdentificacion(tipo, identificacion);
    if (id) falta('identificacion', id);
    if (correo && !z.email().safeParse(correo).success) falta('correo', t`Revisa el correo`);
    const tel = problemaTelefono(telefono);
    if (tel) falta('telefono', tel.replace(t`tu teléfono`, t`el teléfono`));
  })
  .transform((d): CambioCliente => ({
    tipo: d.tipo,
    nombre: d.nombre,
    identificacion: d.identificacion,
    contactoPrincipal: d.tipo === 'empresa' && d.contactoPrincipal ? d.contactoPrincipal : null,
    correo: d.correo || null,
    telefono: d.telefono || null,
    direccion: d.direccion || null,
    notas: d.notas || null,
  }));

export type DatosCliente = z.input<typeof esquemaCliente>;

const normalizar = (texto: string) => quitarAcentos(texto).toLowerCase().trim();

/** Busca por nombre, RUC o cédula, sin importar tildes. */
export function filtrarClientes(clientes: ClienteResumen[], busqueda: string, tipo: TipoCliente) {
  const buscado = normalizar(busqueda);
  return clientes.filter(
    (c) => c.tipo === tipo && (!buscado || normalizar(c.nombre).includes(buscado) || c.identificacion.includes(buscado)),
  );
}

/** Agrupa por la inicial (sin tilde), en orden alfabético, para la lista con letras. */
export function agruparPorLetra(clientes: ClienteResumen[]) {
  const ordenados = [...clientes].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const grupos = new Map<string, ClienteResumen[]>();
  for (const c of ordenados) {
    const letra = normalizar(c.nombre).charAt(0).toUpperCase() || '#';
    grupos.set(letra, [...(grupos.get(letra) ?? []), c]);
  }
  return [...grupos].map(([title, data]) => ({ title, data }));
}

// Sin el plural de Lingui: usa Intl.PluralRules, que Hermes no siempre trae.
export const textoCasos = (n: number) => (n === 1 ? t`1 caso` : t`${n} casos`);

/** Número para wa.me: solo dígitos y con el código de Ecuador (099… → 59399…). */
export function numeroWhatsApp(telefono: string) {
  const digitos = telefono.replace(/\D/g, '');
  if (telefono.trim().startsWith('+')) return digitos;
  return digitos.startsWith('0') ? `593${digitos.slice(1)}` : digitos;
}
