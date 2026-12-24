// Financeiro — desenho v4 (tela 06), D16 Onda C. Só leitura: saldo do mês, contas e lançamentos em
// aberto (a receber / a pagar) ou liquidados no mês (extrato). Baixar título e pagar ficam na tela 15
// (Pagamentos), que mexe em valor e passa pela regra mestre. Mora dentro de Mais.
// Rota GET /api/app/financeiro, contrato §10.1 (ERP #8584).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ErroApi, FILTRO_FINANCEIRO, LANCAMENTO_ACOES, NOVO_LANCAMENTO, RECORRENCIAS, type AbaFinanceiro, type PainelDia, type PainelFinanceiro, type StatusLancamento } from '../api';
import { contarFiltros, FILTROS_VAZIOS, paramsFiltros, resumoFiltros, SITUACOES, type FiltrosFinanceiro, type Situacao } from '../financeiro-filtros';
import { useVoltar } from '../voltar';
import { reais } from './Pedidos';
import { FiltroFinanceiro } from './FiltroFinanceiro';
import { FinanceiroHoje } from './FinanceiroHoje';
import { lancamentoPendente } from '../lancamento-pendente';
import { NovoLancamento } from './NovoLancamento';
import { LancamentoDetalhe } from './LancamentoDetalhe';
import { Recorrencias } from './Recorrencias';

const ABAS: Array<{ id: AbaFinanceiro; label: string }> = [
  { id: 'receber', label: 'A receber' }, { id: 'pagar', label: 'A pagar' }, { id: 'extrato', label: 'Extrato' },
];
const STATUS: Record<StatusLancamento, { label: string; cor: string }> = {
  aberto: { label: 'Aberto', cor: 'var(--text-dim)' },
  vencido: { label: 'Vencido', cor: 'var(--danger)' },
  liquidado: { label: 'Liquidado', cor: 'var(--ok)' },
};
const dataCurta = (iso: string | null) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '—');
const VAZIO: Record<AbaFinanceiro, string> = {
  receber: 'Nada a receber em aberto.', pagar: 'Nada a pagar em aberto.', extrato: 'Nenhum lançamento liquidado neste mês.',
};

/** Cartão do lançamento: botão quando o detalhe está ligado, senão só leitura. */
const Cartao = LANCAMENTO_ACOES ? 'button' : 'article';

export function Financeiro({ voltar, avisar, abrirId }: { voltar?: ReactNode; avisar?: (texto: string, tom?: 'ok' | 'warn' | 'erro') => void; /** Abre direto o lançamento (vindo de um cartão da Jana). */ abrirId?: number }) {
  const [aba, setAba] = useState<AbaFinanceiro>('receber');
  // Com o filtro avançado ligado, as abas viram caixas de seleção (dá para juntar, ex.: A pagar + Pagas).
  const [situacoes, setSituacoes] = useState<Situacao[]>(['a_receber']);
  const consulta = FILTRO_FINANCEIRO ? situacoes : aba;
  const marcar = (id: Situacao) => setSituacoes((x) => (x.includes(id) ? x.filter((s) => s !== id) : SITUACOES.map((s) => s.id).filter((s) => s === id || x.includes(s))));
  const [dados, setDados] = useState<PainelFinanceiro | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [filtros, setFiltros] = useState<FiltrosFinanceiro>(FILTROS_VAZIOS);
  const [filtrando, setFiltrando] = useState(false);
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<number | null>(abrirId ?? null);
  useVoltar(aberto !== null, () => fecharDetalhe());
  // Tocar em "Receber"/"Pagar" na aba Hoje abre o lançamento já no formulário da baixa.
  const [jaBaixar, setJaBaixar] = useState(false);
  const abrir = (id: number, baixar = false) => { setJaBaixar(baixar); setAberto(id); };
  const [vista, setVista] = useState<'hoje' | 'lancamentos' | 'recorrencias'>('hoje');
  // Visão do dia. `null` com erro 404 = ERP anterior à rota: a aba some e a tela abre em Lançamentos, como antes.
  const [dia, setDia] = useState<PainelDia | null>(null);
  const [semHoje, setSemHoje] = useState(false);
  const [erroDia, setErroDia] = useState<string | null>(null);
  const carregarDia = useCallback(() => {
    setErroDia(null);
    api.financeiroHoje().then(setDia).catch((e) => {
      if (e instanceof ErroApi && e.status === 404) { setSemHoje(true); setVista((v) => (v === 'hoje' ? 'lancamentos' : v)); }
      else setErroDia(e instanceof ErroApi && e.codigo === 'sem_permissao' ? 'Seu usuário não tem acesso ao Financeiro.' : e instanceof Error ? e.message : 'Não foi possível carregar.');
    });
  }, []);
  useEffect(() => { carregarDia(); }, [carregarDia]);
  useVoltar(filtrando, () => setFiltrando(false));
  useVoltar(novo, () => fecharNovo());

  const [lendo, setLendo] = useState(true);
  // Troca rápida de aba: só a resposta do pedido mais recente entra na tela.
  const pedido = useRef(0);
  const carregar = useCallback(async (a: AbaFinanceiro | Situacao[], f: FiltrosFinanceiro) => {
    const n = ++pedido.current;
    setErro(null); setLendo(true);
    // Troca de aba mantém resumo e contas na tela; só a lista recarrega.
    setDados((d) => (d ? { ...d, itens: [], tem_mais: false } : null));
    try { const r = await api.financeiro(a, 1, paramsFiltros(f)); if (n === pedido.current) setDados(r); }
    catch (e) {
      if (n !== pedido.current) return;
      setDados(null);
      setErro(e instanceof ErroApi && e.codigo === 'sem_permissao' ? 'Seu usuário não tem acesso ao Financeiro.' : e instanceof Error ? e.message : 'Não foi possível carregar.');
    }
    finally { if (n === pedido.current) setLendo(false); }
  }, []);
  useEffect(() => { carregar(consulta, filtros); }, [consulta, filtros, carregar]);

  const mais = async () => {
    if (!dados) return;
    // Mesmo contador do carregar: se o filtro ou as caixas mudarem enquanto a página chega, ela é descartada.
    const n = pedido.current;
    setCarregandoMais(true);
    try {
      const prox = await api.financeiro(consulta, dados.pagina + 1, paramsFiltros(filtros));
      if (n !== pedido.current) return;
      setDados((d) => (d ? { ...prox, itens: [...d.itens, ...prox.itens] } : d));
    } catch (e) { if (n === pedido.current) setErro(e instanceof Error ? e.message : 'Não foi possível carregar.'); }
    finally { setCarregandoMais(false); }
  };

  const r = dados?.resumo;
  // Volta do detalhe recarregando: a ação feita lá (receber, excluir…) muda a lista e os totais.
  function fecharDetalhe() { setAberto(null); setJaBaixar(false); carregar(consulta, filtros); if (!semHoje) carregarDia(); }
  // Fechou o novo lançamento com um envio sem resposta: ele pode ter entrado, então a lista e o dia recarregam.
  function recarregar() { carregar(consulta, filtros); if (!semHoje) carregarDia(); }
  function fecharNovo() { setNovo(false); if (lancamentoPendente()) recarregar(); }
  // "Ver todos" da aba Hoje: a lista de Lançamentos, do lado certo; em atraso = venceu até ontem.
  const verTodos = (tipo: 'receber' | 'pagar', atrasados = false) => {
    const ontem = (() => { const d = new Date(`${dia?.hoje ?? ''}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();
    setSituacoes([tipo === 'receber' ? 'a_receber' : 'a_pagar']);
    setFiltros(atrasados ? { ...FILTROS_VAZIOS, ate: ontem } : FILTROS_VAZIOS);
    setVista('lancamentos');
  };
  const nFiltros = contarFiltros(filtros);
  if (aberto !== null && dados) {
    return <LancamentoDetalhe key={aberto} id={aberto} contas={dados.contas} formas={dados.formas_pagamento} planos={dados.planos_conta ?? []}
      avisar={avisar} aoVoltar={fecharDetalhe} aoAbrir={(id) => abrir(id)} jaBaixar={jaBaixar} />;
  }
  if (novo && dados) {
    // Abre no lado que a tela mostra (só "A pagar" marcado → a pagar). Ao lançar, garante a caixa do lado marcada.
    const tipo = FILTRO_FINANCEIRO ? (situacoes.includes('a_receber') || !situacoes.includes('a_pagar') ? 'receber' : 'pagar') : (aba === 'pagar' ? 'pagar' : 'receber');
    return <NovoLancamento tipoInicial={tipo} contas={dados.contas} formas={dados.formas_pagamento} planos={dados.planos_conta ?? []} avisar={avisar}
      aoVoltar={fecharNovo} aoChegarDepois={recarregar}
      aoCriar={(t) => {
        setNovo(false);
        if (!semHoje) carregarDia();
        if (FILTRO_FINANCEIRO) {
          const s: Situacao = t === 'receber' ? 'a_receber' : 'a_pagar';
          if (!situacoes.includes(s)) marcar(s); else carregar(situacoes, filtros);
        } else if (aba !== t) setAba(t); else carregar(aba, filtros);
      }} />;
  }
  if (filtrando && dados) {
    return <FiltroFinanceiro inicial={filtros} contas={dados.contas} formas={dados.formas_pagamento}
      planos={dados.planos_conta} aoVoltar={() => setFiltrando(false)} aoAplicar={(f) => { setFiltros(f); setFiltrando(false); }} />;
  }
  return (
    <>
      <div className="pd-head">
        <div className="p4-head-row" style={{ gap: 4 }}>
          {voltar}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="p4-rotulo">Caixa · a receber · a pagar</div>
            <div className="pd-titulo">Financeiro</div>
          </div>
          {NOVO_LANCAMENTO && dados && <button className="pd-novo" onClick={() => setNovo(true)}>+ Novo</button>}
        </div>
        {RECORRENCIAS && (
          <div className={'p4-abas ofi-abas' + (semHoje ? '' : ' tres')} role="tablist" aria-label="Financeiro">
            {!semHoje && <button role="tab" aria-selected={vista === 'hoje'} className={vista === 'hoje' ? 'on' : undefined} onClick={() => setVista('hoje')}>Hoje</button>}
            <button role="tab" aria-selected={vista === 'lancamentos'} className={vista === 'lancamentos' ? 'on' : undefined} onClick={() => setVista('lancamentos')}>Lançamentos</button>
            <button role="tab" aria-selected={vista === 'recorrencias'} className={vista === 'recorrencias' ? 'on' : undefined} onClick={() => setVista('recorrencias')}>Recorrências</button>
          </div>
        )}
      </div>
      {vista === 'hoje' ? (
        <div className="oi-scroll">
          {dia ? <FinanceiroHoje dia={dia} abrir={abrir} verTodos={verTodos} />
            : <div className="pd-corpo">{erroDia ? <div className="p4-vazio"><b>Não foi possível carregar</b><span>{erroDia}</span><button className="oi-btn" style={{ minHeight: 44 }} onClick={carregarDia}>Tentar de novo</button></div> : <p className="p4-legal">Carregando…</p>}</div>}
        </div>
      ) : vista === 'recorrencias' ? (
        <div className="oi-scroll"><div className="pd-corpo"><Recorrencias avisar={avisar} /></div></div>
      ) : (
      <div className="oi-scroll">
        <div className="pd-corpo">
          {erro && <div className="p4-vazio"><b>Não foi possível carregar</b><span>{erro}</span></div>}
          {!dados && !erro && <p className="p4-legal">Carregando…</p>}
          {r && (
            <section className="fn-saldo" aria-label="Saldo do mês">
              <div className="p4-rotulo">Saldo do mês</div>
              <span className={'fn-saldo-v' + (r.saldo < 0 ? ' neg' : '')}>{reais(r.saldo)}</span>
              <div className="fn-linha">
                <div><small>Recebido</small><b className="pos">{reais(r.recebido)}</b></div>
                <div><small>Pago</small><b className="neg">{reais(r.pago)}</b></div>
              </div>
              <div className="fn-div" />
              <div className="fn-linha tres">
                <div><small>A receber</small><b className="ac">{reais(r.a_receber)}</b></div>
                <div><small>Vencido</small><b className="warn">{reais(r.vencido)}</b></div>
                <div><small>A pagar</small><b>{reais(r.a_pagar)}</b></div>
              </div>
            </section>
          )}
          {dados && dados.contas.length > 0 && (
            <>
              <div className="p4-rotulo">Contas</div>
              <div className="fn-contas">
                {dados.contas.map((c) => (
                  <div key={c.id} className="fn-conta">
                    <b>{c.nome}</b>
                    {c.detalhe && <small>{c.detalhe}</small>}
                    <span>{c.saldo === null ? '—' : reais(c.saldo)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
          {dados && FILTRO_FINANCEIRO && (
            <fieldset className="ff-situacoes">
              <legend className="sr-only">Mostrar lançamentos</legend>
              {SITUACOES.map((s) => (
                <label key={s.id} className={'ff-check' + (situacoes.includes(s.id) ? ' on' : '')}>
                  <input type="checkbox" checked={situacoes.includes(s.id)} onChange={() => marcar(s.id)} aria-label={s.label} />
                  <i aria-hidden="true">{situacoes.includes(s.id) ? '✓' : ''}</i>
                  <span>{s.label}</span>
                  {dados.contadores_situacao && <b>{dados.contadores_situacao[s.id]}</b>}
                </label>
              ))}
            </fieldset>
          )}
          {dados && !FILTRO_FINANCEIRO && (
            <div className="fn-abas" role="tablist" aria-label="Lançamentos">
              {ABAS.map((a) => (
                <button key={a.id} role="tab" aria-selected={aba === a.id} className={'fn-aba' + (aba === a.id ? ' on' : '')} onClick={() => setAba(a.id)}>
                  {a.label} <span>{dados.contadores[a.id]}</span>
                </button>
              ))}
            </div>
          )}
          {dados && FILTRO_FINANCEIRO && (
            <div className="ff-barra">
              <button className={'oi-btn ff-botao' + (nFiltros ? ' on' : '')} onClick={() => setFiltrando(true)} aria-label={nFiltros ? `Filtro avançado, ${nFiltros} ligados` : 'Filtro avançado'}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
                Filtro avançado{nFiltros > 0 && <span>{nFiltros}</span>}
              </button>
              {nFiltros > 0 && <button className="p4-link ff-limpar" onClick={() => setFiltros(FILTROS_VAZIOS)}>Limpar</button>}
            </div>
          )}
          {dados && nFiltros > 0 && <p className="ff-resumo">{resumoFiltros(filtros, dados.contas, dados.planos_conta).join(' · ')}</p>}
          {dados && lendo && dados.itens.length === 0 && <p className="p4-legal">Carregando…</p>}
          {dados && !lendo && dados.itens.length === 0 && (nFiltros > 0
            ? <div className="p4-vazio"><b>Nenhum lançamento com esses filtros</b><span>Mude o período ou tire algum filtro{FILTRO_FINANCEIRO ? ', ou marque mais opções acima' : '. As outras abas podem ter resultados'}.</span></div>
            : FILTRO_FINANCEIRO
              ? <div className="p4-vazio"><b>Nada aqui</b><span>{situacoes.length ? 'Nenhum lançamento nas opções marcadas.' : 'Marque A receber, A pagar, Recebidas ou Pagas.'}</span></div>
              : <div className="p4-vazio"><b>Nada aqui</b><span>{VAZIO[aba]}</span></div>)}
          {dados?.itens.map((l) => {
            const s = l.excluido ? { label: 'Excluído', cor: 'var(--text-mute)' } : STATUS[l.status];
            const data = l.status === 'liquidado' ? `pago ${dataCurta(l.pago_em)}` : l.status === 'vencido' ? `venceu ${dataCurta(l.vencimento)}` : `vence ${dataCurta(l.vencimento)}`;
            return (
              <Cartao key={l.id} className={'fn-lanc' + (l.excluido ? ' excluido' : '')}
                aria-label={`${l.descricao} · ${l.tipo === 'receber' ? 'a receber' : 'a pagar'} ${reais(l.valor)} · ${l.excluido ? 'Excluído' : s.label}`}
                {...(LANCAMENTO_ACOES ? { onClick: () => abrir(l.id) } : {})}>
                <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
                  <b>{l.descricao}</b>
                  <small>{l.parte ? `${l.parte} · ` : ''}{data}</small>
                  {(l.forma_pagamento || l.nf_numero || l.documento) && <small>{[l.documento && `Doc. ${l.documento}`, l.forma_pagamento, l.nf_numero && `NF ${l.nf_numero}`].filter(Boolean).join(' · ')}</small>}
                </span>
                <span className="fn-lanc-v">
                  <span className={l.tipo === 'receber' ? 'pos' : 'neg'}>{l.tipo === 'receber' ? '+ ' : '− '}{reais(l.valor)}</span>
                  <small style={{ color: l.aprovacao === 'pendente' && l.status !== 'liquidado' ? 'var(--warn)' : s.cor }}>{l.aprovacao === 'pendente' && l.status !== 'liquidado' ? 'Espera aprovação' : s.label}</small>
                </span>
              </Cartao>
            );
          })}
          {dados?.tem_mais && <button className="oi-btn block" style={{ minHeight: 44 }} disabled={carregandoMais} onClick={mais}>{carregandoMais ? 'Carregando…' : 'Carregar mais'}</button>}
          {dados && <p className="p4-legal">{LANCAMENTO_ACOES
            ? 'Toque num lançamento para receber, pagar, alterar ou ver o recibo. Juros, multa e conciliação continuam no computador.'
            : 'Baixar títulos, pagar e conciliar continuam no computador.'}</p>}
        </div>
      </div>
      )}
    </>
  );
}
