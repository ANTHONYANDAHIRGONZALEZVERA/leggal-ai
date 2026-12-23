import { t } from '@lingui/core/macro';
import type { Caso } from '@/features/casos/contrato';
import { tituloEstado, tituloMateria } from '@/features/casos/esquemas';
import type { Documento } from '@/features/documentos/contrato';

import { MAXIMOS_IA } from './contrato';

// El `contexto` de /ia/consultar: lo que el modelo necesita saber del caso o
// del documento abierto para responder sobre ellos. Solo datos que la persona
// ya puede ver en la app; el servidor no los guarda (docs/api/ia.md).

const linea = (titulo: string, valor: string | null | undefined) => (valor?.trim() ? `${titulo}: ${valor.trim()}` : null);
const fecha = (iso: string) => iso.slice(0, 10);

export function contextoDeCaso(caso: Caso) {
  return [
    `Caso N.º ${caso.numero}: ${caso.titulo}`,
    linea(t`Materia`, tituloMateria(caso.materia)),
    linea(t`Estado`, tituloEstado(caso.estado)),
    linea(t`Número judicial`, caso.numeroJudicial),
    linea(t`Cliente`, caso.cliente?.nombre),
    linea(t`Responsable`, caso.responsable.nombre),
    caso.proximoPlazo && `Próximo plazo: ${caso.proximoPlazo.titulo} (${fecha(caso.proximoPlazo.fecha)})`,
    linea(t`Descripción`, caso.descripcion),
  ]
    .filter(Boolean)
    .join('\n');
}

export function contextoDeDocumento(doc: Documento) {
  return [
    `Documento: ${doc.nombre}${doc.paginas ? ` (${doc.paginas} páginas)` : ''}`,
    linea(t`Resumen`, doc.resumen),
    doc.datos.length > 0 && `Datos extraídos:\n${doc.datos.map((d) => `- ${d.titulo}: ${d.valor}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Junta lo que haya y lo recorta al tope del servidor; sin nada, no se manda. */
export function armarContexto(caso?: Caso | null, doc?: Documento | null) {
  const partes = [caso && contextoDeCaso(caso), doc && contextoDeDocumento(doc)].filter(Boolean);
  return partes.length ? partes.join('\n\n').slice(0, MAXIMOS_IA.contexto) : undefined;
}
