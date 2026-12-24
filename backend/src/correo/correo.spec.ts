import { Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { validarEntorno } from '../config/entorno';
import { crearTransporte } from './correo.module';
import { CorreoService } from './correo.service';
import {
  correoRecuperacion,
  correoVerificacion,
  escaparHtml,
  MINUTOS_VIGENCIA,
} from './plantillas';
import {
  type Transporte,
  TransporteConsola,
  TransporteMemoria,
  TransporteResend,
  TransporteSmtp,
  ESPERA_SMTP_MS,
} from './transportes';

// Sin red: se revisa con qué opciones se arma Nodemailer y qué se le pasa.
jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));
const crearNodemailer = jest.mocked(createTransport);

const BASE = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRETO: 'x'.repeat(32),
  VERSION_TERMINOS: '1.0',
  VERSION_PRIVACIDAD: '1.0',
  // En producción es obligatorio (B32).
  GOOGLE_CLIENT_ID: 'prueba.apps.googleusercontent.com',
  // En producción también es obligatoria (src/ia).
  IA_API_KEY: 'clave-de-prueba',
};

const BREVO = {
  CORREO_TRANSPORTE: 'smtp',
  SMTP_HOST: 'smtp-relay.brevo.com',
  SMTP_USUARIO: 'usuario@smtp-brevo.com',
  SMTP_CLAVE: 'clave-smtp',
};

describe('Plantillas de correo (B29)', () => {
  it.each([
    ['verificación', correoVerificacion],
    ['recuperación', correoRecuperacion],
  ])('%s: código, vigencia, saludo y sin enlaces', (_caso, plantilla) => {
    const correo = plantilla({ nombre: 'Andrea Ruiz Mora', codigo: '004817' });
    expect(correo.asunto).toContain('004817');
    expect(correo.texto).toContain('Hola, Andrea:');
    expect(correo.texto).toContain('004 817');
    expect(correo.texto).toContain(`${MINUTOS_VIGENCIA} minutos`);
    expect(correo.html).toContain('004817');
    expect(correo.html).toContain('lang="es"');
    // Solo el código: ningún enlace que inicie sesión o cambie algo.
    expect(`${correo.texto}${correo.html}`).not.toMatch(/https?:\/\/|href=/);
  });

  it('escapa el nombre: no se puede meter HTML en el correo', () => {
    const correo = correoVerificacion({
      nombre: '<script>alert(1)</script> Ruiz',
      codigo: '123456',
    });
    expect(correo.html).not.toContain('<script>');
    expect(correo.html).toContain('&lt;script&gt;');
    expect(escaparHtml(`"'&<>`)).toBe('&quot;&#39;&amp;&lt;&gt;');
  });

  it('sin nombre saluda igual', () => {
    expect(
      correoRecuperacion({ nombre: null, codigo: '123456' }).texto,
    ).toMatch(/^Hola:/);
  });

  it('la recuperación avisa que se cierran las sesiones', () => {
    expect(
      correoRecuperacion({ nombre: 'Ana', codigo: '123456' }).texto,
    ).toContain('se cierra tu sesión en todos los dispositivos');
  });
});

describe('Transportes y CorreoService (B29)', () => {
  const correo = correoVerificacion({ nombre: 'Ana', codigo: '654321' });

  it('memoria: guarda en el acto y devuelve el último código de cada dirección', () => {
    const memoria = new TransporteMemoria();
    void memoria.enviar({ para: 'ana@x.ec', ...correo });
    void memoria.enviar({
      para: 'ana@x.ec',
      ...correoVerificacion({ nombre: 'Ana', codigo: '111222' }),
    });
    expect(memoria.para('ana@x.ec')).toHaveLength(2);
    expect(memoria.ultimoCodigo('ana@x.ec')).toBe('111222');
    expect(memoria.ultimoCodigo('otro@x.ec')).toBeNull();
  });

  it('resend: llama a la API con la clave, el remitente y los dos formatos', async () => {
    const fetchFalso = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"id":"1"}', { status: 200 }));
    await new TransporteResend('re_clave', 'Leggal AI <no@leggal.ai>').enviar({
      para: 'ana@x.ec',
      ...correo,
    });
    const [url, opciones] = fetchFalso.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(opciones.headers).toMatchObject({
      Authorization: 'Bearer re_clave',
    });
    expect(JSON.parse(opciones.body as string)).toEqual({
      from: 'Leggal AI <no@leggal.ai>',
      to: ['ana@x.ec'],
      subject: correo.asunto,
      html: correo.html,
      text: correo.texto,
    });
    fetchFalso.mockRestore();
  });

  it('resend: una respuesta que no es 2xx es un error (con el estado, sin el cuerpo)', async () => {
    const fetchFalso = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response('{"message":"ana@x.ec no válido"}', { status: 422 }),
      );
    await expect(
      new TransporteResend('re_clave', 'a <a@b.c>').enviar({
        para: 'ana@x.ec',
        ...correo,
      }),
    ).rejects.toThrow('Resend respondió 422');
    fetchFalso.mockRestore();
  });

  it('smtp 587 (Brevo): STARTTLS obligatorio, credenciales y los dos formatos', async () => {
    const sendMail = jest.fn().mockResolvedValue({ messageId: '1' });
    crearNodemailer.mockReturnValueOnce({ sendMail } as never);
    const transporte = crearTransporte(
      validarEntorno({
        ...BASE,
        ...BREVO,
        CORREO_REMITENTE: 'Leggal AI <no@leggal.ai>',
      }),
    );
    expect(transporte).toBeInstanceOf(TransporteSmtp);
    expect(crearNodemailer).toHaveBeenLastCalledWith(
      expect.objectContaining({
        host: 'smtp-relay.brevo.com',
        port: 587,
        secure: false,
        requireTLS: true,
        auth: { user: 'usuario@smtp-brevo.com', pass: 'clave-smtp' },
      }),
    );
    await transporte.enviar({ para: 'ana@x.ec', ...correo });
    expect(sendMail).toHaveBeenCalledWith({
      from: 'Leggal AI <no@leggal.ai>',
      to: 'ana@x.ec',
      subject: correo.asunto,
      html: correo.html,
      text: correo.texto,
    });
  });

  it('smtp 465: TLS desde el inicio', () => {
    crearTransporte(validarEntorno({ ...BASE, ...BREVO, SMTP_PUERTO: '465' }));
    expect(crearNodemailer).toHaveBeenLastCalledWith(
      expect.objectContaining({ port: 465, secure: true, requireTLS: false }),
    );
  });

  it('smtp: un rechazo es un error con el código, sin la respuesta del servidor', async () => {
    const rechazo = Object.assign(
      new Error('Invalid login: 535 5.7.8 ana@x.ec'),
      { code: 'EAUTH', responseCode: 535 },
    );
    crearNodemailer.mockReturnValueOnce({
      sendMail: jest.fn().mockRejectedValue(rechazo),
    } as never);
    const transporte = new TransporteSmtp({
      host: 'h',
      puerto: 587,
      usuario: 'u',
      clave: 'c',
      remitente: 'a <a@b.c>',
    });
    const fallo = transporte.enviar({ para: 'ana@x.ec', ...correo });
    await expect(fallo).rejects.toThrow('SMTP falló: EAUTH (535)');
    await expect(fallo).rejects.not.toThrow('ana@x.ec');
  });

  it('smtp: el envío completo tiene un tope, aunque cada paso responda a tiempo', async () => {
    jest.useFakeTimers();
    try {
      // Un servidor lento que nunca termina: las esperas por paso de
      // Nodemailer no lo cortarían.
      crearNodemailer.mockReturnValueOnce({
        sendMail: jest.fn().mockReturnValue(new Promise(() => undefined)),
      } as never);
      const transporte = new TransporteSmtp({
        host: 'h',
        puerto: 587,
        usuario: 'u',
        clave: 'c',
        remitente: 'a <a@b.c>',
      });
      const fallo = transporte.enviar({ para: 'ana@x.ec', ...correo });
      const resultado = expect(fallo).rejects.toThrow('SMTP falló: ETIMEDOUT');
      await jest.advanceTimersByTimeAsync(ESPERA_SMTP_MS);
      await resultado;
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('smtp: un envío que termina a tiempo no deja el tope corriendo', async () => {
    jest.useFakeTimers();
    try {
      crearNodemailer.mockReturnValueOnce({
        sendMail: jest.fn().mockResolvedValue({ messageId: '1' }),
      } as never);
      const transporte = new TransporteSmtp({
        host: 'h',
        puerto: 587,
        usuario: 'u',
        clave: 'c',
        remitente: 'a <a@b.c>',
      });
      await transporte.enviar({ para: 'ana@x.ec', ...correo });
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('un envío que falla no rompe a quien envía y el log no muestra el código', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const roto: Transporte = {
      enviar: () => Promise.reject(new Error('sin red')),
    };
    const servicio = new CorreoService(roto);
    await expect(servicio.enviar('ana@x.ec', correo)).resolves.toBe(false);
    const linea = String(error.mock.calls[0][0]);
    expect(linea).toContain('sin red');
    expect(linea).not.toContain('654321');
    error.mockRestore();
  });

  it('buzon() solo existe con el transporte en memoria', () => {
    expect(new CorreoService(new TransporteMemoria()).buzon()).not.toBeNull();
    expect(new CorreoService(new TransporteConsola()).buzon()).toBeNull();
  });

  it.each([
    [{}, TransporteConsola],
    [{ RESEND_API_KEY: 're_x' }, TransporteResend],
    [{ CORREO_TRANSPORTE: 'memoria' }, TransporteMemoria],
    [BREVO, TransporteSmtp],
    [
      { CORREO_TRANSPORTE: 'consola', RESEND_API_KEY: 're_x' },
      TransporteConsola,
    ],
  ])('elige el transporte según el entorno: %j', (variables, clase) => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    expect(
      crearTransporte(validarEntorno({ ...BASE, ...variables })),
    ).toBeInstanceOf(clase);
    jest.restoreAllMocks();
  });
});

describe('Entorno del correo (B29)', () => {
  it('en producción no arranca sin Resend: los códigos quedarían en el log', () => {
    expect(() => validarEntorno({ ...BASE, NODE_ENV: 'production' })).toThrow(
      'CORREO_TRANSPORTE: en producción tiene que ser resend o smtp (no consola)',
    );
    expect(() =>
      validarEntorno({
        ...BASE,
        NODE_ENV: 'production',
        CORREO_TRANSPORTE: 'memoria',
        RESEND_API_KEY: 're_x',
      }),
    ).toThrow('(no memoria)');
    expect(
      validarEntorno({
        ...BASE,
        NODE_ENV: 'production',
        RESEND_API_KEY: 're_x',
      }).NODE_ENV,
    ).toBe('production');
  });

  it('en producción arranca con smtp', () => {
    expect(
      validarEntorno({ ...BASE, ...BREVO, NODE_ENV: 'production' })
        .CORREO_TRANSPORTE,
    ).toBe('smtp');
  });

  it('smtp sin host, usuario o clave no arranca, y el error no muestra valores', () => {
    const intentar = () =>
      validarEntorno({
        ...BASE,
        CORREO_TRANSPORTE: 'smtp',
        SMTP_USUARIO: 'usuario@smtp-brevo.com',
      });
    expect(intentar).toThrow(
      'SMTP_HOST: hace falta con CORREO_TRANSPORTE=smtp',
    );
    expect(intentar).toThrow(
      'SMTP_CLAVE: hace falta con CORREO_TRANSPORTE=smtp',
    );
    expect(intentar).not.toThrow('usuario@smtp-brevo.com');
  });

  it('smtp usa el puerto 587 por defecto y rechaza uno inválido', () => {
    expect(validarEntorno({ ...BASE, ...BREVO }).SMTP_PUERTO).toBe(587);
    expect(() =>
      validarEntorno({ ...BASE, ...BREVO, SMTP_PUERTO: '99999' }),
    ).toThrow('SMTP_PUERTO');
  });

  it('resend sin clave no arranca, y el error no muestra valores', () => {
    expect(() =>
      validarEntorno({ ...BASE, CORREO_TRANSPORTE: 'resend' }),
    ).toThrow('RESEND_API_KEY: hace falta con CORREO_TRANSPORTE=resend');
  });

  it('remitente por defecto', () => {
    expect(validarEntorno(BASE).CORREO_REMITENTE).toBe(
      'Leggal AI <no-responder@leggal.ai>',
    );
  });
});
