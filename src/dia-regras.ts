// Financeiro · Hoje (tela 06): textos e regras puras da visão do dia. Os números vêm prontos do ERP
// (GET /api/app/financeiro/hoje); aqui nada soma valor de título. Datas em AAAA-MM-DD, comparadas como texto.
import type { Aprovacao, PainelDia } from './api';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const utc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

/** Dias corridos de `de` até `ate` (negativo se `ate` vem antes). Em UTC: o horário de verão não muda a conta. */
export const diasEntre = (de: string, ate: string): number => Math.round((utc(ate) - utc(de)) / 86_400_000);

/** "quarta, 23 de dezembro". */
export const diaPorExtenso = (iso: string): string => `${DIAS[new Date(utc(iso)).getUTCDay()]}, ${Number(iso.slice(8, 10))} de ${MESES[Number(iso.slice(5, 7)) - 1]}`;

/** Linha dos próximos dias: "Amanhã", ou "sexta 25/12". */
export const diaCurto = (iso: string, hoje: string): string =>
  (diasEntre(hoje, iso) === 1 ? 'Amanhã' : `${DIAS[new Date(utc(iso)).getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`);

/** Quando vence, para quem está decidindo agora: "Vence hoje", "Venceu ontem", "Venceu há 12 dias". */
export function textoVencimento(vencimento: string | null, hoje: string): string {
  if (!vencimento) return 'Sem vencimento';
  const d = diasEntre(vencimento, hoje);
  if (d === 0) return 'Vence hoje';
  if (d === 1) return 'Venceu ontem';
  if (d > 1) return `Venceu há ${d} dias`;
  return d === -1 ? 'Vence amanhã' : `Vence em ${-d} dias`;
}

/** "3 títulos, o mais antigo há 42 dias". */
export function textoAtraso(qtd: number, desde: string, hoje: string): string {
  const d = Math.max(1, diasEntre(desde, hoje));
  const ha = `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
  return qtd === 1 ? `1 título, ${ha}` : `${qtd} títulos, o mais antigo ${ha}`;
}

/** Pagamento que o ERP recusa por falta de aprovação (Titulo::bloqueioDePagamento): pendente ou rejeitado. */
export const travaPagamento = (a: Aprovacao | null | undefined): boolean => a === 'pendente' || a === 'rejeitado';

/** Nada vence hoje, nada atrasado e nada nos próximos dias. */
export const diaLivre = (d: PainelDia): boolean =>
  !d.pagar?.itens.length && !d.receber?.itens.length && d.clientes_em_atraso.length === 0 && d.proximos.length === 0;
