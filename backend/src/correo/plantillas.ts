// Plantillas de los correos con código (B29). Cada una trae texto plano y
// HTML: hay clientes de correo que solo muestran el texto.
//
// Reglas para todas:
// - Sin enlaces que inicien sesión o cambien algo: solo el código. Un enlace
//   se puede reenviar o abrir por error; el código hay que escribirlo en la app.
// - Lo que escribió la persona (su nombre) se escapa: no puede meter HTML.
// - Dicen cuánto vale el código y qué hacer si no fue uno.

export interface CorreoArmado {
  asunto: string;
  texto: string;
  html: string;
}

/** Minutos que vale un código (plan B27). Se muestra en los correos. */
export const MINUTOS_VIGENCIA = 10;

const COLORES = {
  fondo: '#F4F2FB',
  tarjeta: '#FFFFFF',
  texto: '#16141F',
  suave: '#5E5A70',
  acento: '#6B4EFF',
  cajaCodigo: '#F0ECFF',
};

export function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** "123456" → "123 456": más fácil de leer y de copiar. */
const separado = (codigo: string) => `${codigo.slice(0, 3)} ${codigo.slice(3)}`;

/** Primer nombre para el saludo ("Andrea Ruiz Mora" → "Andrea"). */
const primerNombre = (nombre: string | null) =>
  nombre?.trim().split(/\s+/)[0] ?? '';

interface Contenido {
  asunto: string;
  saludo: string;
  intro: string;
  codigo: string;
  cierre: string;
}

function armar({
  asunto,
  saludo,
  intro,
  codigo,
  cierre,
}: Contenido): CorreoArmado {
  const vigencia = `El código vence en ${MINUTOS_VIGENCIA} minutos.`;
  const texto = [
    saludo,
    '',
    intro,
    '',
    `    ${separado(codigo)}`,
    '',
    vigencia,
    cierre,
    '',
    'Leggal AI',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escaparHtml(asunto)}</title></head>
<body style="margin:0;padding:0;background:${COLORES.fondo};font-family:Helvetica,Arial,sans-serif;color:${COLORES.texto};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${COLORES.fondo};padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:${COLORES.tarjeta};border-radius:20px;padding:32px 28px;">
        <tr><td style="font-size:15px;font-weight:bold;color:${COLORES.acento};padding-bottom:20px;">Leggal AI</td></tr>
        <tr><td style="font-size:16px;line-height:24px;padding-bottom:8px;">${escaparHtml(saludo)}</td></tr>
        <tr><td style="font-size:15px;line-height:23px;color:${COLORES.suave};padding-bottom:24px;">${escaparHtml(intro)}</td></tr>
        <tr><td align="center" style="padding-bottom:24px;">
          <div style="display:inline-block;background:${COLORES.cajaCodigo};border-radius:14px;padding:16px 28px;font-size:32px;font-weight:bold;letter-spacing:8px;color:${COLORES.texto};font-family:'Courier New',monospace;">${escaparHtml(codigo)}</div>
        </td></tr>
        <tr><td style="font-size:14px;line-height:21px;color:${COLORES.suave};padding-bottom:8px;">${escaparHtml(vigencia)}</td></tr>
        <tr><td style="font-size:14px;line-height:21px;color:${COLORES.suave};">${escaparHtml(cierre)}</td></tr>
      </table>
      <p style="font-size:12px;color:${COLORES.suave};margin:16px 0 0;">Este correo se envió automáticamente. No respondas a esta dirección.</p>
    </td></tr>
  </table>
</body>
</html>`;

  return { asunto, texto, html };
}

/** "Revisa tu correo" (B27): al registrarse, al reenviar o al cambiar el correo. */
export function correoVerificacion(datos: {
  nombre: string | null;
  codigo: string;
}): CorreoArmado {
  const nombre = primerNombre(datos.nombre);
  return armar({
    asunto: `${datos.codigo} es tu código de Leggal AI`,
    saludo: nombre ? `Hola, ${nombre}:` : 'Hola:',
    intro:
      'Escribe este código en la app para confirmar tu correo y terminar de crear tu cuenta.',
    codigo: datos.codigo,
    cierre:
      'Si no creaste una cuenta en Leggal AI, ignora este correo: sin el código nadie puede usar tu dirección.',
  });
}

/** "¿Olvidaste tu contraseña?" (B28): solo si la cuenta existe. */
export function correoRecuperacion(datos: {
  nombre: string | null;
  codigo: string;
}): CorreoArmado {
  const nombre = primerNombre(datos.nombre);
  return armar({
    asunto: `${datos.codigo} es tu código para cambiar la contraseña`,
    saludo: nombre ? `Hola, ${nombre}:` : 'Hola:',
    intro:
      'Recibimos un pedido para cambiar la contraseña de tu cuenta de Leggal AI. Escribe este código en la app para crear una nueva. Al cambiarla se cierra tu sesión en todos los dispositivos.',
    codigo: datos.codigo,
    cierre:
      'Si no lo pediste tú, ignora este correo: tu contraseña no cambia sin el código.',
  });
}
