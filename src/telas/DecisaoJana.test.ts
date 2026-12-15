// Regras do cartão de decisão da Jana no app (contrato tela-25-decisoes-da-jana.md, ERP #12555).
import { describe, expect, it } from 'vitest';
import { ErroApi, type CartaoJana } from '../api';
import { cartoesDeHoje, corpoDaDecisao, erroDaDecisao, podeAprovar } from './DecisaoJana';

const cartao = (x: Partial<CartaoJana> = {}): CartaoJana => ({
  id: 1, titulo: 'Cobrar cliente', acao: 'cobrar_cliente', cliente: 'Cliente', cliente_id: 10, rs_em_jogo: 100, aviso: 'imediato',
  mensagem: { status: 'pronto', texto: 'Olá', hash: 'h1', limite: 20 }, ...x,
});

describe('cartoesDeHoje', () => {
  it('traz só imediato e resumo, na ordem do motor', () => {
    const l = [cartao({ id: 1, aviso: 'lista' }), cartao({ id: 2, aviso: 'resumo' }), cartao({ id: 3, aviso: 'imediato' }), cartao({ id: 4, aviso: null })];
    expect(cartoesDeHoje(l).map((c) => c.id)).toEqual([2, 3]);
  });
});

describe('corpoDaDecisao', () => {
  it('aprovar sem editar manda o hash e nenhum texto', () => {
    expect(corpoDaDecisao(cartao(), 'aprovar', { texto: 'Olá ' })).toEqual({ decisao: 'aprovar', preparado_hash: 'h1', mensagem: null });
  });
  it('aprovar com texto editado manda o hash do que foi visto e o texto novo', () => {
    expect(corpoDaDecisao(cartao(), 'aprovar', { texto: ' Oi, tudo bem? ' })).toEqual({ decisao: 'aprovar', preparado_hash: 'h1', mensagem: 'Oi, tudo bem?' });
  });
  it('recusar leva o motivo; parquear só a decisão', () => {
    expect(corpoDaDecisao(cartao(), 'recusar', { motivo_tipo: 'outro', motivo: '  já combinei  ' })).toEqual({ decisao: 'recusar', motivo_tipo: 'outro', motivo: 'já combinei' });
    expect(corpoDaDecisao(cartao(), 'recusar', { motivo_tipo: 'ja_pagou' })).toEqual({ decisao: 'recusar', motivo_tipo: 'ja_pagou', motivo: null });
    expect(corpoDaDecisao(cartao(), 'parquear')).toEqual({ decisao: 'parquear' });
  });
});

describe('podeAprovar', () => {
  it('exige mensagem pronta, com hash, texto não vazio e dentro do limite', () => {
    expect(podeAprovar(cartao(), 'Olá')).toBe(true);
    expect(podeAprovar(cartao(), '   ')).toBe(false);
    expect(podeAprovar(cartao(), 'x'.repeat(21))).toBe(false);
    expect(podeAprovar(cartao({ mensagem: { status: 'pronto', texto: 'Olá', limite: 20 } }), 'Olá')).toBe(false);
    expect(podeAprovar(cartao({ mensagem: { status: 'registro', texto: 'Olá', hash: 'h' } }), 'Olá')).toBe(false);
  });
});

describe('erroDaDecisao', () => {
  it('traduz 404 e 429 e repassa a frase do ERP no resto', () => {
    expect(erroDaDecisao(new ErroApi(404, 'nao_encontrado', 'x'))).toMatch(/já foi tomada/);
    expect(erroDaDecisao(new ErroApi(429, '', 'Too Many Attempts.'))).toMatch(/Espere um minuto/);
    expect(erroDaDecisao(new ErroApi(422, 'decisao', 'A mensagem mudou.'))).toBe('A mensagem mudou.');
  });
});
