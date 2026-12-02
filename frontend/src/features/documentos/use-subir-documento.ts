import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';

import { avisarFallo } from '@/features/administracion/use-acciones';
import { avisar } from '@/services/avisos';

import { subirDocumento, type ArchivoElegido } from './api';
import { MIME_PERMITIDOS, problemaArchivo } from './esquemas';

/**
 * "Subir documento": abre el selector de archivos del teléfono y lo sube.
 * Si `casoId` viene (desde un caso), va a ese caso; si no, primero pregunta a
 * qué caso (`archivoSinCaso` queda esperando a `elegirCaso`).
 */
export function useSubirDocumento({ casoId }: { casoId?: string } = {}) {
  const cliente = useQueryClient();
  const [archivoSinCaso, setArchivoSinCaso] = useState<ArchivoElegido | null>(null);
  const subir = useMutation({
    mutationFn: ({ archivo, caso }: { archivo: ArchivoElegido; caso: string | null }) => subirDocumento(archivo, caso),
    onSuccess: (doc) => {
      void cliente.invalidateQueries({ queryKey: ['documentos'] });
      // La trazabilidad del caso suma "Se agregó …".
      void cliente.invalidateQueries({ queryKey: ['casos'] });
      avisar(`"${doc.nombre}" se subió`, 'exito');
    },
    onError: avisarFallo,
  });

  async function elegir() {
    const r = await DocumentPicker.getDocumentAsync({ type: MIME_PERMITIDOS, copyToCacheDirectory: true, multiple: false });
    if (r.canceled || !r.assets[0]) return;
    const archivo = r.assets[0];
    const problema = problemaArchivo(archivo.name, archivo.size);
    if (problema) {
      avisar(problema, 'error');
      return;
    }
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
