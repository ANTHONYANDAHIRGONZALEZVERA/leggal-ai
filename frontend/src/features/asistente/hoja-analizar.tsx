import { t } from '@lingui/core/macro';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';

import { HojaInferior } from '@/components/hoja-inferior';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { AvisoIaDocumentos } from '@/features/cuenta/aviso-ia-documentos';
import { useIaConDocumentos } from '@/features/cuenta/use-ia-con-documentos';
import { analizarDocumento } from '@/features/documentos/api';
import { useSubirDocumento } from '@/features/documentos/use-subir-documento';
import { colors, fontFamily } from '@/theme';

import { Generando } from './piezas';

// "Analizar un documento" (herramienta y clip del chat): una hoja encima del
// chat para elegir cómo, sin cambiar de pantalla.
// - Subir un archivo (PDF, Word o foto): va por el módulo Documentos (subida
//   en 3 pasos, sin caso, y POST /documents/:id/analyze) y abre el documento
//   con lo extraído para corregirlo, aprobarlo y vincularlo a un caso. El
//   servidor saca el texto del archivo: en el teléfono funciona mal con fotos
//   y escaneos.
//   Exige "IA con mis documentos" (Privacidad).
// - Pegar o escribir el texto: la persona entrega ese texto a mano, así que no
//   depende de ese permiso. Abre la pantalla Analizar (/ia/analizar-documento).
export function HojaAnalizar({ visible, onCerrar }: { visible: boolean; onCerrar: () => void }) {
  const puedeSubir = usePuedeEditar('documentos');
  const permisoIa = useIaConDocumentos();
  // Si el análisis falla igual se abre el documento: ahí está "Analizar con IA".
  const analizar = useMutation({
    mutationFn: (id: string) => analizarDocumento(id),
    onError: (e) => avisarFallo(e),
    onSettled: (_d, _e, id) => {
      onCerrar();
      router.push({ pathname: '/documento/[id]', params: { id } });
    },
  });
  const subir = useSubirDocumento({ casoId: null, alSubir: (doc) => analizar.mutate(doc.id) });
  const ocupado = subir.subiendo || analizar.isPending;

  return (
    // Mientras sube o analiza no se cierra: el resultado abre el documento.
    <HojaInferior visible={visible} onCerrar={ocupado ? () => {} : onCerrar} titulo={t`Analizar un documento`}>
      {ocupado ? (
        <View style={{ gap: 10, padding: 16, borderRadius: 20, backgroundColor: colors.superficie }}>
          <Generando texto={subir.subiendo ? t`Subiendo el archivo…` : t`Analizando…`} />
        </View>
      ) : (
        <>
          <Texto variante="nota">
            {t`La IA lee el documento y te muestra el resumen, las partes, las fechas clave y los riesgos.`}
          </Texto>
          <Opcion
            icono="documento"
            titulo={t`Subir un archivo`}
            detalle={
              puedeSubir
                ? t`PDF, Word o foto, hasta 20 MB. Queda guardado en Docs para revisarlo y vincularlo a un caso.`
                : t`Tu rol no puede subir documentos. Pide permiso a un administrador o pega el texto.`
            }
            deshabilitada={!puedeSubir || !permisoIa.permitido}
            onPress={() => void subir.elegir()}
          />
          {puedeSubir && <AvisoIaDocumentos permiso={permisoIa} alSalir={onCerrar} />}
          <Opcion
            icono="lapiz"
            titulo={t`Pegar o escribir el texto`}
            detalle={t`Para un fragmento o un texto que ya tienes copiado. No se guarda.`}
            onPress={() => {
              onCerrar();
              router.push('/analizar');
            }}
          />
        </>
      )}
    </HojaInferior>
  );
}

function Opcion({
  icono,
  titulo,
  detalle,
  deshabilitada,
  onPress,
}: {
  icono: NombreIcono;
  titulo: string;
  detalle: string;
  deshabilitada?: boolean;
  onPress: () => void;
}) {
  return (
    <Presionable
      accessibilityRole="button"
      accessibilityLabel={titulo}
      accessibilityHint={detalle}
      disabled={deshabilitada}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 16,
        borderRadius: 20,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: colors.borde,
        backgroundColor: colors.superficie,
        opacity: deshabilitada ? 0.55 : 1,
      }}>
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.tonos.violeta.fondo,
        }}>
        <Icono nombre={icono} tamano={22} color={colors.acento} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Texto variante="cuerpo" style={{ fontFamily: fontFamily.extrabold, fontSize: 16 }}>
          {titulo}
        </Texto>
        <Texto variante="nota">{detalle}</Texto>
      </View>
      <View style={{ transform: [{ rotate: '-90deg' }] }}>
        <Icono nombre="abajo" tamano={16} color={colors.textoSecundario} />
      </View>
    </Presionable>
  );
}
