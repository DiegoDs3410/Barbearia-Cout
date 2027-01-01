import { describe, expect, it } from 'vitest';
import { criarTokenCliente, lerTokenCliente } from './sessao-cliente';

const CHAVE = 'chave-de-teste';

describe('sessão do cliente', () => {
  it('lê de volta o nome e o WhatsApp', async () => {
    const token = await criarTokenCliente({ nome: 'João da Silva', whatsapp: '5533988887777' }, CHAVE);
    expect(await lerTokenCliente(token, CHAVE)).toEqual({ nome: 'João da Silva', whatsapp: '5533988887777' });
  });

  it('guarda o id da assinatura', async () => {
    const token = await criarTokenCliente({ nome: 'Ana', whatsapp: '5533988887777', assinaturaId: 'sub1' }, CHAVE);
    expect(await lerTokenCliente(token, CHAVE)).toEqual({ nome: 'Ana', whatsapp: '5533988887777', assinaturaId: 'sub1' });
  });

  it('guarda o id do VIP', async () => {
    const token = await criarTokenCliente({ nome: 'Ana VIP', whatsapp: '5533988887777', vipId: 'abc123' }, CHAVE);
    expect(await lerTokenCliente(token, CHAVE)).toEqual({ nome: 'Ana VIP', whatsapp: '5533988887777', vipId: 'abc123' });
  });

  it('recusa cookie alterado', async () => {
    const token = await criarTokenCliente({ nome: 'Ana', whatsapp: '5533988887777' }, CHAVE);
    const [, sig] = token.split('.');
    const falso = Buffer.from(JSON.stringify({ n: 'Ana', w: '5533911112222' })).toString('base64url');
    expect(await lerTokenCliente(`${falso}.${sig}`, CHAVE)).toBeNull();
  });

  it('recusa cookie assinado com outra chave', async () => {
    const token = await criarTokenCliente({ nome: 'Ana', whatsapp: '5533988887777' }, 'outra');
    expect(await lerTokenCliente(token, CHAVE)).toBeNull();
  });

  it('recusa vazio ou lixo', async () => {
    expect(await lerTokenCliente(undefined, CHAVE)).toBeNull();
    expect(await lerTokenCliente('abc', CHAVE)).toBeNull();
    expect(await lerTokenCliente('a.b.c', CHAVE)).toBeNull();
  });
});
