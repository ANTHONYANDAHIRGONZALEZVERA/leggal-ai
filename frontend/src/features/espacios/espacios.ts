import { t } from '@lingui/core/macro';
import type { EmpresaApi } from '@/services/api/contrato';

/**
 * Orden de los espacios en "Elige tu espacio" y "Mis empresas": primero las
 * empresas (en el orden en que llegan) y al final el espacio personal.
 */
function empresasPrimero(espacios: EmpresaApi[]) {
  return [...espacios.filter((e) => e.tipo === 'empresa'), ...espacios.filter((e) => e.tipo === 'personal')];
}

/**
 * Espacios donde la persona puede entrar ("Elige tu espacio", F38): solo las
 * membresías activas. Depende de lo que eligió en el onboarding: en modo
 * Personal es solo su espacio personal; en modo Empresa, sus empresas (y el
 * personal si lo tiene). Una solicitud pendiente no aparece: todavía no entró.
 */
export function espaciosParaElegir(espacios: EmpresaApi[]) {
  return empresasPrimero(espacios.filter((e) => e.estadoMembresia === 'activa'));
}

/** Todas sus empresas con su estado ("Mis empresas", F38): activas y solicitudes pendientes. */
export function misEmpresas(espacios: EmpresaApi[]) {
  return empresasPrimero(espacios);
}

export type EstadoEmpresa = 'En uso' | 'Activa' | 'Solicitud pendiente';

/** Cómo se muestra cada estado (la clave queda en español). */
export const TITULO_ESTADO_EMPRESA: Record<EstadoEmpresa, string> = {
  get 'En uso'() { return t`En uso`; },
  get Activa() { return t`Activa`; },
  get 'Solicitud pendiente'() { return t`Solicitud pendiente`; },
};

/** Estado de cada empresa en "Mis empresas": la que está en uso, otra activa o una solicitud pendiente. */
export function estadoEmpresa(empresa: EmpresaApi, activaId: string | undefined): EstadoEmpresa {
  if (empresa.estadoMembresia === 'en_espera') return 'Solicitud pendiente';
  return empresa.id === activaId ? 'En uso' : 'Activa';
}

/** Lo que va debajo del nombre: el rol en la empresa, o "Solo tú · privado" en el espacio personal. */
export function descripcionEspacio(espacio: EmpresaApi) {
  return espacio.tipo === 'personal' ? t`Solo tú · privado` : espacio.rol;
}

/** Sufijos legales y conectores que no cuentan para las iniciales. */
const SIN_INICIAL = new Set(['s.a.s.', 'sas', 's.a.', 'sa', 'cía.', 'cia.', 'ltda.', 'ltda', '&', 'y', 'de', 'del', 'la', 'las', 'los']);

/** Iniciales de una empresa: "ACCONS S.A.S." → "AC", "Bufete Andrade & Asociados" → "BA". */
export function inicialesEmpresa(nombre: string) {
  const palabras = nombre
    .trim()
    .split(/\s+/)
    .filter((p) => p && !SIN_INICIAL.has(p.toLowerCase()));
  if (palabras.length === 0) return '';
  if (palabras.length === 1) return palabras[0].slice(0, 2).toUpperCase();
  return (palabras[0][0] + palabras[1][0]).toUpperCase();
}
