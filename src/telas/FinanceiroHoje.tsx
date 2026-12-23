// Financeiro · Hoje: o que pede ação agora, na ordem em que se resolve. Pagar (hoje e atrasado), receber hoje, clientes em
// atraso e os próximos 7 dias. Números prontos do ERP (GET /api/app/financeiro/hoje); tocar abre o lançamento, e o
// botão abre já na baixa. Só leitura: nada muda por esta tela.
import { useState } from 'react';
import type { ClienteEmAtraso, Lancamento, PainelDia } from '../api';
import { diaCurto, diaLivre, diaPorExtenso, textoAtraso, textoVencimento, travaPagamento } from '../dia-regras';
import { reais } from './Pedidos';

const vencido = (l: Lancamento, hoje: string) => !!l.vencimento && l.vencimento < hoje;

export function FinanceiroHoje({ dia, abrir, verTodos }: {
  dia: PainelDia;
  /** `baixar`: abre o lançamento já no formulário de receber ou pagar. */
  abrir: (id: number, baixar?: boolean) => void;
  /** Lista completa do lado, na aba Lançamentos. `atrasados`: só o que venceu antes de hoje. */
  verTodos: (tipo: 'receber' | 'pagar', atrasados?: boolean) => void;
}) {
  const { pagar, receber, hoje } = dia;
  const qtdPagar = pagar ? pagar.hoje.qtd + pagar.atrasado.qtd : 0;
  return (
    <div className="pd-corpo">
      <section className="fd-topo" aria-label="Resumo do dia">
        <h2>{diaPorExtenso(hoje)}</h2>
        <div className="fd-lados">
          {pagar && <Lado rotulo="Pagar hoje" valor={pagar.hoje.total} atrasado={pagar.atrasado.total} tom="neg" />}
          {receber && <Lado rotulo="Receber hoje" valor={receber.hoje.total} atrasado={receber.atrasado.total} tom="pos" />}
        </div>
      </section>

      {diaLivre(dia) && <div className="p4-vazio"><b>Nada para resolver hoje</b><span>Nenhuma conta vence hoje nem nos próximos 7 dias.</span></div>}

      {pagar && pagar.itens.length > 0 && (
        <>
          <Titulo texto="Para pagar" qtd={qtdPagar} />
          {pagar.itens.map((l) => <Cartao key={l.id} l={l} hoje={hoje} abrir={abrir} pode={pagar.pode_baixar} />)}
          {qtdPagar > pagar.itens.length && <VerTodos texto={`Ver as ${qtdPagar} contas a pagar`} aoTocar={() => verTodos('pagar')} />}
        </>
      )}

      {receber && receber.itens.length > 0 && (
        <>
          <Titulo texto="Para receber hoje" qtd={receber.hoje.qtd} />
          {receber.itens.map((l) => <Cartao key={l.id} l={l} hoje={hoje} abrir={abrir} pode={receber.pode_baixar} />)}
          {receber.hoje.qtd > receber.itens.length && <VerTodos texto={`Ver as ${receber.hoje.qtd} contas a receber`} aoTocar={() => verTodos('receber')} />}
        </>
      )}

      {receber && dia.clientes_em_atraso.length > 0 && (
        <>
          <Titulo texto="Clientes em atraso" qtd={dia.clientes_total} />
          <div className="p4-lista">
            {dia.clientes_em_atraso.map((c, i) => <Cliente key={c.parte_id ?? `s${i}`} c={c} hoje={hoje} abrir={abrir} />)}
          </div>
          <VerTodos texto="Ver todos os títulos em atraso" aoTocar={() => verTodos('receber', true)} />
        </>
      )}

      {dia.proximos.length > 0 && (
        <>
          <Titulo texto="Próximos 7 dias" />
          <table className="fd-dias">
            <thead><tr><th scope="col">Dia</th>{receber && <th scope="col">Entra</th>}{pagar && <th scope="col">Sai</th>}</tr></thead>
            <tbody>
              {dia.proximos.map((p) => (
                <tr key={p.data}>
                  <th scope="row">{diaCurto(p.data, hoje)}</th>
                  {receber && <td className={p.entra ? 'pos' : 'zero'}>{p.entra ? reais(p.entra) : '–'}</td>}
                  {pagar && <td className={p.sai ? 'neg' : 'zero'}>{p.sai ? reais(p.sai) : '–'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

function Lado({ rotulo, valor, atrasado, tom }: { rotulo: string; valor: number; atrasado: number; tom: 'pos' | 'neg' }) {
  return (
    <div>
      <small>{rotulo}</small>
      <b className={valor ? tom : 'zero'}>{reais(valor)}</b>
      <span className={atrasado ? 'fd-atraso' : 'fd-emdia'}>{atrasado ? `${reais(atrasado)} em atraso` : 'Nada em atraso'}</span>
    </div>
  );
}

const Titulo = ({ texto, qtd }: { texto: string; qtd?: number }) => <h3 className="fd-titulo">{texto}{qtd !== undefined && <span>{qtd}</span>}</h3>;

const VerTodos = ({ texto, aoTocar }: { texto: string; aoTocar: () => void }) => <button className="p4-link fd-todos" onClick={aoTocar}>{texto}<i aria-hidden="true">›</i></button>;

function Cartao({ l, hoje, abrir, pode }: { l: Lancamento; hoje: string; abrir: (id: number, baixar?: boolean) => void; pode: boolean }) {
  const recebe = l.tipo === 'receber';
  const travado = travaPagamento(l.aprovacao);
  return (
    <article className="fd-cartao">
      <button className="fd-abrir" onClick={() => abrir(l.id)} aria-label={`${l.descricao}, ${reais(l.valor)}, ${textoVencimento(l.vencimento, hoje)}`}>
        <span className="fd-txt"><b>{l.descricao}</b>{l.parte && <small>{l.parte}</small>}</span>
        <span className="fd-valor">{reais(l.valor)}</span>
      </button>
      <div className="fd-pe">
        <span className={vencido(l, hoje) ? 'fd-venceu' : undefined}>{textoVencimento(l.vencimento, hoje)}{l.forma_pagamento ? ` · ${l.forma_pagamento}` : ''}</span>
        {travado
          ? <em className={l.aprovacao === 'rejeitado' ? 'fd-selo nao' : 'fd-selo'}>{l.aprovacao === 'rejeitado' ? 'Não aprovado' : 'Espera aprovação'}</em>
          : pode && <button className="oi-btn primary fd-acao" onClick={() => abrir(l.id, true)}>{recebe ? 'Receber' : 'Pagar'}</button>}
      </div>
    </article>
  );
}

function Cliente({ c, hoje, abrir }: { c: ClienteEmAtraso; hoje: string; abrir: (id: number) => void }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="fd-cliente">
      <button aria-expanded={aberto} onClick={() => (c.itens.length === 1 && c.qtd === 1 ? abrir(c.itens[0].id) : setAberto((x) => !x))}>
        <span className="fd-txt"><b>{c.parte ?? 'Sem cliente'}</b><small>{textoAtraso(c.qtd, c.desde, hoje)}</small></span>
        <span className="fd-valor">{reais(c.total)}</span>
        <i aria-hidden="true" className={aberto ? 'on' : undefined}>›</i>
      </button>
      {aberto && (
        <ul>
          {c.itens.map((t) => (
            <li key={t.id}>
              <button onClick={() => abrir(t.id)}>
                <span className="fd-txt">{t.descricao}<small>{textoVencimento(t.vencimento, hoje)}</small></span>
                <span className="fd-valor">{reais(t.valor)}</span>
              </button>
            </li>
          ))}
          {c.qtd > c.itens.length && <li className="fd-mais">Mais {c.qtd - c.itens.length} na lista de títulos em atraso.</li>}
        </ul>
      )}
    </div>
  );
}
