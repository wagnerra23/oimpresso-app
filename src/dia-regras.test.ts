import { describe, expect, it } from 'vitest';
import { diaCurto, diaLivre, diaPorExtenso, diasEntre, textoAtraso, textoVencimento, travaPagamento } from './dia-regras';
import { demo } from './demo';
import type { LancamentoDetalhe, ListaAnexosOs, ListaPagamentos, PainelDia } from './api';

describe('datas do dia', () => {
  it('conta dias corridos, inclusive na virada do ano', () => {
    expect(diasEntre('2026-12-23', '2026-12-23')).toBe(0);
    expect(diasEntre('2026-12-31', '2027-01-01')).toBe(1);
    expect(diasEntre('2027-01-02', '2026-12-31')).toBe(-2);
  });
  it('escreve o dia como se fala', () => {
    expect(diaPorExtenso('2026-12-23')).toBe('quarta, 23 de dezembro');
    expect(diaCurto('2026-12-24', '2026-12-23')).toBe('Amanhã');
    expect(diaCurto('2026-12-26', '2026-12-23')).toBe('sábado 26/12');
  });
  it('diz quando vence ou venceu', () => {
    const t = (v: string | null) => textoVencimento(v, '2026-12-23');
    expect([t('2026-12-23'), t('2026-12-22'), t('2026-12-11'), t('2026-12-24'), t('2026-12-30'), t(null)])
      .toEqual(['Vence hoje', 'Venceu ontem', 'Venceu há 12 dias', 'Vence amanhã', 'Vence em 7 dias', 'Sem vencimento']);
    expect(textoAtraso(1, '2026-12-22', '2026-12-23')).toBe('1 título, há 1 dia');
    expect(textoAtraso(3, '2026-11-11', '2026-12-23')).toBe('3 títulos, o mais antigo há 42 dias');
  });
  it('só pendente e rejeitado travam o pagamento, como no ERP', () => {
    expect([travaPagamento('pendente'), travaPagamento('rejeitado'), travaPagamento('aprovado'), travaPagamento(null), travaPagamento(undefined)])
      .toEqual([true, true, false, false, false]);
  });
});

// A demo imita o ERP: estes testes garantem que a prévia não mostra um caminho que o ERP recusaria.
describe('visão do dia na demo', () => {
  const dia = () => demo.chamar<PainelDia>('GET', '/api/app/financeiro/hoje');
  const det = (id: number) => demo.chamar<LancamentoDetalhe>('GET', `/api/app/financeiro/lancamentos/${id}`);
  const acao = (id: number, a: string, corpo: unknown, chave: string) =>
    demo.chamar<LancamentoDetalhe>('POST', `/api/app/financeiro/lancamentos/${id}/${a}`, corpo, { 'Idempotency-Key': chave });

  it('os totais batem com os itens, e o que é de outro dia fica fora', async () => {
    const d = await dia();
    expect(diaLivre(d)).toBe(false);
    const soma = (l: Array<{ valor: number }>) => Math.round(l.reduce((s, x) => s + Math.round(x.valor * 100), 0)) / 100;
    expect(soma(d.pagar!.itens)).toBe(Math.round((d.pagar!.hoje.total + d.pagar!.atrasado.total) * 100) / 100);
    expect(soma(d.receber!.itens)).toBe(d.receber!.hoje.total);
    expect(d.receber!.itens.every((l) => l.vencimento === d.hoje)).toBe(true);
    expect(soma(d.clientes_em_atraso.map((c) => ({ valor: c.total })))).toBe(d.receber!.atrasado.total);
    d.clientes_em_atraso.forEach((c) => expect(soma(c.itens)).toBe(c.total));
    expect(d.proximos.every((p) => p.data > d.hoje && diasEntre(d.hoje, p.data) <= 7)).toBe(true);
  });

  it('pagamento esperando aprovação não se paga, e pedir de novo não muda nada', async () => {
    const l = await det(916);
    expect(l.aprovacao).toBe('pendente');
    const corpo = { valor_pago: l.valor, pago_em: (await dia()).hoje, conta_id: 1, forma_pagamento: 'Pix' };
    await expect(acao(916, 'baixar', corpo, 'k1')).rejects.toMatchObject({ status: 409, codigo: 'estado' });
    expect((await acao(916, 'pedir-aprovacao', undefined, 'k2')).aprovacao).toBe('pendente');
  });

  it('pedir aprovação trava o pagamento; título a receber não pede aprovação', async () => {
    expect((await det(915)).aprovacao).toBeNull();
    expect((await acao(915, 'pedir-aprovacao', undefined, 'k3')).aprovacao).toBe('pendente');
    await expect(acao(901, 'pedir-aprovacao', undefined, 'k4')).rejects.toMatchObject({ status: 409 });
  });

  it('comprovante enviado aparece na lista, e a mesma chave não duplica', async () => {
    const partes = [{ key: 'arquivo', value: btoa('foto'), type: 'base64File', fileName: 'CAM_1.jpg', contentType: 'image/jpeg' }, { key: 'origem', value: 'camera', type: 'string' }];
    const lista = () => demo.chamar<ListaAnexosOs>('GET', '/api/app/financeiro/lancamentos/907/anexos');
    const antes = (await lista()).itens.length;
    const enviar = () => demo.chamar('POST', '/api/app/financeiro/lancamentos/907/anexos', partes, { 'Idempotency-Key': 'k5' });
    await enviar(); await enviar();
    expect((await lista()).itens.length).toBe(antes + 1);
  });

  it('cancelar cobrança sem motivo é recusado (o ERP exige desde 2026-12-11)', async () => {
    const l = await demo.chamar<ListaPagamentos>('GET', '/api/app/pagamentos?status=pendente&pagina=1');
    const id = l.itens[0].id;
    await expect(demo.chamar('POST', `/api/app/pagamentos/${id}/cancelar`)).rejects.toMatchObject({ status: 422, codigo: 'motivo_obrigatorio' });
    expect(await demo.chamar('POST', `/api/app/pagamentos/${id}/cancelar`, { motivo: 'Cliente pagou na loja' })).toMatchObject({ status: 'cancelado' });
  });
});
