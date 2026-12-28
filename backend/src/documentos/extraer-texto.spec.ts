import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extraerTextoDocx, extraerTextoPdf } from './extraer-texto';

const archivo = (nombre: string) =>
  readFileSync(join(__dirname, '../../test/archivos', nombre));

describe('Documentos: sacar el texto', () => {
  it('PDF con texto: el texto de las dos páginas y cuántas son', async () => {
    const { texto, paginas } = await extraerTextoPdf(archivo('contrato.pdf'));
    expect(paginas).toBe(2);
    expect(texto).toContain('Contrato de arrendamiento entre Maria Perez');
    expect(texto).toContain('Plazo: 12 meses');
  });

  it('PDF sin texto (como uno escaneado): 422 ARCHIVO_ILEGIBLE que menciona el escaneo', async () => {
    await expect(
      extraerTextoPdf(archivo('sin-texto.pdf')),
    ).rejects.toMatchObject({
      codigo: 'ARCHIVO_ILEGIBLE',
      message: expect.stringContaining('escaneado'),
    });
  });

  it('PDF dañado o que no es PDF: 422 ARCHIVO_ILEGIBLE', async () => {
    await expect(
      extraerTextoPdf(Buffer.from('%PDF-1.4 esto no es un pdf')),
    ).rejects.toMatchObject({ codigo: 'ARCHIVO_ILEGIBLE' });
  });

  it('DOCX: el texto de los párrafos, sin páginas', async () => {
    const { texto, paginas } = await extraerTextoDocx(archivo('demanda.docx'));
    expect(paginas).toBeNull();
    expect(texto).toBe(
      'Demanda de alimentos presentada por Ana Torres.\nCuantia: 450 dolares mensuales.',
    );
  });

  it('ZIP que no es Word: 422 ARCHIVO_ILEGIBLE', async () => {
    await expect(
      extraerTextoDocx(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0])),
    ).rejects.toMatchObject({ codigo: 'ARCHIVO_ILEGIBLE' });
  });
});
