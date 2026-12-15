// Contrato: API-CONTRATO-v1 §6 (`perfil`/`abre_em`/`areas`) + D6 ("perfil colaborador abre no ponto").
// Os dois primeiros casos são as respostas que o teste do ERP (#8495) prova para revisor.ponto e para
// um usuário de vendas; os demais são bordas da montagem.
import { describe, expect, it } from 'vitest';
import { abrirNaJana, escolhaValida, montarNavegacao, NAV_PADRAO } from './navegacao';

describe('montarNavegacao', () => {
  it('colaborador (revisor.ponto): barra Ponto · Mais, abre no Ponto, Mais só com Conta', () => {
    const n = montarNavegacao('colaborador', ['ponto', 'mais'], 'ponto');
    expect(n.abas).toEqual(['ponto', 'mais']);
    expect(n.casa).toBe('ponto');
    expect(n.pontoNaBarra).toBe(true);
    expect(n.modulosMais).toEqual(['conta']);
  });

  it('ERP de vendas sem Essentials: sem Tarefas nem Pessoas, Ponto fora da barra', () => {
    const n = montarNavegacao('erp', ['inicio', 'pedidos', 'producao', 'mais'], 'inicio');
    expect(n.abas).toEqual(['inicio', 'pedidos', 'producao', 'mais']);
    expect(n.casa).toBe('inicio');
    expect(n.modulosMais).toEqual(['conta']);
  });

  it('ERP que também bate ponto: Ponto e Pessoas dentro de Mais, nunca na barra', () => {
    const n = montarNavegacao('erp', ['inicio', 'tarefas', 'pedidos', 'producao', 'pessoas', 'ponto', 'mais'], 'inicio');
    expect(n.abas).toEqual(['inicio', 'tarefas', 'pedidos', 'producao', 'mais']);
    expect(n.pontoNaBarra).toBe(false);
    expect(n.modulosMais).toEqual(['pessoas', 'ponto', 'conta']);
  });

  it('Financeiro (D16 Onda C) mora em Mais, depois de Orçamentos, e só com a área liberada', () => {
    const n = montarNavegacao('erp', ['inicio', 'pedidos', 'orcamentos', 'financeiro', 'ponto', 'mais'], 'inicio');
    expect(n.abas).not.toContain('financeiro');
    expect(n.modulosMais).toEqual(['orcamentos', 'financeiro', 'ponto', 'conta']);
    expect(montarNavegacao('erp', ['inicio', 'mais'], 'inicio').modulosMais).toEqual(['conta']);
  });

  it('Fiscal (D16 Onda C) mora em Mais, depois de Orçamentos, e só com a área liberada', () => {
    const n = montarNavegacao('erp', ['inicio', 'pedidos', 'orcamentos', 'fiscal', 'ponto', 'mais'], 'inicio');
    expect(n.abas).not.toContain('fiscal');
    expect(n.modulosMais).toEqual(['orcamentos', 'fiscal', 'ponto', 'conta']);
    expect(montarNavegacao('erp', ['inicio', 'mais'], 'inicio').modulosMais).toEqual(['conta']);
  });

  it('Relatórios (D16 Onda C) mora em Mais e só com a área liberada', () => {
    const n = montarNavegacao('erp', ['inicio', 'pedidos', 'orcamentos', 'relatorios', 'ponto', 'mais'], 'inicio');
    expect(n.abas).not.toContain('relatorios');
    expect(n.modulosMais).toEqual(['orcamentos', 'relatorios', 'ponto', 'conta']);
    expect(montarNavegacao('erp', ['inicio', 'mais'], 'inicio').modulosMais).toEqual(['conta']);
  });

  it('Dashboard (D16 Onda C) mora em Mais e só com a área liberada', () => {
    const n = montarNavegacao('erp', ['inicio', 'pedidos', 'orcamentos', 'dashboard', 'ponto', 'mais'], 'inicio');
    expect(n.abas).not.toContain('dashboard');
    expect(n.modulosMais).toEqual(['orcamentos', 'dashboard', 'ponto', 'conta']);
    expect(montarNavegacao('erp', ['inicio', 'mais'], 'inicio').modulosMais).toEqual(['conta']);
  });

  it('Pagamentos (D16 Onda C) mora em Mais e só com a área liberada', () => {
    const n = montarNavegacao('erp', ['inicio', 'pedidos', 'orcamentos', 'pagamentos', 'ponto', 'mais'], 'inicio');
    expect(n.abas).not.toContain('pagamentos');
    expect(n.modulosMais).toEqual(['orcamentos', 'pagamentos', 'ponto', 'conta']);
    expect(montarNavegacao('erp', ['inicio', 'mais'], 'inicio').modulosMais).toEqual(['conta']);
  });

  it('colaborador sem ponto liberado: abre em Mais, que é a única aba', () => {
    const n = montarNavegacao('colaborador', ['mais'], 'mais');
    expect(n.abas).toEqual(['mais']);
    expect(n.casa).toBe('mais');
  });

  it('abre_em que não está nas áreas cai na primeira aba (nunca numa aba escondida)', () => {
    const n = montarNavegacao('erp', ['pedidos', 'mais'], 'inicio');
    expect(n.casa).toBe('pedidos');
  });

  it('Orçamentos (D16) mora em Mais e só aparece se a área vier liberada', () => {
    expect(montarNavegacao('erp', ['inicio', 'orcamentos', 'mais'], 'inicio').modulosMais).toEqual(['orcamentos', 'conta']);
    expect(montarNavegacao('erp', ['inicio', 'orcamentos', 'mais'], 'inicio').abas).toEqual(['inicio', 'mais']);
    expect(montarNavegacao('erp', ['inicio', 'mais'], 'inicio').modulosMais).toEqual(['conta']);
  });

  it('tela 30: a escolha salva vira a barra (Início e Mais fixos) e o resto vai para Mais', () => {
    const areas = ['inicio', 'tarefas', 'pedidos', 'producao', 'financeiro', 'ponto', 'mais'] as const;
    const n = montarNavegacao('erp', [...areas], 'inicio', ['financeiro', 'tarefas']);
    expect(n.abas).toEqual(['inicio', 'financeiro', 'tarefas', 'mais']);
    expect(n.modulosMais).toEqual(['pedidos', 'producao', 'ponto', 'conta']);
    expect(n.modulosBarra).toEqual(['financeiro', 'tarefas']);
  });

  it('tela 30: Ponto escolhido para a barra sai de Mais', () => {
    const n = montarNavegacao('erp', ['inicio', 'pedidos', 'ponto', 'mais'], 'inicio', ['ponto']);
    expect(n.pontoNaBarra).toBe(true);
    expect(n.modulosMais).toEqual(['pedidos', 'conta']);
  });

  it('tela 30: módulo sem permissão, repetido, desconhecido ou acima de 3 nunca entra na barra', () => {
    const areas = ['inicio', 'tarefas', 'pedidos', 'producao', 'pessoas', 'mais'] as const;
    expect(escolhaValida(['financeiro', 'tarefas', 'tarefas', 'xyz', 'mais', 'pedidos', 'producao', 'pessoas'], [...areas])).toEqual(['tarefas', 'pedidos', 'producao']);
  });

  it('tela 30: escolha vazia ou toda inválida = padrão de sempre', () => {
    const areas = ['inicio', 'tarefas', 'pedidos', 'producao', 'mais'] as const;
    expect(montarNavegacao('erp', [...areas], 'inicio', []).abas).toEqual(['inicio', 'tarefas', 'pedidos', 'producao', 'mais']);
    expect(montarNavegacao('erp', [...areas], 'inicio', ['financeiro']).abas).toEqual(['inicio', 'tarefas', 'pedidos', 'producao', 'mais']);
  });

  it('tela 30: colaborador ignora barra e não personaliza', () => {
    const n = montarNavegacao('colaborador', ['ponto', 'mais'], 'ponto', ['ponto']);
    expect(n.abas).toEqual(['ponto', 'mais']);
    expect(n.personalizavel).toBe(false);
  });

  it('tela 30: barra do ERP para quem não tem Tarefas (padrão completado pelo ERP) é seguida como veio', () => {
    const n = montarNavegacao('erp', ['inicio', 'pedidos', 'producao', 'financeiro', 'mais'], 'inicio', ['pedidos', 'producao', 'financeiro']);
    expect(n.abas).toEqual(['inicio', 'pedidos', 'producao', 'financeiro', 'mais']);
    expect(n.modulosMais).toEqual(['conta']);
  });

  it('Marcações a validar (tela 39) mora em Mais e só aparece para quem tem a área de gestor', () => {
    expect(montarNavegacao('erp', ['inicio', 'ponto', 'ponto_gestor', 'mais'], 'inicio').modulosMais).toEqual(['ponto_gestor', 'ponto', 'conta']);
    expect(montarNavegacao('erp', ['inicio', 'ponto', 'ponto_gestor', 'mais'], 'inicio').abas).toEqual(['inicio', 'mais']);
    expect(montarNavegacao('colaborador', ['ponto', 'mais'], 'ponto').modulosMais).toEqual(['conta']);
  });

  it('Equipe (tela 26) mora em Mais e só aparece se a área vier liberada', () => {
    expect(montarNavegacao('erp', ['inicio', 'equipe', 'mais'], 'inicio').modulosMais).toEqual(['equipe', 'conta']);
    expect(montarNavegacao('erp', ['inicio', 'equipe', 'mais'], 'inicio').abas).toEqual(['inicio', 'mais']);
    expect(montarNavegacao('erp', ['inicio', 'mais'], 'inicio').modulosMais).toEqual(['conta']);
  });

  it('Assistente (tela 25) mora em Mais e só aparece se a área vier liberada', () => {
    expect(montarNavegacao('erp', ['inicio', 'assistente', 'mais'], 'inicio').modulosMais).toEqual(['assistente', 'conta']);
    expect(montarNavegacao('erp', ['inicio', 'assistente', 'mais'], 'inicio').abas).toEqual(['inicio', 'mais']);
    expect(montarNavegacao('erp', ['inicio', 'mais'], 'inicio').modulosMais).toEqual(['conta']);
  });

  it('padrão (ERP sem resposta): as 5 abas de antes da D6', () => {
    expect(NAV_PADRAO.abas).toEqual(['inicio', 'tarefas', 'pedidos', 'producao', 'mais']);
    expect(NAV_PADRAO.modulosMais).toEqual(['pessoas', 'orcamentos', 'produtos', 'estoque', 'financeiro', 'fiscal', 'relatorios', 'dashboard', 'assistente', 'equipe', 'oficina', 'ponto_gestor', 'pagamentos', 'ponto', 'conta']);
  });
});

describe('abrirNaJana (D17: dono abre na Jana, no lugar de Tarefas)', () => {
  const AREAS = ['inicio', 'tarefas', 'pedidos', 'producao', 'pessoas', 'assistente', 'ponto', 'mais'] as const;
  it('troca Tarefas pela Jana na barra, abre nela e manda Tarefas para Mais', () => {
    const n = abrirNaJana(montarNavegacao('erp', [...AREAS], 'inicio'));
    expect(n.abas).toEqual(['inicio', 'assistente', 'pedidos', 'producao', 'mais']);
    expect(n.casa).toBe('assistente');
    expect(n.modulosMais).toEqual(['tarefas', 'pessoas', 'ponto', 'conta']);
    expect(n.modulosBarra).toEqual(['assistente', 'pedidos', 'producao']);
  });
  it('barra personalizada sem Tarefas: Jana entra depois do Início e o 4º módulo volta para Mais', () => {
    const n = abrirNaJana(montarNavegacao('erp', [...AREAS], 'inicio', ['pedidos', 'pessoas', 'ponto']));
    expect(n.abas).toEqual(['inicio', 'assistente', 'pedidos', 'pessoas', 'mais']);
    expect(n.modulosMais).toContain('ponto');
    expect(n.modulosMais).not.toContain('assistente');
    expect(n.pontoNaBarra).toBe(false);
  });
  it('Jana já na barra: só abre nela; sem a área assistente, nada muda', () => {
    const ja = abrirNaJana(montarNavegacao('erp', [...AREAS], 'inicio', ['assistente', 'pedidos']));
    expect(ja.abas).toEqual(['inicio', 'assistente', 'pedidos', 'mais']);
    expect(ja.casa).toBe('assistente');
    const sem = montarNavegacao('erp', ['inicio', 'tarefas', 'mais'], 'inicio');
    expect(abrirNaJana(sem)).toBe(sem);
  });
});

describe('itensDaGaveta (a barra some na conversa da Jana)', () => {
  it('lista as abas da barra menos a própria Jana, na mesma ordem', async () => {
    const { itensDaGaveta } = await import('./App');
    expect(itensDaGaveta({ abas: ['inicio', 'assistente', 'pedidos', 'producao', 'mais'] }).map((x) => x.id))
      .toEqual(['inicio', 'pedidos', 'producao', 'mais']);
  });
});
