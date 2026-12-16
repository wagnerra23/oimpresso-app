// Histórico das decisões da Jana (pedido [W] 2026-12-15, depois do aviso no celular): o que o dono aprovou, parqueou
// ou recusou, com o estado de agora — esperando o cliente, resolvido, parado e por quê. Nos primeiros minutos de uma
// aprovação, "Desfazer" volta o cartão para decidir e nada sai. Contrato tela-25-decisoes-da-jana.md (ERP #12555).
import { useEffect, useState } from 'react';
import { api, type DecisaoFeita, type RegistroLigado } from '../api';
import { erroDaDecisao } from './DecisaoJana';
import { reais } from './Pedidos';

/** "hoje 10:05", "ontem 18:30" ou "12/12" — o dia é o do celular. */
export function quandoFoi(iso: string | null, agora: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(agora) - dia(d)) / 86400e3);
  if (dif === 0) return `hoje ${hora}`;
  if (dif === 1) return `ontem ${hora}`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Ainda dá para desfazer: aprovada e com a janela aberta agora. */
export const podeDesfazer = (d: Pick<DecisaoFeita, 'status' | 'desfazer_ate'>, agora: Date = new Date()) =>
  d.status === 'aprovada' && !!d.desfazer_ate && new Date(d.desfazer_ate).getTime() > agora.getTime();

/** Tom do selo: o que precisa do dono chama atenção; resolvido é verde; recusada/parqueada ficam neutras. */
export function tomDoEstado(d: Pick<DecisaoFeita, 'status' | 'estado'>): 'atencao' | 'ok' | 'neutro' {
  if (d.estado?.precisa_de_voce) return 'atencao';
  if (d.estado?.chave === 'resolvido') return 'ok';
  return 'neutro';
}

export function HistoricoJana({ online, aoAbrir }: { online: boolean; aoAbrir?: (l: RegistroLigado) => void }) {
  const [dias, setDias] = useState<7 | 30>(7);
  const [lista, setLista] = useState<DecisaoFeita[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [desfazendo, setDesfazendo] = useState<number | null>(null);
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!online) return;
    setErro(null);
    api.historicoJana(dias).then((h) => setLista(h.decisoes)).catch((e) => { setLista([]); setErro(erroDaDecisao(e)); });
  }, [online, dias, n]);

  const desfazer = async (d: DecisaoFeita) => {
    setDesfazendo(d.id);
    try {
      const r = await api.desfazerJana(d.id);
      setAviso(r.mensagem);
      setN((x) => x + 1);
    } catch (e) {
      setAviso(erroDaDecisao(e));
    } finally { setDesfazendo(null); }
  };

  return (
    <div className="jh">
      <div className="jh-filtro" role="tablist" aria-label="Período">
        {([7, 30] as const).map((p) => (
          <button key={p} role="tab" aria-selected={dias === p} className={`pd-chip${dias === p ? ' ativo' : ''}`} onClick={() => setDias(p)}>
            {p === 7 ? 'Últimos 7 dias' : 'Últimos 30 dias'}
          </button>
        ))}
      </div>
      {!online && <p className="ch-aviso" role="status">Sem conexão. O histórico precisa de internet.</p>}
      {aviso && <p className="jd-para" role="status">{aviso}</p>}
      {erro && <p className="jd-erro" role="alert">{erro}</p>}
      {lista === null && online && <p className="p4-legal">Carregando…</p>}
      {lista !== null && lista.length === 0 && !erro && (
        <p className="p4-legal">Nada decidido {dias === 7 ? 'nesta semana' : 'neste mês'}. O que você aprovar, deixar para depois ou recusar aparece aqui.</p>
      )}
      <ul className="jh-lista">
        {lista?.map((d) => (
          <li key={d.id} className="jh-item">
            <div className="jd-topo">
              <b>{d.titulo}</b>
              <span className="oi-mono">{quandoFoi(d.decidida_em)}</span>
            </div>
            <div className="jh-linha">
              <span className={`jh-selo ${tomDoEstado(d)}`}>{d.estado?.rotulo ?? d.status}</span>
              {d.rs_em_jogo > 0 && <span className="jd-para">{reais(d.rs_em_jogo)}</span>}
            </div>
            {d.estado?.detalhe && <p className="jd-para">{d.estado.detalhe}</p>}
            {d.estado?.proximo && <p className="jh-proximo">{d.estado.proximo}</p>}
            {(podeDesfazer(d) || (d.ligadas?.length ?? 0) > 0) && (
              <div className="jd-ligadas">
                {podeDesfazer(d) && (
                  <button className="jd-btn sec" disabled={!online || desfazendo === d.id} onClick={() => desfazer(d)}>
                    {desfazendo === d.id ? 'Desfazendo…' : 'Desfazer'}
                  </button>
                )}
                {d.ligadas?.map((l) => (
                  <button key={`${l.tipo}-${l.id}`} className="pd-chip" onClick={() => aoAbrir?.(l)}>{l.rotulo}</button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
