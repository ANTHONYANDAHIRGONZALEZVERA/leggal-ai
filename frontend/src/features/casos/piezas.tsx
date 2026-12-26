import { t } from '@lingui/core/macro';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { colors, fontFamily, gradients } from '@/theme';
import { iniciales } from '@/utils/texto';

import type { CasoResumen, EstadoCaso } from './contrato';
import { textoPlazo, tituloEstado, tituloMateria, TONOS_ESTADO } from './esquemas';

export function EtiquetaEstado({ estado, sobreOscuro }: { estado: EstadoCaso; sobreOscuro?: boolean }) {
  const tono = TONOS_ESTADO[estado];
  return (
    <Texto
      variante="nota"
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: 10,
        paddingVertical: 3,
        borderRadius: 999,
        overflow: 'hidden',
        fontFamily: fontFamily.bold,
        fontSize: 11,
        color: sobreOscuro ? colors.sobreOscuro : tono.texto,
        backgroundColor: sobreOscuro ? 'rgba(255,255,255,0.16)' : tono.fondo,
      }}>
      {tituloEstado(estado)}
    </Texto>
  );
}

/** Círculo con iniciales (responsable). */
export function Iniciales({ nombre, tamano = 26 }: { nombre: string; tamano?: number }) {
  return (
    <View
      style={{
        width: tamano,
        height: tamano,
        borderRadius: tamano / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundImage: gradients.logo,
      }}>
      <Texto variante="nota" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.bold, fontSize: tamano * 0.4 }}>
        {iniciales(nombre)}
      </Texto>
    </View>
  );
}

/** Tarjeta de un caso en las listas (Casos y la ficha del cliente). Sin sombras ni animaciones por fila. */
export function TarjetaCaso({ caso, sinCliente }: { caso: CasoResumen; sinCliente?: boolean }) {
  const plazo = caso.proximoPlazo && `${caso.proximoPlazo.titulo} · ${textoPlazo(caso.proximoPlazo.fecha)}`;
  const etiqueta = [
    t`Caso ${caso.numero}, ${tituloMateria(caso.materia)}`,
    caso.titulo,
    tituloEstado(caso.estado),
    !sinCliente && caso.cliente && t`Cliente: ${caso.cliente.nombre}`,
    t`Responsable: ${caso.responsable.nombre}`,
    plazo,
  ]
    .filter(Boolean)
    .join('. ');
  return (
    <Presionable
      accessibilityLabel={etiqueta}
      onPress={() => router.push({ pathname: '/caso/[id]', params: { id: caso.id } })}
      style={{ gap: 8, padding: 14, borderRadius: 18, borderCurve: 'continuous', backgroundColor: colors.superficie }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Texto variante="nota" style={{ flex: 1, fontFamily: fontFamily.bold }}>
          {t`N.º`}{' '}{caso.numero} · {tituloMateria(caso.materia)}
        </Texto>
        <EtiquetaEstado estado={caso.estado} />
      </View>
      <Texto variante="cuerpo" numberOfLines={2} style={{ fontFamily: fontFamily.extrabold, fontSize: 16 }}>
        {caso.titulo}
      </Texto>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Iniciales nombre={caso.responsable.nombre} />
        <Texto variante="nota" numberOfLines={1} style={{ flex: 1 }}>
          {sinCliente ? caso.responsable.nombre : (caso.cliente?.nombre ?? t`Sin cliente`)}
        </Texto>
      </View>
      {plazo && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icono nombre="reloj" tamano={13} color={colors.tonos.rosa.color} />
          <Texto variante="nota" numberOfLines={1} style={{ flex: 1, color: colors.tonos.rosa.color, fontFamily: fontFamily.bold }}>
            {plazo}
          </Texto>
        </View>
      )}
    </Presionable>
  );
}

/** Botón flotante "Nuevo …" (60 px, esquinas de 20, degradado), abajo a la derecha. */
export function BotonFlotante({ etiqueta, onPress }: { etiqueta: string; onPress: () => void }) {
  return (
    <Presionable
      accessibilityLabel={etiqueta}
      onPress={onPress}
      style={{
        position: 'absolute',
        right: 20,
        bottom: 20,
        width: 60,
        height: 60,
        borderRadius: 20,
        borderCurve: 'continuous',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundImage: gradients.botonMorado,
        boxShadow: '0 16px 30px -14px rgba(75,47,224,0.7)',
      }}>
      <Icono nombre="mas" tamano={24} color={colors.sobreOscuro} />
    </Presionable>
  );
}
