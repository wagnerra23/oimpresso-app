import { describe, expect, it } from 'vitest';
import { erroDaVoz, textoParaFalar } from './voz';
import { botaoDoCampo } from './telas/Assistente';

describe('textoParaFalar', () => {
  it('tira marcação, link, emoji e marcador de lista', () => {
    expect(textoParaFalar('**Hoje** faturamos R$ 1.520,00 🎉\n- 10 pedidos\n- [ver](https://x.y/z) agora')).toBe('Hoje faturamos R$ 1.520,00 10 pedidos ver agora');
    expect(textoParaFalar('  ')).toBe('');
  });
  it('texto longo é cortado no fim de uma frase', () => {
    const t = 'Frase curta de teste. '.repeat(60);
    const r = textoParaFalar(t);
    expect(r.length).toBeLessThanOrEqual(600);
    expect(r.endsWith('.')).toBe(true);
  });
});

describe('erroDaVoz', () => {
  it('explica em português o que fazer', () => {
    expect(erroDaVoz('not-allowed')).toMatch(/permissão do microfone/);
    expect(erroDaVoz('no-speech')).toMatch(/Não ouvi nada/);
    expect(erroDaVoz('network')).toMatch(/internet/);
    expect(erroDaVoz('qualquer')).toMatch(/microfone agora/);
  });
});

describe('botaoDoCampo', () => {
  it('microfone com o campo vazio, enviar com texto, parar enquanto ouve', () => {
    expect(botaoDoCampo('', false, true)).toBe('microfone');
    expect(botaoDoCampo('  ', false, true)).toBe('microfone');
    expect(botaoDoCampo('oi', false, true)).toBe('enviar');
    expect(botaoDoCampo('oi', true, true)).toBe('parar');
    expect(botaoDoCampo('', false, false)).toBe('enviar');
  });
});
