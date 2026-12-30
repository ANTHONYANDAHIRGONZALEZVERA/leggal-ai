import { Canvas, DashPathEffect, Group, Path } from '@shopify/react-native-skia';
import type { ComponentType } from 'react';

import { colors } from '@/theme';

import { DespuesDeTransicion } from './despues-de-transicion';

// Ilustraciones de "no hay nada aquí" (estado vacío): una carpeta abierta y
// vacía con una lupa (listas), un calendario con un reloj (Agenda) y hojas con
// "subir" (Docs). Dibujo de línea (sin imagen ni Lottie): unos
// pocos trazos vectoriales con el Skia que la app ya trae, así no pesa nada.
// Es estática: no gasta cuadros en un celular de gama baja.

const ANCHO = 220;
const ALTO = 170;
// Colores de Leggal: tinta, morado de la marca, morado claro y verde azulado.
// Fijos en los dos temas: el dibujo es una pegatina de papel blanco y en el
// tema oscuro se ve igual (con la tinta del tema, las líneas quedarían blancas
// sobre el papel).
const TINTA = '#17142E';
const ACENTO = '#4B2FE0';
const PAPEL = '#FFFFFF';

const sombra = 'M44 138 L170 138 Q166 146 150 147 Q100 152 52 146 Q44 144 44 138 Z';
const atras = 'M56 132 L68 66 Q69 60 75 60 L104 59 L113 68 L166 66 Q172 66 171 72 L164 132 Z';
const costuraAtras = 'M63 126 L73 72 L108 71 L116 78 L162 77 L157 126';
const vuelta = 'M120 80 C114 60 112 40 128 32 C146 24 156 44 142 48 C130 52 130 32 148 24 L156 21';
const hoja = 'M84 96 L90 76 L150 75 L146 98';
const renglones = 'M96 84 L138 83 M95 90 L128 89';
const adelante = 'M42 138 L60 98 Q62 94 67 94 L184 92 Q190 92 188 97 L170 138 Z';
const costuraAdelante = 'M52 132 L66 102 L178 100 L164 132 Z';
const mango = 'M163 18 L157 24';
const lente = 'M162 11 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0';
const brilloLente = 'M164 15 A9 9 0 0 0 178 6';
const reflejo = 'M166 9 Q168 5 172 5';

const linea = { style: 'stroke', color: TINTA, strokeCap: 'round', strokeJoin: 'round' } as const;

// Calendario (Agenda): hoja con su franja de arriba, cuadrícula punteada, un
// día marcado y un trazo que sube hasta un reloj.
const cal = {
  sombra: 'M50 142 L174 142 Q170 150 154 151 Q104 156 56 150 Q50 148 50 142 Z',
  hoja: 'M48 142 L56 62 Q57 56 63 56 L176 54 Q182 54 181 60 L174 142 Z',
  franja: 'M56 62 Q57 56 63 56 L176 54 Q182 54 181 60 L180 76 L54 78 Z',
  borde: 'M54 78 L180 76',
  cuadricula: 'M53 98 L178 96 M51 120 L176 118 M86 79 L83 141 M116 78 L114 141 M146 77 L145 141',
  dia: 'M123 107 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0',
  anillas: 'M80 48 L80 62 M116 47 L116 61 M152 46 L152 60',
  vuelta: 'M152 46 C150 30 160 20 170 26 C180 32 168 44 162 36 C158 30 162 22 168 20',
  reloj: 'M168 14 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0',
  brilloReloj: 'M170 19 A9 9 0 0 0 184 8',
  agujas: 'M177 9 L177 14 L181 16',
};

// Documentos (Docs): dos hojas, la de adelante con la esquina doblada, sus
// renglones y un trazo que sube hasta "subir" (flecha hacia arriba).
const doc = {
  sombra: 'M58 146 L160 146 Q156 154 140 155 Q100 159 64 154 Q58 152 58 146 Z',
  atras: 'M74 140 L66 70 L118 64 L126 132 Z',
  hoja: 'M84 146 L82 58 L134 56 L148 70 L150 146 Z',
  esquina: 'M134 56 L134 70 L148 70',
  costura: 'M90 140 L88 64 L130 62',
  renglones: 'M96 84 L138 83 M96 94 L138 93 M96 104 L126 103',
  firma: 'M96 118 L120 118',
  vuelta: 'M142 62 C150 42 140 30 150 24 C160 18 170 30 160 34 C152 37 154 24 164 20 L170 18',
  boton: 'M170 14 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0',
  brillo: 'M172 19 A10 10 0 0 0 188 8',
  flecha: 'M180 19 L180 9 M176 13 L180 9 L184 13',
};

function Documentos() {
  return (
    <>
      <Path path={doc.sombra} color={ACENTO} opacity={0.9} />
      <Path path={doc.atras} color={PAPEL} />
      <Path path={doc.atras} {...linea} strokeWidth={1.4} />
      <Path path={doc.hoja} color={PAPEL} />
      <Path path={doc.hoja} {...linea} strokeWidth={1.4} />
      <Path path={doc.esquina} color={colors.acentoClaro} opacity={0.22} />
      <Path path={doc.esquina} {...linea} strokeWidth={1.4} />
      <Path path={doc.costura} {...linea} strokeWidth={1}>
        <DashPathEffect intervals={[3, 3]} />
      </Path>
      <Path path={doc.renglones} {...linea} color={colors.verdeAzulado} strokeWidth={1.4} />
      <Path path={doc.firma} {...linea} strokeWidth={1} />
      <Path path={doc.vuelta} {...linea} strokeWidth={1.2} />
      <Path path={doc.boton} color={colors.acentoClaro} opacity={0.22} />
      <Path path={doc.brillo} {...linea} color={ACENTO} strokeWidth={2.2} />
      <Path path={doc.boton} {...linea} strokeWidth={1.4} />
      <Path path={doc.flecha} {...linea} strokeWidth={1.6} />
    </>
  );
}

function Carpeta() {
  return (
    <>
      <Path path={sombra} color={ACENTO} opacity={0.9} />
      <Path path={atras} color={PAPEL} />
      <Path path={atras} {...linea} strokeWidth={1.4} />
      <Path path={costuraAtras} {...linea} strokeWidth={1}>
        <DashPathEffect intervals={[3, 3]} />
      </Path>
      <Path path={vuelta} {...linea} strokeWidth={1.2} />
      <Path path={hoja} color={PAPEL} />
      <Path path={hoja} {...linea} strokeWidth={1.4} />
      <Path path={renglones} {...linea} color={colors.verdeAzulado} strokeWidth={1.4} />
      <Path path={adelante} color={PAPEL} />
      <Path path={adelante} {...linea} strokeWidth={1.4} />
      <Path path={costuraAdelante} {...linea} strokeWidth={1}>
        <DashPathEffect intervals={[3, 3]} />
      </Path>
      <Path path={mango} {...linea} strokeWidth={2.4} />
      <Path path={lente} color={colors.acentoClaro} opacity={0.22} />
      <Path path={brilloLente} {...linea} color={ACENTO} strokeWidth={2.2} />
      <Path path={lente} {...linea} strokeWidth={1.4} />
      <Path path={reflejo} {...linea} strokeWidth={1} />
    </>
  );
}

function Calendario() {
  return (
    <>
      <Path path={cal.sombra} color={ACENTO} opacity={0.9} />
      <Path path={cal.hoja} color={PAPEL} />
      <Path path={cal.franja} color={colors.acentoClaro} opacity={0.22} />
      <Path path={cal.hoja} {...linea} strokeWidth={1.4} />
      <Path path={cal.borde} {...linea} strokeWidth={1.4} />
      <Path path={cal.cuadricula} {...linea} strokeWidth={1}>
        <DashPathEffect intervals={[3, 3]} />
      </Path>
      <Path path={cal.dia} {...linea} color={colors.verdeAzulado} strokeWidth={1.6} />
      <Path path={cal.anillas} {...linea} strokeWidth={2.6} />
      <Path path={cal.vuelta} {...linea} strokeWidth={1.2} />
      <Path path={cal.reloj} color={colors.acentoClaro} opacity={0.22} />
      <Path path={cal.brilloReloj} {...linea} color={ACENTO} strokeWidth={2.2} />
      <Path path={cal.reloj} {...linea} strokeWidth={1.4} />
      <Path path={cal.agujas} {...linea} strokeWidth={1.4} />
    </>
  );
}

export type TemaIlustracion = 'carpeta' | 'agenda' | 'documentos';

const DIBUJOS: Record<TemaIlustracion, ComponentType> = { carpeta: Carpeta, agenda: Calendario, documentos: Documentos };

// androidWarmup: ver Icono (sin parpadeo al volver a la pestaña).
/** Con `ancho` se escala entera (el alto sale de la proporción). */
export function IlustracionVacia({ ancho = 240, tema = 'carpeta' }: { ancho?: number; tema?: TemaIlustracion }) {
  const escala = ancho / ANCHO;
  const alto = ALTO * escala;
  const Dibujo = DIBUJOS[tema];
  return (
    <DespuesDeTransicion style={{ width: ancho, height: alto }}>
      {(aparicion) => (
        <Canvas androidWarmup style={{ width: ancho, height: alto }}>
          {/* El fundido va dentro del dibujo (en Android, un Canvas con opacidad 0 puede quedar en blanco). */}
          <Group opacity={aparicion} transform={[{ scale: escala }]}>
            <Dibujo />
          </Group>
        </Canvas>
      )}
    </DespuesDeTransicion>
  );
}
