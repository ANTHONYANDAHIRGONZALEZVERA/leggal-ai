import { Canvas, DashPathEffect, Group, Path } from '@shopify/react-native-skia';

import { colors } from '@/theme';

import { DespuesDeTransicion } from './despues-de-transicion';

// Ilustraciones de "no hay nada aquí" (estado vacío): una carpeta abierta y
// vacía con una lupa (listas) y un calendario con un reloj (Agenda). Dibujo de línea (sin imagen ni Lottie): unos
// pocos trazos vectoriales con el Skia que la app ya trae, así no pesa nada.
// Es estática: no gasta cuadros en un celular de gama baja.

const ANCHO = 220;
const ALTO = 170;
// Colores de Leggal: tinta, morado de la marca, morado claro y verde azulado.
const TINTA = colors.texto;
const ACENTO = colors.acento;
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

export type TemaIlustracion = 'carpeta' | 'agenda';

/** Con `ancho` se escala entera (el alto sale de la proporción). */
export function IlustracionVacia({ ancho = 240, tema = 'carpeta' }: { ancho?: number; tema?: TemaIlustracion }) {
  const escala = ancho / ANCHO;
  const alto = ALTO * escala;
  return (
    <DespuesDeTransicion style={{ width: ancho, height: alto }}>
      {(aparicion) => (
        <Canvas style={{ width: ancho, height: alto }}>
          {/* El fundido va dentro del dibujo (en Android, un Canvas con opacidad 0 puede quedar en blanco). */}
          <Group opacity={aparicion} transform={[{ scale: escala }]}>
            {tema === 'agenda' ? <Calendario /> : <Carpeta />}
          </Group>
        </Canvas>
      )}
    </DespuesDeTransicion>
  );
}
