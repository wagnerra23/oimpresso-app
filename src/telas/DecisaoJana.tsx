// Decisões da Jana no app — os cartões de ação do chat web (/ia/unica), um por vez, dentro da conversa e no topo do
// Início. Contrato tela-25-decisoes-da-jana.md (ERP #12555). Pedido [W] 2026-12-15: "Sim, com aprovação" — o "Sim,
// mandar" aprova de verdade (a mensagem sai ao cliente pelo mesmo caminho da web), sempre com o hash do texto mostrado.
// Só o dono recebe a lista; para os outros a rota dá 403 e o bloco não aparece.
import { useEffect, useState } from 'react';
import { api, ErroApi, type CartaoJana, type CartoesJana, type CorpoDecisao, type RegistroLigado } from '../api';
import { reais } from './Pedidos';

/** Os que a Jana traz para a conversa: aviso imediato ou do resumo do dia (os de "lista" ficam só na tela do motor). */
export const cartoesDeHoje = (l: CartaoJana[]) => l.filter((c) => c.aviso === 'imediato' || c.aviso === 'resumo');

/** Corpo do POST. Aprovar leva o hash do texto que o dono viu; com texto editado, o texto vai junto. */
export function corpoDaDecisao(c: CartaoJana, decisao: CorpoDecisao['decisao'], extra: { texto?: string; motivo_tipo?: string; motivo?: string; enviar_em?: string } = {}): CorpoDecisao {
  if (decisao === 'aprovar') {
    const editado = extra.texto !== undefined && extra.texto.trim() !== (c.mensagem?.texto ?? '').trim();
    const corpo: CorpoDecisao = { decisao, preparado_hash: c.mensagem?.hash ?? null, mensagem: editado ? extra.texto!.trim() : null };
    return extra.enviar_em ? { ...corpo, enviar_em: extra.enviar_em } : corpo;
  }
  if (decisao === 'recusar') return { decisao, motivo_tipo: extra.motivo_tipo ?? null, motivo: extra.motivo?.trim() || null };
  return { decisao };
}

/** Pode aprovar pelo celular: mensagem pronta (com hash) e texto dentro do limite. */
export const podeAprovar = (c: CartaoJana, texto: string) =>
  c.mensagem?.status === 'pronto' && !!c.mensagem.hash && texto.trim().length > 0 && texto.length <= (c.mensagem.limite ?? 1000);

// ── Mandar depois (opções de postagem, ERP #12562) ──
const doisDig = (n: number) => String(n).padStart(2, '0');

/** Data local → ISO com fuso ("2026-12-16T09:00:00-03:00"): o ERP guarda a hora certa em qualquer fuso. */
export function isoComFuso(d: Date): string {
  const off = -d.getTimezoneOffset(); const s = off >= 0 ? '+' : '-'; const a = Math.abs(off);
  return `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}T${doisDig(d.getHours())}:${doisDig(d.getMinutes())}:00${s}${doisDig(Math.floor(a / 60))}:${doisDig(a % 60)}`;
}

/** O próximo dia útil às 9h (sábado e domingo pulam para segunda): a sugestão "mandar depois". */
export function proximoDiaUtil9h(agora = new Date()): { quando: Date; rotulo: string } {
  const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1, 9, 0, 0);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  const amanha = d.toDateString() === new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1).toDateString();
  return { quando: d, rotulo: amanha ? 'Amanhã às 9h' : `${['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][d.getDay()]} às 9h` };
}

/** Valor do campo datetime-local ("2026-12-16T09:00"). */
export const paraCampo = (d: Date) => `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}T${doisDig(d.getHours())}:${doisDig(d.getMinutes())}`;

/** A hora escolhida vale: depois de agora e até 7 dias (a regra do ERP). */
export function horaValida(campo: string, agora = new Date()): boolean {
  const d = new Date(campo);
  return !Number.isNaN(d.getTime()) && d.getTime() > agora.getTime() && d.getTime() <= agora.getTime() + 7 * 864e5;
}

export function erroDaDecisao(e: unknown): string {
  if (e instanceof ErroApi && e.status === 404) return 'Esta decisão já foi tomada ou saiu da lista.';
  if (e instanceof ErroApi && e.status === 429) return 'Muitas decisões em pouco tempo. Espere um minuto.';
  return e instanceof Error && e.message ? e.message : 'Não foi possível registrar a decisão.';
}

const rotuloLigado = (l: RegistroLigado) => (l.valor !== null && l.tipo !== 'cliente' ? `${l.rotulo} · ${reais(l.valor)}` : l.rotulo);

export function CartaoDecisao({ cartao, motivos, online, aoDecidir, aoAbrir }: {
  cartao: CartaoJana;
  motivos: CartoesJana['motivos_recusa'];
  online: boolean;
  /** Decisão gravada: a mensagem de volta vira fala da Jana; `desfazer` enquanto a aprovação ainda pode voltar. */
  aoDecidir: (mensagem: string, desfazer?: { id: number; ate: string }) => void;
  /** Toque num registro ligado (cliente, título…): abre a tela dele no app. */
  aoAbrir?: (l: RegistroLigado) => void;
}) {
  const m = cartao.mensagem;
  const [texto, setTexto] = useState(m?.texto ?? '');
  const [editando, setEditando] = useState(false);
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [outro, setOutro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [depois, setDepois] = useState(false);
  const sugestao = proximoDiaUtil9h();
  const [quando, setQuando] = useState(paraCampo(sugestao.quando));
  useEffect(() => { setTexto(m?.texto ?? ''); setEditando(false); setRecusando(false); setDepois(false); setErro(null); }, [cartao.id, m?.texto]);

  const decidir = async (corpo: CorpoDecisao) => {
    if (!online || enviando) return;
    setEnviando(true); setErro(null);
    try { const r = await api.decidirJana(cartao.id, corpo); aoDecidir(r.mensagem, r.desfazer_ate ? { id: cartao.id, ate: r.desfazer_ate } : undefined); }
    catch (e) { setErro(erroDaDecisao(e)); }
    finally { setEnviando(false); }
  };

  const pronto = m?.status === 'pronto';
  return (
    <div className="jd-cartao" role="group" aria-label={`Decisão: ${cartao.titulo}`}>
      <div className="jd-topo">
        <b>{cartao.titulo}</b>
        {cartao.rs_em_jogo > 0 && <span className="oi-mono">{reais(cartao.rs_em_jogo)}</span>}
      </div>
      {pronto && m?.destinatario && (
        <div className="jd-para">Para <b>{m.destinatario.nome}</b>{m.destinatario.celular ? ` · ${m.destinatario.celular}` : ''}{m.canal ? ` · ${m.canal}` : ''}</div>
      )}
      {pronto && (editando
        ? <textarea className="jd-texto" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={m?.limite ?? 1000} rows={6} aria-label="Texto da mensagem" />
        : <p className="jd-texto">{texto}</p>)}
      {!pronto && m?.motivo && <p className="jd-aviso">{m.motivo}</p>}

      {!!cartao.ligadas?.length && (
        <div className="jd-ligadas" aria-label="Registros ligados">
          {cartao.ligadas.map((l) => (
            <button key={l.tipo + l.id} className="pd-chip" onClick={() => aoAbrir?.(l)} disabled={!aoAbrir}>{rotuloLigado(l)}</button>
          ))}
        </div>
      )}

      {erro && <p className="jd-erro" role="alert">{erro}</p>}

      {depois ? (
        <div className="jd-recusa">
          <span className="p4-rotulo">Quando mandar?</span>
          <div className="jd-motivos">
            <button type="button" className={'pd-chip' + (quando === paraCampo(sugestao.quando) ? ' ativo' : '')} aria-pressed={quando === paraCampo(sugestao.quando)}
              onClick={() => setQuando(paraCampo(sugestao.quando))}>{sugestao.rotulo}</button>
          </div>
          <input type="datetime-local" className="jd-outro" value={quando} min={paraCampo(new Date())} max={paraCampo(new Date(Date.now() + 7 * 864e5))}
            onChange={(e) => setQuando(e.target.value)} aria-label="Dia e hora de mandar" />
          <p className="jd-para">Sai no horário de envio da empresa. Até lá dá para desfazer.</p>
          <div className="jd-acoes">
            <button className="jd-btn sec" onClick={() => setDepois(false)}>Voltar</button>
            <button className="jd-btn" disabled={!podeAprovar(cartao, texto) || !horaValida(quando) || enviando || !online}
              onClick={() => decidir(corpoDaDecisao(cartao, 'aprovar', { texto, enviar_em: isoComFuso(new Date(quando)) }))}>{enviando ? 'Marcando…' : 'Marcar envio'}</button>
          </div>
        </div>
      ) : recusando ? (
        <div className="jd-recusa">
          <span className="p4-rotulo">Por que não?</span>
          <div className="jd-motivos">
            {motivos.map((x) => (
              <button key={x.chave} className={'pd-chip' + (motivo === x.chave ? ' ativo' : '')} aria-pressed={motivo === x.chave} onClick={() => setMotivo(x.chave)}>{x.rotulo}</button>
            ))}
          </div>
          {motivo === 'outro' && <input className="jd-outro" value={outro} onChange={(e) => setOutro(e.target.value)} placeholder="Conte em poucas palavras" maxLength={500} aria-label="Outro motivo" />}
          <div className="jd-acoes">
            <button className="jd-btn sec" onClick={() => setRecusando(false)}>Voltar</button>
            <button className="jd-btn" disabled={!motivo || (motivo === 'outro' && !outro.trim()) || enviando || !online}
              onClick={() => decidir(corpoDaDecisao(cartao, 'recusar', { motivo_tipo: motivo!, motivo: outro }))}>Recusar</button>
          </div>
        </div>
      ) : (
        <div className="jd-acoes">
          {pronto && (
            <button className="jd-btn jd-principal" disabled={!podeAprovar(cartao, texto) || enviando || !online}
              onClick={() => decidir(corpoDaDecisao(cartao, 'aprovar', { texto }))}>{enviando ? 'Enviando…' : 'Sim, mandar'}</button>
          )}
          {pronto && !editando && <button className="jd-btn sec" onClick={() => setEditando(true)}>Editar</button>}
          {pronto && <button className="jd-btn sec" disabled={enviando || !online} onClick={() => { setRecusando(false); setDepois(true); }}>Agendar</button>}
          <button className="jd-btn sec" disabled={enviando || !online} onClick={() => decidir(corpoDaDecisao(cartao, 'parquear'))}>Depois</button>
          <button className="jd-btn sec" disabled={enviando} onClick={() => setRecusando(true)}>Não</button>
        </div>
      )}
    </div>
  );
}

/** Carrega a lista; null = sem acesso (não é dono) ou falhou — o bloco some. */
export function useCartoesJana(online: boolean) {
  const [dados, setDados] = useState<CartoesJana | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!online) return;
    api.cartoesJana().then(setDados).catch(() => setDados(null));
  }, [online, n]);
  return { dados, recarregar: () => setN((x) => x + 1) };
}
