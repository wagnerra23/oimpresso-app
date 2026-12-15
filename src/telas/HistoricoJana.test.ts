import { describe, expect, it } from 'vitest';
import { podeDesfazer, quandoFoi, tomDoEstado } from './HistoricoJana';

const agora = new Date(2026, 11, 15, 14, 0);

describe('quandoFoi', () => {
  it('hoje e ontem com hora; antes disso, o dia', () => {
    expect(quandoFoi(new Date(2026, 11, 15, 10, 5).toISOString(), agora)).toBe('hoje 10:05');
    expect(quandoFoi(new Date(2026, 11, 14, 18, 30).toISOString(), agora)).toBe('ontem 18:30');
    expect(quandoFoi(new Date(2026, 11, 3, 9, 0).toISOString(), agora)).toBe('03/12');
    expect(quandoFoi(null, agora)).toBe('');
    expect(quandoFoi('xx', agora)).toBe('');
  });
});

describe('podeDesfazer', () => {
  it('só aprovada e com a janela aberta agora', () => {
    const depois = new Date(agora.getTime() + 60e3).toISOString();
    const antes = new Date(agora.getTime() - 60e3).toISOString();
    expect(podeDesfazer({ status: 'aprovada', desfazer_ate: depois }, agora)).toBe(true);
    expect(podeDesfazer({ status: 'aprovada', desfazer_ate: antes }, agora)).toBe(false);
    expect(podeDesfazer({ status: 'aprovada', desfazer_ate: null }, agora)).toBe(false);
    expect(podeDesfazer({ status: 'recusada', desfazer_ate: depois }, agora)).toBe(false);
  });
});

describe('tomDoEstado', () => {
  const e = (chave: string, precisa_de_voce: boolean) => ({ chave, rotulo: '', detalhe: null, proximo: '', precisa_de_voce });
  it('precisa de você chama atenção; resolvido é verde; o resto é neutro', () => {
    expect(tomDoEstado({ status: 'aprovada', estado: e('parado', true) })).toBe('atencao');
    expect(tomDoEstado({ status: 'aprovada', estado: e('resolvido', false) })).toBe('ok');
    expect(tomDoEstado({ status: 'recusada', estado: e('recusada', false) })).toBe('neutro');
    expect(tomDoEstado({ status: 'aprovada', estado: null })).toBe('neutro');
  });
});
