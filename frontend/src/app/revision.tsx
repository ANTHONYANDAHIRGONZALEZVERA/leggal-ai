import { t } from '@lingui/core/macro';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { CampoTexto } from '@/components/campo-texto';
import { HojaInferior } from '@/components/hoja-inferior';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { EncabezadoAdmin } from '@/features/administracion/piezas';
import { haceCuanto } from '@/features/administracion/solicitudes';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { CLAVES_REVISION, consultarRevisiones, decidirRevision } from '@/features/revision/api';
import {
  MAXIMOS_REVISION,
  type DecisionRevision,
  type EstadoRevision,
  type RevisionIa,
  type VistaRevision,
} from '@/features/revision/contrato';
import { selloDe, textoCaso, textoFuente, textoPendientesRevision, TIPOS, VISTAS } from '@/features/revision/reglas';
import { ErrorApi } from '@/services/api/errores';
import { avisar } from '@/services/avisos';
import { colors, fontFamily, gradients, spacing } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/mas'));

const AVISO_DECISION: Record<EstadoRevision, string> = {
  get pendiente() { return t`Listo`; },
  get aprobada() { return t`Escrito aprobado`; },
  get corregida() { return t`Corrección guardada`; },
  get rechazada() { return t`Escrito rechazado`; },
};

/** Lo que se está decidiendo en una hoja: corregir el texto o contar por qué se rechaza. */
type Hoja = { revision: RevisionIa; accion: 'corregir' | 'rechazar' };

// "Validación de la IA" (diseño BandejaRevision): lo que produjo la IA y
// espera a un abogado. Los escritos se aprueban, corrigen o rechazan aquí;
// los datos de un documento se revisan en su pantalla (ya tiene ese flujo).
// La IA asiste; la decisión es del profesional (regla 1 de permisos).
export default function Revision() {
  const { top, bottom } = useSafeAreaInsets();
  const [vista, setVista] = useState<VistaRevision>('pendientes');
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const puedeDecidir = usePuedeEditar('aprobar_ia');
  const cliente = useQueryClient();

  const consulta = useQuery({ queryKey: CLAVES_REVISION.vista(vista), queryFn: () => consultarRevisiones(vista) });
  const decidir = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: DecisionRevision }) => decidirRevision(id, decision),
    onSuccess: (r) => {
      setHoja(null);
      avisar(AVISO_DECISION[r.estado], 'exito');
    },
    onError: (error) => {
      avisarFallo(error);
      // Otro abogado se adelantó: la lista que se ve ya no es la real.
      if (error instanceof ErrorApi && error.codigo === 'YA_REVISADA') setHoja(null);
    },
    // Cambian las tres pestañas y el contador.
    onSettled: () => void cliente.invalidateQueries({ queryKey: CLAVES_REVISION.todas }),
  });

  // Solo tapa la pantalla si no llegó nada (sin red, sin permiso o error).
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;

  const datos = consulta.data;
  const ocupadaId = decidir.isPending ? decidir.variables.id : null;

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <EncabezadoAdmin
        texto={t`Validación`}
        destacado={t`de la IA`}
        subtitulo={datos ? textoPendientesRevision(datos.pendientes) : t`Cargando…`}
        respaldo="/mas"
      />
      <View style={{ gap: 12, paddingHorizontal: spacing.md, paddingBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icono nombre="escudo" tamano={16} color={colors.acento} />
          <Texto variante="nota" style={{ flex: 1 }}>
            {t`La IA asiste; la decisión final es del profesional responsable.`}
          </Texto>
        </View>
        <SelectorPestanas opciones={VISTAS} valor={vista} onCambiar={setVista} accessibilityLabel={t`Qué revisiones ver`} />
      </View>

      <FlatList
        data={datos?.revisiones ?? []}
        keyExtractor={(r) => r.id}
        extraData={[ocupadaId, puedeDecidir]}
        contentContainerStyle={{ gap: 10, paddingHorizontal: spacing.md, paddingBottom: bottom + spacing.xl }}
        renderItem={({ item }) => (
          <TarjetaRevision
            revision={item}
            puedeDecidir={puedeDecidir}
            ocupada={ocupadaId === item.id}
            onAprobar={() => decidir.mutate({ id: item.id, decision: { decision: 'aprobar' } })}
            onCorregir={() => setHoja({ revision: item, accion: 'corregir' })}
            onRechazar={() => setHoja({ revision: item, accion: 'rechazar' })}
          />
        )}
        ListEmptyComponent={
          <Texto variante="subtitulo" style={{ textAlign: 'center', paddingTop: spacing.lg }}>
            {datos ? t`No hay elementos en esta vista.` : t`Cargando…`}
          </Texto>
        }
      />

      <HojaDecision
        hoja={hoja}
        enviando={decidir.isPending}
        onCerrar={() => setHoja(null)}
        onEnviar={(decision) => hoja && decidir.mutate({ id: hoja.revision.id, decision })}
      />
    </View>
  );
}

type TarjetaProps = {
  revision: RevisionIa;
  puedeDecidir: boolean;
  ocupada: boolean;
  onAprobar: () => void;
  onCorregir: () => void;
  onRechazar: () => void;
};

function TarjetaRevision({ revision, puedeDecidir, ocupada, onAprobar, onCorregir, onRechazar }: TarjetaProps) {
  const tipo = TIPOS[revision.tipo];
  const sello = selloDe(revision);
  const abrirDocumento = () =>
    revision.documentoId && router.push({ pathname: '/documento/[id]', params: { id: revision.documentoId } });

  return (
    <View
      style={{
        gap: 10,
        padding: 14,
        borderRadius: 20,
        borderCurve: 'continuous',
        backgroundColor: colors.superficie,
        boxShadow: '0 12px 30px -22px rgba(60,40,140,0.6)',
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ height: 26, paddingHorizontal: 10, borderRadius: 13, justifyContent: 'center', backgroundColor: tipo.fondo }}>
          <Texto variante="nota" style={{ color: tipo.texto, fontFamily: fontFamily.extrabold, fontSize: 12 }}>
            {tipo.titulo}
          </Texto>
        </View>
        <Texto variante="nota" numberOfLines={1} style={{ flex: 1, fontFamily: fontFamily.bold }}>
          {textoCaso(revision)}
        </Texto>
        <Texto variante="nota">{haceCuanto(revision.enviadoEn)}</Texto>
      </View>

      <Texto variante="cuerpo" numberOfLines={5} style={{ fontSize: 14, lineHeight: 21 }}>
        {revision.texto || t`Sin resumen.`}
      </Texto>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icono nombre={revision.tipo === 'documento' ? 'documento' : 'lapiz'} tamano={13} color={colors.etiqueta} />
        <Texto variante="nota" numberOfLines={1} style={{ flex: 1 }}>
          {textoFuente(revision)} · {revision.enviadoPor.nombre}
        </Texto>
      </View>

      {sello ? (
        <View style={{ gap: 6 }}>
          <Texto
            variante="botonPequeno"
            accessibilityLiveRegion="polite"
            style={{
              height: 44,
              lineHeight: 44,
              borderRadius: 14,
              overflow: 'hidden',
              textAlign: 'center',
              fontSize: 13,
              backgroundColor: sello.fondo,
              color: sello.color,
            }}>
            {sello.texto}
          </Texto>
          {revision.motivo && <Texto variante="nota">{t`Motivo: ${revision.motivo}`}</Texto>}
        </View>
      ) : revision.tipo === 'documento' ? (
        <BotonAccion
          titulo={puedeDecidir ? t`Revisar datos` : t`Ver documento`}
          icono="flecha"
          etiqueta={`${puedeDecidir ? t`Revisar los datos de` : t`Ver`} ${revision.titulo}`}
          fondo={colors.inverso}
          color={colors.sobreOscuro}
          onPress={abrirDocumento}
        />
      ) : puedeDecidir ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <BotonAccion titulo={t`Rechazar`} icono="cerrar" etiqueta={t`Rechazar ${revision.titulo}`} fondo={colors.tonos.rosa.fondo} color={colors.tonos.rosa.fuerte} deshabilitado={ocupada} onPress={onRechazar} />
          <BotonAccion titulo={t`Corregir`} icono="lapiz" etiqueta={t`Corregir ${revision.titulo}`} fondo={colors.tonos.violeta.fondo} color={colors.tonos.violeta.fuerte} deshabilitado={ocupada} onPress={onCorregir} />
          <BotonAccion
            titulo={ocupada ? t`Aprobando…` : t`Aprobar`}
            icono="check"
            etiqueta={t`Aprobar ${revision.titulo}`}
            fondo={colors.verdeAzuladoOscuro}
            color={colors.sobreOscuro}
            deshabilitado={ocupada}
            onPress={onAprobar}
          />
        </View>
      ) : (
        <Texto variante="nota" style={{ color: colors.etiqueta }}>
          {t`Tu rol puede ver esta bandeja, pero no aprobar.`}
        </Texto>
      )}
    </View>
  );
}

type BotonAccionProps = {
  titulo: string;
  icono: NombreIcono;
  etiqueta: string;
  fondo: string;
  color: string;
  deshabilitado?: boolean;
  onPress: () => void;
};

function BotonAccion({ titulo, icono, etiqueta, fondo, color, deshabilitado, onPress }: BotonAccionProps) {
  return (
    <Presionable
      accessibilityLabel={etiqueta}
      disabled={deshabilitado}
      onPress={onPress}
      style={{ flex: 1, height: 44, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: fondo }}>
      <Icono nombre={icono} tamano={14} color={color} />
      <Texto variante="botonPequeno" style={{ color, fontSize: 13 }}>
        {titulo}
      </Texto>
    </Presionable>
  );
}

type HojaProps = {
  hoja: Hoja | null;
  enviando: boolean;
  onCerrar: () => void;
  onEnviar: (decision: DecisionRevision) => void;
};

/** Corregir (el texto completo, editable) o rechazar (con el motivo), encima de la bandeja. */
function HojaDecision({ hoja, enviando, onCerrar, onEnviar }: HojaProps) {
  const corregir = hoja?.accion === 'corregir';
  return (
    <HojaInferior visible={hoja !== null} onCerrar={onCerrar} titulo={corregir ? t`Corregir el escrito` : t`Rechazar el escrito`}>
      {/* La key reinicia el campo con el texto de cada revisión. */}
      {hoja && <FormularioDecision key={`${hoja.revision.id}-${hoja.accion}`} hoja={hoja} enviando={enviando} onEnviar={onEnviar} />}
    </HojaInferior>
  );
}

function FormularioDecision({ hoja, enviando, onEnviar }: { hoja: Hoja; enviando: boolean; onEnviar: HojaProps['onEnviar'] }) {
  const corregir = hoja.accion === 'corregir';
  const [texto, setTexto] = useState(corregir ? hoja.revision.texto : '');
  const listo = corregir ? texto.trim().length > 0 && texto !== hoja.revision.texto : texto.trim().length > 0;
  return (
    <View style={{ gap: 12 }}>
      <CampoTexto
        etiqueta={corregir ? t`Texto corregido` : t`¿Por qué lo rechazas?`}
        value={texto}
        onChangeText={setTexto}
        multiline
        maxLength={corregir ? MAXIMOS_REVISION.texto : MAXIMOS_REVISION.motivo}
        placeholder={corregir ? undefined : t`Por ejemplo: cita una norma derogada`}
      />
      <Texto variante="nota">
        {corregir
          ? t`Quedará como corregido por ti. Completa los datos entre corchetes antes de usarlo.`
          : t`Quien lo envió verá el motivo.`}
      </Texto>
      <Boton
        titulo={corregir ? t`Guardar corrección` : t`Rechazar`}
        variante={corregir ? 'morado' : 'peligro'}
        cargando={enviando}
        deshabilitado={!listo}
        onPress={() => onEnviar(corregir ? { decision: 'corregir', texto } : { decision: 'rechazar', motivo: texto.trim() })}
      />
    </View>
  );
}
