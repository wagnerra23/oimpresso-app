import { describe, expect, it } from 'vitest';
import { acharResponsavel, pedeMinhasTarefas, pedidoDeTarefa, prazoCurto } from './TarefasNaConversa';
import { acaoDeTarefa } from './Assistente';

const HOJE = new Date(2026, 11, 15); // 15/12/2026

describe('tarefa pela conversa — entender o pedido (sem ir ao modelo)', () => {
  it('pega responsável, título e prazo de "cria uma tarefa para o Felipe…"', () => {
    expect(pedidoDeTarefa('Cria uma tarefa para o Felipe conferir a arte do Bistrô amanhã', HOJE))
      .toEqual({ titulo: 'Conferir a arte do Bistrô', responsavel: 'Felipe', prazo: '2026-12-16' });
  });

  it('aceita outras formas de pedir e deixa sem prazo quando não foi dito', () => {
    expect(pedidoDeTarefa('Jana, anota uma tarefa: ligar para a gráfica', HOJE))
      .toEqual({ titulo: 'Ligar para a gráfica', responsavel: null, prazo: null });
    expect(pedidoDeTarefa('nova tarefa pra Maiara: revisar o caixa hoje', HOJE))
      .toEqual({ titulo: 'Revisar o caixa', responsavel: 'Maiara', prazo: '2026-12-15' });
    expect(pedidoDeTarefa('criar tarefa', HOJE)).toEqual({ titulo: '', responsavel: null, prazo: null });
  });

  it('não confunde pergunta comum com pedido de tarefa', () => {
    expect(pedidoDeTarefa('Como vejo meus pedidos?', HOJE)).toBeNull();
    expect(pedidoDeTarefa('a tarefa do Felipe já foi feita?', HOJE)).toBeNull();
  });

  it('"minhas tarefas" e "o que tenho para fazer" abrem a lista', () => {
    expect(pedeMinhasTarefas('Minhas tarefas')).toBe(true);
    expect(pedeMinhasTarefas('o que eu tenho pra fazer hoje?')).toBe(true);
    expect(pedeMinhasTarefas('Quais são as minhas tarefas?')).toBe(true);
    expect(pedeMinhasTarefas('Financeiro do mês')).toBe(false);
  });

  it('o nome dito só vira responsável se for uma pessoa só na lista da empresa', () => {
    const lista = [{ id: 2, nome: 'Felipe Andrade' }, { id: 3, nome: 'Maiara Costa' }, { id: 5, nome: 'Luiz Souza' }, { id: 6, nome: 'Luiz Prado' }];
    expect(acharResponsavel('felipe', lista)).toEqual({ id: 2, nome: 'Felipe Andrade' });
    expect(acharResponsavel('Luiz', lista)).toBeNull();
    expect(acharResponsavel('Carla', lista)).toBeNull();
    expect(acharResponsavel(null, lista)).toBeNull();
  });

  it('a Jana mostra o cartão (não grava) e o resto vai ao modelo', () => {
    expect(acaoDeTarefa('Nova tarefa')?.painel.tipo).toBe('nova');
    expect(acaoDeTarefa('cria uma tarefa para o Felipe revisar o orçamento')?.fala).toBe('Confere a tarefa e toque em Criar tarefa.');
    expect(acaoDeTarefa('Minhas tarefas')?.painel.tipo).toBe('minhas');
    expect(acaoDeTarefa('E a produção?')).toBeNull();
  });

  it('prazo curto em dia/mês', () => {
    expect(prazoCurto('2026-12-16')).toBe('16/12');
  });
});
