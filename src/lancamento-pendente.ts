// Novo lançamento enviado e sem resposta (rede caiu, 5xx, ainda gravando): o servidor pode ter gravado. Guarda o que foi
// digitado e a Idempotency-Key daquele envio, para fechar a tela e voltar não virar um segundo lançamento.
// Só na memória, para não deixar dado de cliente no aparelho: some ao sair da conta e ao fechar o app.
import type { FormLancamento } from './lancamento-regras';

export interface LancamentoPendente { form: FormLancamento; chave: { sig: string; valor: string } }

let pendente: LancamentoPendente | null = null;
export const lancamentoPendente = () => pendente;
export const guardarPendente = (p: LancamentoPendente) => { pendente = p; };
export const limparPendente = () => { pendente = null; };
