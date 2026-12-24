// @vitest-environment jsdom
// Abre as telas do Financeiro de verdade, contra um ERP falso com estado (guarda, dá baixa e respeita a
// Idempotency-Key como o servidor). As regras puras têm os testes delas; aqui é o que a pessoa vê e o que sai do aparelho.
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

interface Pedido { method: string; url: string; headers: Record<string, string>; data?: Record<string, unknown> }
const erp = vi.hoisted(() => ({ responder: (_: unknown): unknown => null, pedidos: [] as unknown[] }));
vi.mock('@capacitor/core', async (o) => ({ ...(await o() as object), CapacitorHttp: { request: async (r: unknown) => { erp.pedidos.push(r); return erp.responder(r); } } }));
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => {}, remove: async () => {} } }));
vi.mock('../camera', () => ({ escolherFoto: async () => ({ nome: 'recibo.jpg', tipo: 'image/jpeg', base64: 'AAAA' }) }));
vi.mock('../biometria', () => ({ marcarDesligada: async () => {} }));
// Sem as esperas de nova tentativa das leituras (testadas em rede.test.ts).
vi.mock('../rede', async (o) => ({ ...(await o() as object), deveRetentar: () => false }));

const { Financeiro } = await import('./Financeiro');
const { Pagamentos } = await import('./Pagamentos');
const { quandoExpirar, sair } = await import('../api');
const { lancamentoPendente, limparPendente } = await import('../lancamento-pendente');

const HOJE = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
type Lanc = Record<string, unknown> & { id: number; valor: number; status: string; tipo: string };
const lanc = (o: Partial<Lanc> = {}): Lanc => ({ id: 1, tipo: 'pagar', descricao: 'Aluguel', parte: 'Imobiliária', vencimento: HOJE, pago_em: null, valor: 1000,
  status: 'aberto', emissao: HOJE, competencia: HOJE.slice(0, 7), venda_em: null, forma_pagamento: null, conta_id: null, nf_numero: null, nosso_numero: null,
  plano_codigo: '2.1', plano_nome: 'Aluguel', documento: null, excluido: false, contrato: null, aprovacao: null, parte_id: null, observacao: null, recorrencia_id: null,
  parcela: null, conta_nome: null, motivo_exclusao: null, historico: [], restante: null, origem_id: null, ...o });
const ok = (data: unknown, status = 200) => ({ status, data, headers: {} });
const recusa = (status: number, erro: string, mensagem: string, campos?: Record<string, string>) => ok({ erro, mensagem, campos }, status);

/** Respostas que passam na frente do ERP falso, por trecho da URL. */
let antes: Array<{ se: (r: Pedido) => boolean; resp: (r: Pedido) => unknown; uma?: boolean }> = [];
let banco: Lanc[] = [];
let chaves: Map<string, unknown>;
let baixas: Array<{ id: number; valor: number }> = [];
let cobrancas: Array<Record<string, unknown>> = [];

function servidor(r: Pedido): unknown {
  const i = antes.findIndex((a) => a.se(r));
  if (i >= 0) { const a = antes[i]; if (a.uma) antes.splice(i, 1); return a.resp(r); }
  return gravar(r);
}
function gravar(r: Pedido): unknown {
  const u = new URL(r.url);
  const c = u.pathname;
  const chave = r.headers['Idempotency-Key'];
  const uma = (fazer: () => unknown) => { const k = c + chave; if (!chaves.has(k)) chaves.set(k, fazer()); return ok(chaves.get(k)); };
  const abertos = (t: string) => banco.filter((l) => l.tipo === t && l.status !== 'liquidado' && !l.excluido);
  if (c.endsWith('/financeiro/hoje')) {
    const lado = (t: string) => ({ hoje: { qtd: abertos(t).length, total: abertos(t).reduce((s, l) => s + l.valor, 0) }, atrasado: { qtd: 0, total: 0 }, itens: abertos(t), pode_baixar: true });
    return ok({ hoje: HOJE, pagar: lado('pagar'), receber: lado('receber'), clientes_em_atraso: [], clientes_total: 0, proximos: [] });
  }
  if (c.endsWith('/financeiro/recorrencias')) return ok({ itens: [{ id: 5, descricao: 'Mensalidade ACME', parte: 'ACME', plano_nome: null, tipo: 'receber', valor: 300, frequencia: 'mensal', dia_vencimento: 10, dia_geracao: 1, status: 'ativa', proxima_geracao: HOJE, proximo_vencimento: HOJE, interrompida_em: null, contrato: null, inicio: HOJE, termino: null, gerados: 3 }] });
  if (c.endsWith('/recorrencias/5/interromper')) return ok({ id: 5, descricao: 'Mensalidade ACME', parte: 'ACME', plano_nome: null, tipo: 'receber', valor: 300, frequencia: 'mensal', dia_vencimento: 10, dia_geracao: 1, status: 'interrompida', proxima_geracao: null, proximo_vencimento: null, interrompida_em: HOJE, contrato: null, inicio: HOJE, termino: null, gerados: 3 });
  if (c.endsWith('/financeiro')) {
    const s = (u.searchParams.get('situacao') ?? '').split(',');
    const itens = banco.filter((l) => !l.excluido && ((l.status !== 'liquidado' && s.includes('a_' + l.tipo)) || (l.status === 'liquidado' && s.includes(l.tipo === 'receber' ? 'recebidas' : 'pagas'))));
    return ok({ resumo: { mes: HOJE.slice(0, 7), recebido: 0, pago: 0, saldo: 0, a_receber: 0, vencido: 0, a_pagar: 0 }, contas: [{ id: 3, nome: 'Conta Inter', detalhe: null, saldo: 10 }], itens,
      contadores: { receber: 0, pagar: 0, extrato: 0 }, contadores_situacao: { a_receber: 0, a_pagar: 0, recebidas: 0, pagas: 0 }, pagina: 1, tem_mais: false, formas_pagamento: ['Pix', 'Dinheiro'],
      planos_conta: [{ codigo: '1.1', nome: 'Vendas', tipo: 'receita' }, { codigo: '2.1', nome: 'Aluguel', tipo: 'despesa' }] });
  }
  if (c.endsWith('/financeiro/lancamentos')) return uma(() => { const id = 100 + banco.length; banco.push(lanc({ ...(r.data as object), id, plano_codigo: '1.1' })); return { id, ids: [id], recorrencia_id: null }; });
  const m = /\/financeiro\/lancamentos\/(\d+)(?:\/([\w-]+))?$/.exec(c);
  if (m) {
    const l = banco.find((x) => x.id === Number(m[1]))!;
    const troca = (o: Partial<Lanc>) => Object.assign(l, o);
    if (m[2] === 'anexos') return r.method === 'GET' ? ok({ itens: [], pode_enviar: true }) : ok({ id: 9, nome: 'recibo.jpg', tipo: 'image/jpeg', tamanho: 3, url: 'https://x.test/a', miniatura: 'https://x.test/m', criado_em: HOJE, autor: 'Eu', legenda: null, origem: 'galeria', etapa: null }, 201);
    if (!m[2] && r.method === 'GET') return ok({ ...l });
    if (!m[2]) return uma(() => ({ ...troca({ descricao: r.data!.descricao as string, valor: r.data!.valor as number }) }));
    if (m[2] === 'baixar') {
      if (!chaves.has(c + chave) && l.status === 'liquidado') return recusa(409, 'estado', 'Este lançamento já foi pago.');
      return uma(() => { const v = r.data!.valor_pago as number; baixas.push({ id: l.id, valor: v }); return { ...troca({ status: 'liquidado', pago_em: r.data!.pago_em as string, valor: v }) }; });
    }
    if (m[2] === 'estornar') return uma(() => ({ ...troca({ status: 'aberto', pago_em: null }) }));
    if (m[2] === 'excluir') return uma(() => ({ ...troca({ excluido: true, motivo_exclusao: r.data!.motivo as string }) }));
    if (m[2] === 'reativar') return uma(() => ({ ...troca({ excluido: false, motivo_exclusao: null }) }));
    if (m[2] === 'pedir-aprovacao') return uma(() => ({ ...troca({ aprovacao: 'pendente' }) }));
  }
  if (c.endsWith('/pagamentos/referencias')) return ok({ itens: [{ tipo: 'pedido', id: 7, rotulo: 'Pedido #7', cliente: 'ACME', valor: 250 }] });
  if (c.endsWith('/pagamentos')) {
    if (r.method === 'POST') { const p = { id: 50, descricao: 'Pedido #7', valor: 250, status: 'pendente', metodo: 'pix', vencimento: HOJE, pago_em: null, link: 'https://pg.test/50' }; cobrancas.push(p); return ok(p, 201); }
    return ok({ itens: cobrancas, contadores: { todos: cobrancas.length, pendente: 0, pago: 0, vencido: 0, cancelado: 0 }, pagina: 1, tem_mais: false, pode_gerar: true, pode_cancelar: true });
  }
  if (/\/pagamentos\/\d+\/cancelar$/.test(c)) { cobrancas = cobrancas.map((p) => ({ ...p, status: 'cancelado' })); return ok(cobrancas[0]); }
  throw new Error('rota sem resposta: ' + r.method + ' ' + c);
}

let tela: HTMLElement; let raiz: Root; let avisos: string[];
const espera = (ms = 15) => act(async () => { await new Promise((x) => setTimeout(x, ms)); });
const abrir = async (el: ReactElement) => { tela = document.createElement('div'); document.body.append(tela); raiz = createRoot(tela); await act(async () => raiz.render(el)); await espera(); };
const abrirFinanceiro = () => abrir(<Financeiro avisar={(t) => avisos.push(t)} />);
const texto = () => tela.textContent!.replace(/\u00a0/g, ' ');
const botao = (t: string | RegExp) => [...tela.querySelectorAll('button')].filter((b) => (typeof t === 'string' ? b.textContent!.trim() === t : t.test(b.textContent!))).at(-1);
const tocar = async (t: string | RegExp) => { const b = botao(t); if (!b) throw new Error(`sem botão ${t} em: ${texto().slice(0, 500)}`); await act(async () => b.click()); await espera(); };
const voltar = async () => { await act(async () => tela.querySelector<HTMLButtonElement>('.pd-dhead .pd-voltar')!.click()); await espera(); };
const digitar = async (sel: string, v: string) => {
  const e = tela.querySelector<HTMLInputElement | HTMLSelectElement>(sel)!;
  await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value')!.set!.call(e, v); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
};
const enviados = (fim: string, metodo = 'POST') => (erp.pedidos as Pedido[]).filter((r) => r.method === metodo && new URL(r.url).pathname.endsWith(fim));
const lancar = async (descricao = 'Venda X') => { await digitar('#nl-descricao', descricao); await digitar('#nl-valor', '1.234,56'); await digitar('#nl-venc', '2031-02-10'); await digitar('#nl-plano', '1.1'); await tocar('Lançar a receber'); };
const caiDepoisDeGravar = (fim: string) => antes.push({ uma: true, se: (r) => r.method === 'POST' && r.url.endsWith(fim), resp: (r) => { gravar(r); throw new Error('timeout'); } });

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  erp.pedidos.length = 0; erp.responder = servidor as (r: unknown) => unknown;
  antes = []; banco = [lanc()]; chaves = new Map(); baixas = []; avisos = []; limparPendente();
  cobrancas = [{ id: 40, descricao: 'Pedido #4', valor: 90, status: 'pendente', metodo: 'boleto', vencimento: HOJE, pago_em: null, link: 'https://pg.test/40' }];
});
afterEach(async () => { await act(async () => raiz?.unmount()); document.body.innerHTML = ''; });

it('Hoje abre com os totais, paga o valor cheio e a conta sai da lista', async () => {
  await abrirFinanceiro();
  expect(texto()).toContain('Pagar hojeR$ 1.000,00');
  await tocar('Pagar');
  await digitar('#ld-conta', '3'); await digitar('#ld-forma', 'Pix');
  await tocar('Confirmar pagamento');
  expect(enviados('/baixar')[0].data).toMatchObject({ valor_pago: 1000, pago_em: HOJE, conta_id: 3, forma_pagamento: 'Pix', vencimento_restante: null });
  expect(avisos).toEqual([`Pago em ${HOJE.split('-').reverse().join('/')}.`]);
  await voltar();
  expect(texto()).toContain('Nada para resolver hoje');
});

it('pagar uma parte pede o vencimento do restante antes de enviar', async () => {
  await abrirFinanceiro(); await tocar('Pagar'); await digitar('#ld-valor', '234,56');
  expect(texto()).toContain('O restante de R$ 765,44');
  await digitar('#ld-venc-resto', ''); await tocar('Confirmar parcial');
  expect(enviados('/baixar')).toHaveLength(0);
  await digitar('#ld-venc-resto', '2031-03-01'); await tocar('Confirmar parcial');
  expect(enviados('/baixar')[0].data).toMatchObject({ valor_pago: 234.56, vencimento_restante: '2031-03-01' });
});

it('dois toques seguidos em Confirmar dão uma baixa só', async () => {
  await abrirFinanceiro(); await tocar('Pagar');
  const b = botao('Confirmar pagamento')!;
  await act(async () => { b.click(); b.click(); }); await espera();
  expect(new Set(enviados('/baixar').map((r) => r.headers['Idempotency-Key'])).size).toBe(1);
  expect(baixas).toEqual([{ id: 1, valor: 1000 }]);
});

it('rede cai depois de o servidor gravar a baixa: avisa, e confirmar de novo não paga duas vezes', async () => {
  await abrirFinanceiro(); await tocar('Pagar'); caiDepoisDeGravar('/baixar');
  await tocar('Confirmar pagamento');
  expect(texto()).toContain('Sem conexão com o servidor');
  await tocar('Confirmar pagamento');
  expect(baixas).toHaveLength(1);
  expect(texto()).toContain('Pago');
});

it('lançamento sem resposta: fechar recarrega a lista, voltar traz o digitado e reenviar não cria outro', async () => {
  banco = [];
  await abrirFinanceiro(); await tocar('+ Novo'); caiDepoisDeGravar('/lancamentos');
  await lancar();
  expect(avisos.at(-1)).toContain('Sem conexão');
  const lidas = enviados('/financeiro', 'GET').length;
  await tocar('Cancelar');
  expect(enviados('/financeiro', 'GET').length).toBe(lidas + 1);
  await tocar('Lançamentos');
  expect(texto()).toContain('Venda X'); // o que o servidor gravou aparece sem reabrir o app

  await tocar('+ Novo');
  expect(texto()).toContain('O último envio ficou sem resposta');
  expect(tela.querySelector<HTMLInputElement>('#nl-valor')!.value).toBe('1.234,56');
  await tocar('Lançar a receber');
  expect(new Set(enviados('/lancamentos').map((r) => r.headers['Idempotency-Key'])).size).toBe(1);
  expect(banco).toHaveLength(1);
  expect(lancamentoPendente()).toBeNull();
});

it('lançamento sem resposta: "Começar outro" limpa o formulário e usa chave nova; sair da conta esquece', async () => {
  banco = [];
  await abrirFinanceiro(); await tocar('+ Novo'); caiDepoisDeGravar('/lancamentos'); await lancar(); await tocar('Cancelar'); await tocar('+ Novo');
  await tocar('Começar outro');
  expect(tela.querySelector<HTMLInputElement>('#nl-descricao')!.value).toBe('');
  await lancar('Venda Y');
  expect(new Set(enviados('/lancamentos').map((r) => r.headers['Idempotency-Key'])).size).toBe(2);
  expect(banco.map((l) => l.descricao)).toEqual(['Venda X', 'Venda Y']);

  await tocar('+ Novo'); antes.push({ uma: true, se: (r) => r.method === 'POST', resp: () => ok('fora', 503) }); await lancar('Venda Z');
  expect(lancamentoPendente()).not.toBeNull();
  await sair();
  expect(lancamentoPendente()).toBeNull();
});

it('Voltar no meio do envio: "+ Novo" traz o mesmo lançamento, reenviar não duplica, e a resposta atrasada não fecha a tela aberta', async () => {
  banco = [];
  let responder = () => {};
  antes.push({ uma: true, se: (r) => r.method === 'POST' && r.url.endsWith('/lancamentos'), resp: (r) => { const v = gravar(r); return new Promise((ok) => { responder = () => ok(v); }); } });
  await abrirFinanceiro(); await tocar('+ Novo'); await lancar(); await voltar();
  await tocar('+ Novo');
  expect(tela.querySelector<HTMLInputElement>('#nl-descricao')!.value).toBe('Venda X');
  const lidas = enviados('/financeiro', 'GET').length;
  await act(async () => responder()); await espera();
  expect(enviados('/financeiro', 'GET').length).toBe(lidas + 1); // a lista atrás recarrega
  expect(tela.querySelector('#nl-descricao')).not.toBeNull(); // segue aberta, com o que a pessoa vê
  await tocar('Lançar a receber');
  expect(new Set(enviados('/lancamentos').map((r) => r.headers['Idempotency-Key'])).size).toBe(1);
  expect(banco).toHaveLength(1);
  expect(lancamentoPendente()).toBeNull();
});

it('depois de um envio sem resposta, recusa que não fala do lançamento (429) mantém a chave', async () => {
  banco = [];
  await abrirFinanceiro(); await tocar('+ Novo'); caiDepoisDeGravar('/lancamentos'); await lancar();
  antes.push({ uma: true, se: (r) => r.method === 'POST', resp: () => recusa(429, 'limite', 'Muitos pedidos. Espere um pouco.') });
  await tocar('Lançar a receber');
  expect(lancamentoPendente()).not.toBeNull();
  await tocar('Lançar a receber');
  expect(new Set(enviados('/lancamentos').map((r) => r.headers['Idempotency-Key'])).size).toBe(1);
  expect(banco).toHaveLength(1);
});

it('lançamento recusado pelo ERP mostra o erro no campo e não fica como envio pendente', async () => {
  await abrirFinanceiro(); await tocar('+ Novo');
  antes.push({ uma: true, se: (r) => r.method === 'POST', resp: () => recusa(422, 'validacao', 'Confira os campos.', { descricao: 'Descrição repetida.' }) });
  await lancar();
  expect(texto()).toContain('Descrição repetida.');
  expect(lancamentoPendente()).toBeNull();
});

it('valor mudado por quem não é o dono: diz que espera o dono e mostra o valor que ainda vale', async () => {
  await abrirFinanceiro(); await tocar(/^AluguelImobiliária/); await tocar('Alterar');
  antes.push({ uma: true, se: (r) => r.method === 'PATCH', resp: () => ok(lanc({ valor_pedido: 5000 })) });
  await digitar('#nl-valor', '5.000,00'); await tocar('Salvar alterações');
  expect(texto()).toContain('R$ 5.000,00');
  await tocar('Confirmar');
  expect(avisos).toEqual(['O valor novo espera o dono confirmar. O resto foi salvo.']);
  expect(texto()).toContain('Valor novo espera o donoPedido: R$ 5.000,00. Até ele confirmar, vale R$ 1.000,00.');
});

it('alterar pelo dono salva direto, sem o aviso de espera', async () => {
  await abrirFinanceiro(); await tocar(/^AluguelImobiliária/); await tocar('Alterar');
  await digitar('#nl-valor', '1200'); await tocar('Salvar alterações'); await tocar('Confirmar');
  expect(enviados('/lancamentos/1', 'PATCH')[0].data).toMatchObject({ valor: 1200, plano_codigo: '2.1' });
  expect(avisos).toEqual(['Alterações salvas.']);
  expect(texto()).not.toContain('espera o dono');
});

it('pagamento que espera aprovação não oferece Pagar; pedir aprovação trava', async () => {
  banco = [lanc({ aprovacao: 'pendente' }), lanc({ id: 2, descricao: 'Luz' })];
  await abrirFinanceiro();
  expect([...tela.querySelectorAll('.fd-acao')]).toHaveLength(1);
  expect(texto()).toContain('Espera aprovação');
  await tocar(/^Luz/); await tocar(/Pedir aprovação/);
  expect(texto()).toContain('O botão de pagar volta quando o pagamento for aprovado.');
  expect(botao('Pagar')).toBeUndefined();
});

it('retornar, excluir com motivo e reativar pedem confirmação e mandam uma ação cada', async () => {
  banco = [lanc({ status: 'liquidado', pago_em: HOJE })];
  await abrirFinanceiro(); await tocar('Lançamentos');
  await act(async () => tela.querySelector<HTMLInputElement>('input[aria-label="Pagas"]')!.click()); await espera();
  await tocar(/^AluguelImobiliária/);
  await tocar('Retornar a pagar'); expect(enviados('/estornar')).toHaveLength(0);
  await tocar('Retornar a pagar'); expect(enviados('/estornar')).toHaveLength(1);
  await tocar('Excluir'); await digitar('#ld-motivo', 'duplicado'); await tocar('Excluir');
  expect(enviados('/excluir')[0].data).toEqual({ motivo: 'duplicado' });
  expect(texto()).toContain('Excluído: duplicado');
  await tocar(/^Reativar/); await tocar(/^Reativar/);
  expect(enviados('/reativar')).toHaveLength(1);
  expect(avisos.at(-1)).toBe('Lançamento reativado.');
});

it('comprovante escolhido da galeria sobe uma vez e aparece no lançamento', async () => {
  await abrirFinanceiro(); await tocar(/^AluguelImobiliária/); await tocar('Da galeria');
  expect(enviados('/anexos')).toHaveLength(1);
  expect(avisos).toEqual(['Comprovante guardado.']);
  expect(tela.querySelectorAll('.anx-item')).toHaveLength(1);
});

it('Copiar Pix copia o código do lançamento a receber', async () => {
  const copiado: string[] = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { copiado.push(t); } } });
  banco = [lanc({ tipo: 'receber', meio_de_pagar: { pix_copia_cola: 'PIX-1', linha_digitavel: null, boleto_url: null } })];
  await abrirFinanceiro(); await tocar(/^AluguelImobiliária/); await tocar('Copiar Pix');
  expect(copiado).toEqual(['PIX-1']);
  expect(avisos).toEqual(['Pix copiado.']);
});

it('interromper uma recorrência pede confirmação', async () => {
  await abrirFinanceiro(); await tocar('Recorrências');
  await tocar('Interromper'); expect(enviados('/interromper')).toHaveLength(0);
  await tocar('Interromper'); expect(enviados('/interromper')).toHaveLength(1);
  expect(avisos).toEqual(['Recorrência interrompida. Os lançamentos já criados continuam.']);
});

it('sem permissão: a tela diz isso em vez de ficar vazia', async () => {
  antes.push({ se: () => true, resp: () => recusa(403, 'sem_permissao', 'x') });
  await abrirFinanceiro();
  expect(texto()).toContain('Seu usuário não tem acesso ao Financeiro.');
});

it('sessão vencida: a leitura recusada leva ao login', async () => {
  const expirou = vi.fn(); quandoExpirar(expirou);
  antes.push({ se: () => true, resp: () => recusa(401, 'nao_autenticado', 'x') });
  await abrirFinanceiro();
  expect(expirou).toHaveBeenCalled();
});

it('Pagamentos: gera o link do documento escolhido sem mandar valor, e só cancela com motivo', async () => {
  await abrir(<Pagamentos avisar={(t) => avisos.push(t)} />);
  await tocar('+ Link');
  expect(botao('Escolha o pedido ou orçamento')!.disabled).toBe(true);
  await act(async () => tela.querySelector<HTMLButtonElement>('.pg-ref')!.click());
  await tocar('Gerar link de R$\u00a0250,00');
  expect(enviados('/pagamentos')[0].data).toEqual({ referencia: { tipo: 'pedido', id: 7 }, metodo: 'qualquer', vencimento_dias: 7 });

  await act(async () => tela.querySelector<HTMLButtonElement>('.pg-perigo')!.click());
  expect(botao('Cancelar cobrança')!.disabled).toBe(true);
  await digitar('#pg-motivo', 'cliente pagou na loja'); await tocar('Cancelar cobrança');
  expect(enviados('/cancelar')[0].data).toEqual({ motivo: 'cliente pagou na loja' });
});

// ── Lacunas conhecidas (relatadas em 2026-12-23, sem conserto pedido). `it.fails` passa enquanto o defeito existe e fica
// vermelho no dia do conserto, para a marca sair junto.

it.fails('LACUNA · pagou e a atualização falhou: a tela avisa que os números estão velhos', async () => {
  await abrirFinanceiro(); await tocar('Pagar'); await tocar('Confirmar pagamento');
  antes.push({ se: () => true, resp: () => ok('fora', 503) });
  await voltar();
  expect(texto()).toMatch(/desatualizad|não foi possível/i);
});

it.fails('LACUNA · a lista falhou e o dia carregou: Pagar abre o lançamento', async () => {
  antes.push({ se: (r) => /\/financeiro\?/.test(r.url), resp: () => ok('fora', 503) });
  await abrirFinanceiro(); await tocar('Pagar');
  expect(texto()).toContain('Confirmar pagamento');
});

it.fails('LACUNA · o valor subiu no ERP com a tela aberta: a recusa aparece', async () => {
  await abrirFinanceiro(); await tocar('Pagar');
  antes.push({ uma: true, se: (r) => r.url.endsWith('/baixar'), resp: () => recusa(422, 'validacao', 'x', { vencimento_restante: 'Escolha o vencimento do restante.' }) });
  await tocar('Confirmar pagamento');
  expect(texto()).toContain('Escolha o vencimento do restante.');
});

it.fails('LACUNA · os comprovantes falharam ao carregar: a seção diz isso em vez de sumir', async () => {
  antes.push({ se: (r) => r.url.endsWith('/anexos'), resp: () => ok('fora', 503) });
  await abrirFinanceiro(); await tocar(/^AluguelImobiliária/);
  expect(texto()).toContain('Comprovantes');
});

it.fails('LACUNA · valor com ponto de milhar fora do lugar é recusado', async () => {
  const { lerValor } = await import('../financeiro-filtros');
  expect([lerValor('0.500'), lerValor('1e3'), lerValor('1.23,45')]).toEqual([null, null, null]);
});
