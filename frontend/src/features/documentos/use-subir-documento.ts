import { t } from '@lingui/core/macro';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';

import { avisarFallo } from '@/features/administracion/use-acciones';
import { avisar } from '@/services/avisos';

import { subirDocumento, type ArchivoElegido } from './api';
import type { Documento } from './contrato';
import { MIME_PERMITIDOS, problemaArchivo } from './esquemas';

/**
 * Abre el selector de archivos del teléfono y devuelve los que se pueden subir.
 * Los que no (tipo o tamaño) se descartan con un aviso, antes de gastar datos.
 */
export async function elegirArchivos({ varios = false }: { varios?: boolean } = {}): Promise<ArchivoElegido[]> {
  const r = await DocumentPicker.getDocumentAsync({ type: MIME_PERMITIDOS, copyToCacheDirectory: true, multiple: varios });
  if (r.canceled) return [];
  const validos: ArchivoElegido[] = [];
  let problema: string | null = null;
  for (const archivo of r.assets) {
    const motivo = problemaArchivo(archivo.name, archivo.size);
    if (motivo) problema = varios ? t`"${archivo.name}": ${motivo}` : motivo;
    else validos.push(archivo);
  }
  if (problema) avisar(problema, 'error');
  return validos;
}

/**
 * "Subir documento": abre el selector de archivos del teléfono y lo sube.
 * Si `casoId` viene (desde un caso), va a ese caso; con `null` se sube sin
 * caso y sin preguntar (Analizar del asistente: se vincula al aprobarlo). Si
 * no viene, primero pregunta a qué caso (`archivoSinCaso` queda esperando a
 * `elegirCaso`). `alSubir` recibe el documento ya registrado.
 */
export function useSubirDocumento({
  casoId,
  alSubir,
}: { casoId?: string | null; alSubir?: (documento: Documento) => void } = {}) {
  const cliente = useQueryClient();
  const [archivoSinCaso, setArchivoSinCaso] = useState<ArchivoElegido | null>(null);
  const subir = useMutation({
    mutationFn: ({ archivo, caso }: { archivo: ArchivoElegido; caso: string | null }) => subirDocumento(archivo, caso),
    onSuccess: (doc) => {
      void cliente.invalidateQueries({ queryKey: ['documentos'] });
      // La trazabilidad del caso suma "Se agregó …".
      void cliente.invalidateQueries({ queryKey: ['casos'] });
      if (alSubir) alSubir(doc);
      else avisar(t`"${doc.nombre}" se subió`, 'exito');
    },
    onError: avisarFallo,
  });

  async function elegir() {
    const [archivo] = await elegirArchivos();
    if (!archivo) return;
    if (casoId !== undefined) subir.mutate({ archivo, caso: casoId });
    else setArchivoSinCaso(archivo);
  }

  return {
    elegir,
    subiendo: subir.isPending,
    archivoSinCaso,
    elegirCaso: (caso: string | null) => {
      if (archivoSinCaso) subir.mutate({ archivo: archivoSinCaso, caso });
      setArchivoSinCaso(null);
    },
    cancelar: () => setArchivoSinCaso(null),
  };
}
