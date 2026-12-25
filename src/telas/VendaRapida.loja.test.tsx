// @vitest-environment jsdom
// Escolher a loja na venda rápida, contra um ERP falso: preço, estoque e a venda seguem a loja escolhida.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

interface Pedido { method: string; url: string; data?: Record<string, unknown> }
const erp = vi.hoisted(() => ({ responder: (_: unknown): unknown => null, pedidos: [] as unknown[], guardado: {} as Record<string, string> }));
vi.mock('@capacitor/core', async (o) => ({ ...(await o() as object), CapacitorHttp: { request: async (r: unknown) => { erp.pedidos.push(r); return erp.responder(r); } } }));
vi.mock('@capacitor/preferences', () => ({ Preferences: {
  get: async ({ key }: { key: string }) => ({ value: erp.guardado[key] ?? null }),
  set: async ({ key, value }: { key: string; value: string }) => { erp.guardado[key] = value; },
  remove: async ({ key }: { key: string }) => { delete erp.guardado[key]; },
} }));
vi.mock('../biometria', () => ({ marcarDesligada: async () => {} }));
vi.mock('../rede', async (o) => ({ ...(await o() as object), deveRetentar: () => false }));

const { VendaRapida } = await import('./VendaRapida');
const PRECO: Record<number, number> = { 1: 10, 2: 12 };
let lojas = [{ id: 1, nome: 'Loja Centro' }, { id: 2, nome: 'Loja Shopping' }];
const ok = (data: unknown, status = 200) => ({ status, data, headers: {} });
const pedidos = () => erp.pedidos as Pedido[];
function servidor(r: Pedido) {
  const u = new URL(r.url);
  const pedida = r.method === 'GET' ? u.searchParams.get('loja_id') : r.data?.loja_id;
  const loja = Number(pedida ?? lojas[0].id);
  if (!lojas.some((l) => l.id === loja)) return ok({ erro: 'sem_local', mensagem: 'Sem acesso.' }, 403);
  if (r.method === 'GET') return ok({ itens: [{ id: 5, nome: 'Caneca', categoria: null, preco: PRECO[loja], estoque: null }], loja_id: loja, lojas });
  return ok({ id: 1, numero: 'V-1', data: '2026-12-25T10:00:00-03:00', total: PRECO[loja], itens: [{ variacao_id: 5, nome: 'Caneca', quantidade: 1, preco_unitario: PRECO[loja], subtotal: PRECO[loja] }], metodo: 'PIX' }, 201);
}

let raiz: Root; let div: HTMLDivElement;
const esperar = () => act(async () => { await new Promise((k) => setTimeout(k, 20)); });
const botao = (t: string) => [...div.querySelectorAll('button')].find((b) => b.textContent?.includes(t));
const tocar = async (t: string) => { const b = botao(t); if (!b) throw new Error(`sem botão ${t}: ${div.textContent}`); await act(async () => { b.click(); }); await esperar(); };
const abrir = async () => { await act(async () => { raiz.render(<VendaRapida aoVoltar={() => {}} avisar={() => {}} online />); }); await esperar(); };

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  lojas = [{ id: 1, nome: 'Loja Centro' }, { id: 2, nome: 'Loja Shopping' }];
  erp.pedidos = []; erp.guardado = {}; erp.responder = (r) => servidor(r as Pedido);
  div = document.body.appendChild(document.createElement('div')); raiz = createRoot(div);
});
afterEach(async () => { await act(async () => raiz.unmount()); div.remove(); });

it('vende na loja escolhida, com o preço dela', async () => {
  await abrir();
  expect(div.textContent).toContain('Loja Centro');
  await tocar('Trocar');
  await tocar('Loja Shopping');
  await tocar('Buscar produto');
  await tocar('Caneca');
  await tocar('Cobrar');
  await tocar('Confirmar pagamento');
  const venda = pedidos().find((p) => p.method === 'POST')!;
  expect(venda.data).toMatchObject({ loja_id: 2, total_previsto: '12.00' });
  expect(div.textContent).toContain('Loja Shopping');
  expect(erp.guardado['oi.venda.loja']).toBe('2');
});

it('trocar de loja esvazia o carrinho montado com o preço da outra', async () => {
  await abrir();
  await tocar('Buscar produto'); await tocar('Caneca');
  expect(div.textContent).toContain('Caneca');
  await tocar('Trocar');
  expect(div.textContent).toContain('Trocar de loja esvazia o carrinho');
  await tocar('Loja Shopping');
  expect(div.textContent).toContain('Carrinho vazio');
});

it('lembra a última loja, e esquece a que a pessoa perdeu', async () => {
  erp.guardado['oi.venda.loja'] = '2';
  await abrir();
  expect(div.textContent).toContain('Loja Shopping');
  await act(async () => raiz.unmount()); raiz = createRoot(div);
  erp.guardado['oi.venda.loja'] = '9';
  await abrir();
  expect(div.textContent).toContain('Loja Centro');
  expect(erp.guardado['oi.venda.loja']).toBeUndefined();
});

it('com uma loja só, nada muda: sem escolha na tela e sem loja no pedido', async () => {
  lojas = [{ id: 1, nome: 'Loja Centro' }];
  await abrir();
  expect(botao('Trocar')).toBeUndefined();
  await tocar('Buscar produto'); await tocar('Caneca'); await tocar('Cobrar'); await tocar('Confirmar pagamento');
  expect(pedidos().find((p) => p.method === 'POST')!.data).not.toHaveProperty('loja_id');
});

it('sem resposta ao abrir, a busca descobre as lojas antes de mostrar preço', async () => {
  erp.guardado['oi.venda.loja'] = '2';
  let falhar = true;
  erp.responder = (r) => { if (falhar) { falhar = false; return ok({}, 503); } return servidor(r as Pedido); };
  await abrir();
  await tocar('Buscar produto'); await tocar('Caneca'); await tocar('Cobrar'); await tocar('Confirmar pagamento');
  expect(pedidos().find((p) => p.method === 'POST')!.data).toMatchObject({ loja_id: 2, total_previsto: '12.00' });
});
