import { describe, expect, it } from 'vitest';
import { BARBEARIA } from '@/lib/config';
import { PLANOS } from '@/lib/plans';
import {
  campoEMV,
  crc16,
  gerarPayloadPix,
  lerCamposEMV,
  normalizarChavePix,
  sanitizarTexto,
  validarPayloadPix,
} from './pix';

describe('crc16 (CCITT-FALSE)', () => {
  it('bate com o valor de verificação padrão "123456789" → 29B1', () => {
    expect(crc16('123456789')).toBe('29B1');
  });

  it('retorna 4 dígitos hex maiúsculos', () => {
    expect(crc16('')).toBe('FFFF');
    expect(crc16('A')).toMatch(/^[0-9A-F]{4}$/);
  });
});

describe('campoEMV', () => {
  it('monta ID + tamanho com 2 dígitos + valor', () => {
    expect(campoEMV('00', '01')).toBe('000201');
    expect(campoEMV('59', 'BARBEARIA COUT')).toBe('5914BARBEARIA COUT');
  });

  it('rejeita valores acima de 99 caracteres', () => {
    expect(() => campoEMV('01', 'x'.repeat(100))).toThrow();
  });
});

describe('sanitização', () => {
  it('remove acentos e limita tamanho', () => {
    expect(sanitizarTexto('Barbearia Coût São João', 25)).toBe('BARBEARIA COUT SAO JOAO');
    expect(sanitizarTexto('Governador Valadares', 15)).toBe('GOVERNADOR VALA');
  });

  it('CPF formatado vira só dígitos; e-mail é mantido', () => {
    expect(normalizarChavePix('111.465.426-40')).toBe('11146542640');
    expect(normalizarChavePix(' contato@cout.com ')).toBe('contato@cout.com');
  });
});

describe('gerarPayloadPix', () => {
  const base = { chave: BARBEARIA.pixChavePadrao, nome: BARBEARIA.pixNomeRecebedor, cidade: BARBEARIA.pixCidade };

  it('gera o payload exato esperado para o plano Ouro', () => {
    const payload = gerarPayloadPix({ ...base, valorCentavos: 13000 });
    const semCrc =
      '000201' +
      '26330014br.gov.bcb.pix011111146542640' +
      '52040000' +
      '5303986' +
      '5406130.00' +
      '5802BR' +
      '5914BARBEARIA COUT' +
      '6009CARATINGA' +
      '62070503***' +
      '6304';
    expect(payload).toBe(semCrc + crc16(semCrc));
    expect(validarPayloadPix(payload)).toBe(true);
  });

  it.each(PLANOS.map((p) => [p.nome, p.precoCentavos] as const))(
    'plano %s: valor correto no campo 54 e CRC válido',
    (_nome, centavos) => {
      const payload = gerarPayloadPix({ ...base, valorCentavos: centavos });
      const campos = lerCamposEMV(payload);
      expect(campos['54']).toBe(`${centavos / 100}.00`);
      expect(campos['00']).toBe('01');
      expect(campos['53']).toBe('986');
      expect(campos['58']).toBe('BR');
      expect(campos['59']).toBe('BARBEARIA COUT');
      expect(campos['60']).toBe('CARATINGA');
      expect(lerCamposEMV(campos['26'])).toEqual({ '00': 'br.gov.bcb.pix', '01': '11146542640' });
      expect(validarPayloadPix(payload)).toBe(true);
    },
  );

  it('omite o campo 54 quando não há valor', () => {
    expect(lerCamposEMV(gerarPayloadPix(base))['54']).toBeUndefined();
  });

  it('detecta payload adulterado', () => {
    const payload = gerarPayloadPix({ ...base, valorCentavos: 9000 });
    expect(validarPayloadPix(payload.replace('90.00', '10.00'))).toBe(false);
  });

  it('sanitiza txid', () => {
    const campos = lerCamposEMV(gerarPayloadPix({ ...base, txid: 'ass-123_abc' }));
    expect(lerCamposEMV(campos['62'])['05']).toBe('ass123abc');
  });
});
