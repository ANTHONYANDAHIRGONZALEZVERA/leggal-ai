import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { BotonCircular } from '@/components/boton-circular';
import { BotonVolver } from '@/components/boton-volver';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { TarjetaCaso } from '@/features/casos/piezas';
import { CLAVES_CLIENTES, consultarCliente } from '@/features/clientes/api';
import type { Cliente } from '@/features/clientes/contrato';
import { numeroWhatsApp } from '@/features/clientes/esquemas';
import { CuadroIniciales } from '@/features/clientes/piezas';
import { avisar } from '@/services/avisos';
import { colors, fontFamily, gradients, spacing } from '@/theme';

type Pestana = 'casos' | 'documentos' | 'contactos';
const PESTANAS = [
  { valor: 'casos', get titulo() { return t`Casos`; } },
  { valor: 'documentos', get titulo() { return t`Documentos`; } },
  { valor: 'contactos', get titulo() { return t`Contactos`; } },
] as const;

const volver = () => (router.canGoBack() ? router.back() : router.replace('/clientes'));

/** Abre otra app (teléfono, correo, WhatsApp, mapas). Si no hay ninguna que lo abra, avisa. */
async function abrir(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    avisar(t`No encontramos una app para abrirlo`, 'error');
  }
}

// "Ficha del cliente" (diseño ClienteFicha): cabecera oscura, acciones
// rápidas (llamar, correo, WhatsApp y mapa con las apps del teléfono) y sus
// casos, documentos y contactos.
export default function FichaCliente() {
  const { top, bottom } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [pestana, setPestana] = useState<Pestana>('casos');
  const puedeEditar = usePuedeEditar('clientes');
  const puedeCrearCaso = usePuedeEditar('casos');
  const consulta = useQuery({ queryKey: CLAVES_CLIENTES.uno(id), queryFn: () => consultarCliente(id) });
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;
  const cliente = consulta.data;

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>
        <BotonVolver respaldo="/clientes" />
        <View style={{ flex: 1 }} />
        {puedeEditar && cliente && (
          <BotonCircular
            icono="lapiz"
            accessibilityLabel={t`Editar cliente`}
            onPress={() => router.push({ pathname: '/cliente/editar/[id]', params: { id: cliente.id } })}
          />
        )}
      </View>

      {!cliente ? (
        <Texto variante="nota" style={{ padding: spacing.lg }}>
          {t`Cargando…`}
        </Texto>
      ) : (
        <ScrollView contentContainerStyle={{ gap: 14, paddingHorizontal: spacing.md, paddingBottom: bottom + spacing.xl }}>
          <Cabecera cliente={cliente} />
          <AccionesRapidas cliente={cliente} />
          <SelectorPestanas
            opciones={PESTANAS}
            valor={pestana}
            onCambiar={setPestana}
            accessibilityLabel={t`Secciones del cliente`}
          />

          {pestana === 'casos' && (
            <View style={{ gap: 10 }}>
              {cliente.casos.length === 0 && (
                <Texto variante="nota" style={{ textAlign: 'center', paddingVertical: spacing.md }}>
                  {t`Este cliente aún no tiene casos.`}
                </Texto>
              )}
              {cliente.casos.map((c) => (
                <TarjetaCaso key={c.id} caso={c} sinCliente />
              ))}
              {cliente.casos.length > 0 && (
                <Boton
                  titulo={t`Ver mapa del cliente`}
                  variante="blanco"
                  icono="red"
                  iconoAlInicio
                  onPress={() => router.push({ pathname: '/grafo', params: { tipo: 'cliente', id: cliente.id } })}
                />
              )}
              {puedeCrearCaso && (
                <Boton
                  titulo={t`Nuevo caso para este cliente`}
                  variante="blanco"
                  icono="mas"
                  iconoAlInicio
                  onPress={() => router.push({ pathname: '/caso/nuevo', params: { clienteId: cliente.id } })}
                />
              )}
            </View>
          )}
          {pestana === 'documentos' && (
            <View
              style={{ alignItems: 'center', gap: 6, padding: spacing.lg, borderRadius: 18, backgroundColor: colors.superficie }}>
              <Icono nombre="documento" tamano={26} color={colors.acento} />
              <Texto variante="nota" style={{ textAlign: 'center' }}>
                {t`Los documentos del cliente llegan con la biblioteca de Docs.`}
              </Texto>
            </View>
          )}
          {pestana === 'contactos' && <Contactos cliente={cliente} />}
        </ScrollView>
      )}
    </View>
  );
}

function Cabecera({ cliente }: { cliente: Cliente }) {
  const tipo = cliente.tipo === 'empresa' ? t`Empresa` : t`Persona natural`;
  return (
    <View
      style={{
        gap: 12,
        padding: 18,
        borderRadius: 24,
        borderCurve: 'continuous',
        backgroundColor: colors.inverso,
        backgroundImage: gradients.fondoOscuro,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <CuadroIniciales nombre={cliente.nombre} tamano={52} />
        <View style={{ flex: 1 }}>
          <Texto variante="nota" style={{ color: colors.splash.texto }}>
            {tipo}{' '}{t`· Cliente desde`}{' '}{new Date(cliente.creadoEn).getFullYear()}
          </Texto>
          <Texto
            variante="titulo"
            accessibilityRole="header"
            numberOfLines={2}
            style={{ color: colors.sobreOscuro, fontSize: 22 }}>
            {cliente.nombre}
          </Texto>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Dato titulo={cliente.tipo === 'empresa' ? 'RUC' : t`Cédula`} valor={cliente.identificacion} />
        <Dato titulo={t`Responsable`} valor={cliente.responsable?.nombre ?? t`Sin asignar`} />
      </View>
    </View>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <View style={{ flex: 1, gap: 2, padding: 10, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)' }}>
      <Texto variante="nota" style={{ color: colors.splash.tenue, fontSize: 11 }}>
        {titulo}
      </Texto>
      <Texto variante="nota" selectable numberOfLines={1} style={{ color: colors.sobreOscuro, fontFamily: fontFamily.bold }}>
        {valor}
      </Texto>
    </View>
  );
}

function AccionesRapidas({ cliente }: { cliente: Cliente }) {
  const { telefono, correo, direccion } = cliente;
  const acciones: { icono: NombreIcono; titulo: string; falta: string; url: string | null }[] = [
    { icono: 'telefono', titulo: t`Llamar`, falta: t`teléfono`, url: telefono && `tel:${telefono.replace(/[^\d+]/g, '')}` },
    { icono: 'sobre', titulo: t`Correo`, falta: 'correo', url: correo && `mailto:${correo}` },
    { icono: 'mensaje', titulo: t`WhatsApp`, falta: t`teléfono`, url: telefono && `https://wa.me/${numeroWhatsApp(telefono)}` },
    {
      icono: 'ubicacion',
      titulo: t`Mapa`,
      falta: t`dirección`,
      url: direccion && `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`,
    },
  ];
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {acciones.map((a) => (
        <Presionable
          key={a.titulo}
          accessibilityLabel={a.url ? a.titulo : t`${a.titulo}: falta ${a.falta}`}
          onPress={() => (a.url ? void abrir(a.url) : avisar(t`Este cliente no tiene ${a.falta}`))}
          style={{ flex: 1, paddingVertical: 12, borderRadius: 16, backgroundColor: colors.superficie }}>
          {/* Sin el dato se ve apagado (Presionable maneja su propia opacidad: va adentro). */}
          <View style={{ alignItems: 'center', gap: 6, opacity: a.url ? 1 : 0.5 }}>
            <Icono nombre={a.icono} tamano={18} color={colors.acento} />
            <Texto variante="nota" style={{ fontSize: 11, fontFamily: fontFamily.bold, color: colors.etiqueta }}>
              {a.titulo}
            </Texto>
          </View>
        </Presionable>
      ))}
    </View>
  );
}

function Contactos({ cliente }: { cliente: Cliente }) {
  const filas: [string, string | null][] = [
    [t`Contacto principal`, cliente.contactoPrincipal],
    [t`Correo`, cliente.correo],
    [t`Teléfono`, cliente.telefono],
    [t`Dirección`, cliente.direccion],
    [t`Notas`, cliente.notas],
  ];
  const visibles = filas.filter(([, v]) => v);
  return (
    <View style={{ padding: 14, gap: 12, borderRadius: 18, backgroundColor: colors.superficie }}>
      {visibles.length === 0 && <Texto variante="nota">{t`Sin datos de contacto todavía.`}</Texto>}
      {visibles.map(([titulo, valor]) => (
        <View key={titulo} style={{ gap: 2 }}>
          <Texto variante="nota">{titulo}</Texto>
          <Texto variante="cuerpo" selectable style={{ fontSize: 14 }}>
            {valor}
          </Texto>
        </View>
      ))}
    </View>
  );
}
