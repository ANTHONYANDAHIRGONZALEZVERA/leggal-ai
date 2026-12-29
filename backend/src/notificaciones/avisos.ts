// Textos de los avisos push. Se ven en la pantalla bloqueada: solo el nombre
// de la empresa y el resultado, nunca datos de casos ni de clientes.

/** Lo que se avisa, sin el token (lo agrega el servicio por cada teléfono). */
export interface ContenidoAviso {
  titulo: string;
  cuerpo: string;
  datos: Record<string, string>;
}

export function avisoSolicitud(
  empresa: string,
  solicitudId: string,
  estado: 'aprobada' | 'rechazada',
): ContenidoAviso {
  const datos = { tipo: 'solicitud', id: solicitudId, estado };
  return estado === 'aprobada'
    ? {
        titulo: 'Solicitud aprobada',
        cuerpo: `${empresa} aprobó tu solicitud. Ya puedes trabajar con tu equipo.`,
        datos,
      }
    : {
        titulo: 'Solicitud no aprobada',
        cuerpo: `Tu solicitud a ${empresa} no fue aprobada.`,
        datos,
      };
}
