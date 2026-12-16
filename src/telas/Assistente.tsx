// Assistente — desenho v4 (tela 25 "Chat de suporte"), D16 Onda E. Decisão [W] 2026-10-02: quem responde é a
// Jana (IA do ERP). Mora dentro de Mais: a barra de baixo é a do §7.1 (D6), por isso não vira aba como no protótipo.
// Rotas /api/app/chat: contrato §12 (ERP #8596). São as mesmas conversas do chat web (/ia). Falha da IA chega como texto
// da Jana, não como erro; 429 = mais de 60 mensagens por minuto (mesmo teto da web).
// A conversa vale enquanto o app está aberto (conversa_id em memória); reabrir a tela recarrega pelo GET.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ErroApi, type MensagemChat, type PainelInicio, type RegistroLigado } from '../api';
import { reais } from './Pedidos';
import { CartaoDecisao, cartoesDeHoje, erroDaDecisao, useCartoesJana } from './DecisaoJana';
import { agendarResumoDaJana, estadoDoLembrete } from '../lembreteJana';
import { CartaoMinhasTarefas, CartaoNovaTarefa, pedeMinhasTarefas, pedidoDeTarefa, type RascunhoTarefa } from './TarefasNaConversa';
import { HistoricoJana, podeDesfazer } from './HistoricoJana';
import { useVoltar } from '../voltar';
import { calar, erroDaVoz, falar, ouvir, pararDeOuvir, vozDisponivel } from '../voz';
import { Ic } from '../icones';

/** Destino da gaveta (☰): as outras telas do app, quando a Jana é a casa e a barra de baixo some (D17). */
export interface ItemGaveta { id: string; label: string; Icone: (p: { tamanho?: number }) => ReactNode }

const SUGESTOES = ['Minhas tarefas', 'Nova tarefa', 'Como vejo meus pedidos?', 'E a produção?', 'Financeiro do mês', 'Ajuda'];
const BOAS_VINDAS = 'Olá! Sou a Jana, a assistente do oimpresso. Como posso ajudar?';

const saudar = (h: number) => (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite');
/** Abertura da Jana para o dono (D17): o resumo do dia que estava no Início, em uma fala. Só o que o painel trouxe. */
export function resumoDoDia(p: PainelInicio, hora: number): string {
  const partes: string[] = [];
  if (p.faturado_hoje) partes.push(`faturamos ${reais(p.faturado_hoje.valor)} até agora (ontem ${reais(p.faturado_hoje.ontem)})`);
  const k = p.kpis;
  if (k.pedidos_ativos !== null) partes.push(`${k.pedidos_ativos} ${k.pedidos_ativos === 1 ? 'pedido ativo' : 'pedidos ativos'}${k.pedidos_atrasados ? `, ${k.pedidos_atrasados} ${k.pedidos_atrasados === 1 ? 'atrasado' : 'atrasados'}` : ''}`);
  if (k.estoque_baixo) partes.push(`${k.estoque_baixo} ${k.estoque_baixo === 1 ? 'item' : 'itens'} com estoque baixo`);
  if (p.financeiro) partes.push(`${reais(p.financeiro.a_receber)} a receber e ${reais(p.financeiro.a_pagar)} a pagar`);
  const ola = `${saudar(hora)}${p.usuario ? `, ${p.usuario.split(/\s+/)[0]}` : ''}!`;
  return partes.length ? `${ola} Hoje: ${partes.join('; ')}.` : `${ola} Como posso ajudar?`;
}

/** Conversa da sessão do app: sobrevive a sair e voltar da tela, não a fechar o app. */
let conversaId: string | null = null;

export const horaCurta = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
/** O botão do campo: microfone com o campo vazio (como no WhatsApp), enviar com texto, parar enquanto ouve. */
type PainelTarefa = { tipo: 'nova'; rascunho: RascunhoTarefa; chave: number } | { tipo: 'minhas'; chave: number };

/** O que a Jana faz com o texto, quando é sobre tarefas: o que ela diz e qual cartão abre. Null = vai ao modelo. */
export function acaoDeTarefa(texto: string): { fala: string; painel: PainelTarefa } | null {
  const chave = Date.now();
  if (/^nova tarefa\.?$/i.test(texto.trim())) {
    return { fala: 'Qual é a tarefa? Escreva no cartão e escolha para quem.', painel: { tipo: 'nova', rascunho: { titulo: '', responsavel: null, prazo: null }, chave } };
  }
  const r = pedidoDeTarefa(texto);
  if (r) return { fala: r.titulo ? 'Confere a tarefa e toque em Criar tarefa.' : 'Qual é a tarefa? Escreva no cartão e escolha para quem.', painel: { tipo: 'nova', rascunho: r, chave } };
  if (pedeMinhasTarefas(texto)) return { fala: 'Estas são as suas tarefas abertas.', painel: { tipo: 'minhas', chave } };
  return null;
}

/** Resposta da Jana depois de pedir o lembrete diário. */
export function textoDoLembrete(r: 'ativo' | 'negado' | 'indisponivel', hora: string | null): string {
  if (r === 'ativo') return `Pronto. Todo dia às ${hora} te lembro de ver o que precisa de você. Decisão nova aparece nas notificações do app.`;
  if (r === 'negado') return 'Sem permissão de notificação. Dá para ligar depois nos ajustes do celular.';
  return 'O lembrete só funciona no app instalado no celular.';
}

export function botaoDoCampo(texto: string, ouvindo: boolean, temVoz: boolean): 'parar' | 'microfone' | 'enviar' {
  if (ouvindo) return 'parar';
  return temVoz && texto.trim() === '' ? 'microfone' : 'enviar';
}

/** Pode enviar: texto com conteúdo, nada esperando resposta e com internet. */
export const podeEnviar = (texto: string, esperando: boolean, online: boolean) => online && !esperando && texto.trim().length > 0;

type Linha = MensagemChat & { falhou?: boolean; desfazer?: { id: number; ate: string } };

/** Texto em PT-BR para cada erro da rota (o 429 do Laravel chega em inglês). */
export function mensagemDeErro(e: unknown): string {
  if (e instanceof ErroApi) {
    if (e.status === 429) return 'Muitas mensagens em pouco tempo. Espere um minuto e tente de novo.';
    if (e.codigo === 'sem_permissao') return 'Seu usuário não tem acesso ao assistente.';
    if (e.status === 404) return 'Esta conversa não está mais disponível. Comece outra.';
  }
  return e instanceof Error && e.message ? e.message : 'Não foi possível enviar.';
}

export function Assistente({ online, voltar, aoAbrir, resumo, gaveta, verTarefas }: { online: boolean; voltar?: ReactNode; aoAbrir?: (l: RegistroLigado) => void; verTarefas?: () => void;
  /** Dono (D17): a abertura é o resumo do dia no lugar da saudação. */ resumo?: boolean;
  /** Na aba da Jana a barra de baixo some (como no app do Claude) e a navegação vai para a gaveta do ☰. */
  gaveta?: { itens: ItemGaveta[]; aoIr: (id: string) => void } }) {
  const [vendo, setVendo] = useState<'conversa' | 'historico'>('conversa');
  const [gavetaAberta, setGavetaAberta] = useState(false);
  // Voltar do Android: fecha a gaveta; no histórico, volta para a conversa.
  useVoltar(gavetaAberta, () => setGavetaAberta(false));
  useVoltar(!gavetaAberta && vendo === 'historico', () => setVendo('conversa'));
  const primeiroDaGaveta = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (gavetaAberta) primeiroDaGaveta.current?.focus(); }, [gavetaAberta]);
  const [desfazendo, setDesfazendo] = useState(false);
  // Desfazer logo depois do "Sim, mandar", na própria conversa (QA: recuperar do erro onde ele acontece).
  const desfazerNaConversa = async (indice: number, id: number) => {
    setDesfazendo(true);
    try {
      const r = await api.desfazerJana(id);
      setMsgs((x) => x.map((l, k) => (k === indice ? { ...l, desfazer: undefined } : l)).concat({ de: 'jana', texto: r.mensagem, criada_em: new Date().toISOString() }));
      recarregar();
    } catch (e) {
      setMsgs((x) => x.map((l, k) => (k === indice ? { ...l, desfazer: undefined } : l)).concat({ de: 'jana', texto: erroDaDecisao(e), criada_em: '', falhou: true }));
    } finally { setDesfazendo(false); }
  };
  const [abertura, setAbertura] = useState(BOAS_VINDAS);
  useEffect(() => {
    if (!resumo) return;
    api.inicio().then((p) => setAbertura(resumoDoDia(p, new Date().getHours()))).catch(() => {});
  }, [resumo]);
  // Decisões da Jana (só o dono recebe): ela traz uma por vez para a conversa, como no chat web.
  const { dados: decisoes, recarregar } = useCartoesJana(online);
  // A Jana fala primeiro (D17), sem Firebase (ADR 0428): para o dono, oferece uma vez o lembrete diário LOCAL na hora
  // do resumo. Já ligado, reagenda calado (a hora pode ter mudado). Decisão nova aparece nas notificações do app.
  const horaResumo = decisoes?.hora_resumo ?? null;
  const [oferta, setOferta] = useState<'pendente' | 'ligando' | null>(null);
  useEffect(() => {
    if (!resumo || !horaResumo) return;
    estadoDoLembrete().then((e) => {
      if (e === 'pendente') setOferta('pendente');
      else if (e === 'ativo') agendarResumoDaJana(horaResumo).catch(() => {});
    }).catch(() => {});
  }, [resumo, horaResumo]);
  const ligarAviso = async () => {
    setOferta('ligando');
    const r = await agendarResumoDaJana(horaResumo, true).catch(() => 'indisponivel' as const);
    setOferta(null);
    setMsgs((x) => [...x, { de: 'jana', criada_em: new Date().toISOString(), texto: textoDoLembrete(r, horaResumo) }]);
  };
  const fila = decisoes ? cartoesDeHoje(decisoes.cartoes) : [];
  const atual = fila[0] ?? null;
  const [msgs, setMsgs] = useState<Linha[]>([]);
  // O "Desfazer" some sozinho quando a janela fecha: redesenha a cada 15 s enquanto houver um aberto.
  const [, setRelogio] = useState(0);
  const temDesfazer = msgs.some((m) => m.desfazer);
  useEffect(() => {
    if (!temDesfazer) return;
    const t = window.setInterval(() => setRelogio((x) => x + 1), 15000);
    return () => window.clearInterval(t);
  }, [temDesfazer]);
  const [texto, setTexto] = useState('');
  const [painel, setPainel] = useState<PainelTarefa | null>(null);
  const falaDaJana = (t: string) => setMsgs((x) => [...x, { de: 'jana', texto: t, criada_em: new Date().toISOString() }]);
  const [esperando, setEsperando] = useState(false);
  const [carregando, setCarregando] = useState(conversaId !== null);
  const fim = useRef<HTMLDivElement>(null);
  // Voz (D18): fala → texto no campo → envia sozinho ao parar; a resposta de uma pergunta falada volta falada.
  const [temVoz, setTemVoz] = useState(false);
  const [ouvindo, setOuvindo] = useState(false);
  const [falando, setFalando] = useState(false);
  const [avisoVoz, setAvisoVoz] = useState<string | null>(null);
  useEffect(() => { vozDisponivel().then(setTemVoz).catch(() => {}); return () => { pararDeOuvir(); calar(); }; }, []);
  const lerEmVoz = (t: string) => {
    setFalando(true);
    falar(t).catch(() => {}).finally(() => setFalando(false));
  };
  const pararDeFalar = () => { calar(); setFalando(false); };
  const microfone = async () => {
    if (ouvindo) { pararDeOuvir(); return; }
    pararDeFalar(); setAvisoVoz(null); setOuvindo(true);
    try {
      const dito = await ouvir((parcial) => setTexto(parcial));
      setOuvindo(false);
      if (dito) await enviar(dito, true);
      else { setTexto(''); setAvisoVoz(erroDaVoz('no-speech')); }
    } catch (e) {
      setOuvindo(false); setTexto('');
      setAvisoVoz(erroDaVoz(e instanceof Error ? e.message : String(e)));
    }
  };

  useEffect(() => {
    if (!conversaId) return;
    api.conversaChat(conversaId).then((c) => setMsgs(c.mensagens)).catch(() => {}).finally(() => setCarregando(false));
  }, []);
  useEffect(() => { fim.current?.scrollIntoView({ block: 'end' }); }, [msgs, esperando, painel]);

  const enviar = async (bruto: string, porVoz = false) => {
    const t = bruto.trim();
    if (!podeEnviar(t, esperando, online)) return;
    const minha: Linha = { de: 'eu', texto: t, criada_em: new Date().toISOString() };
    // Tarefas (pedido [W] 2026-12-15): entendidas aqui, por regra; a Jana só mostra o cartão (ADR 0440).
    const acao = acaoDeTarefa(t);
    if (acao) {
      setMsgs((m) => [...m.filter((x) => !x.falhou), minha, { de: 'jana', texto: acao.fala, criada_em: new Date().toISOString() }]);
      setTexto(''); setPainel(acao.painel);
      if (porVoz) lerEmVoz(acao.fala);
      return;
    }
    setMsgs((m) => [...m.filter((x) => !x.falhou), minha]);
    setTexto(''); setEsperando(true);
    try {
      const r = await api.enviarChat(t, conversaId);
      conversaId = r.conversa_id;
      setMsgs((m) => [...m, r.resposta]);
      if (porVoz) lerEmVoz(r.resposta.texto);
    } catch (e) {
      const msg = mensagemDeErro(e);
      // Conversa que não existe mais (404): a próxima mensagem abre uma nova.
      if (e instanceof ErroApi && e.status === 404) conversaId = null;
      setMsgs((m) => m.map((x) => (x === minha ? { ...x, falhou: true } : x)));
      setMsgs((m) => [...m, { de: 'jana', texto: msg, criada_em: '', falhou: true }]);
      setTexto(t);
    } finally { setEsperando(false); }
  };

  return (
    <>
      <div className="pd-head">
        <div className="p4-head-row" style={{ gap: 4 }}>
          {vendo === 'historico'
            ? <button className="jg-menu" aria-label="Voltar para a conversa" onClick={() => setVendo('conversa')}>‹</button>
            : gaveta ? <button className="jg-menu" aria-label="Abrir menu" aria-expanded={gavetaAberta} onClick={() => setGavetaAberta(true)}><Ic.menu tamanho={22} /></button>
              : voltar}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="p4-rotulo">{vendo === 'historico' ? 'Jana' : 'Assistente do oimpresso'}</div>
            <div className="pd-titulo">{vendo === 'historico' ? 'Decisões' : 'Jana'}</div>
          </div>
          {resumo && vendo === 'conversa' && !gaveta && (
            <button className="pd-chip" onClick={() => setVendo('historico')}>Decisões</button>
          )}
        </div>
      </div>
      {gavetaAberta && gaveta && (
        <div className="jg-fundo" onClick={() => setGavetaAberta(false)}>
          <nav className="jg-gaveta" role="dialog" aria-modal="true" aria-label="Menu" onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === 'Escape') setGavetaAberta(false); }}>
            <div className="jg-cab"><b>oimpresso</b><button className="jg-menu" aria-label="Fechar menu" onClick={() => setGavetaAberta(false)}>✕</button></div>
            <button ref={primeiroDaGaveta} className="jg-item ativo" aria-current="page" onClick={() => { setVendo('conversa'); setGavetaAberta(false); }}><Ic.chat tamanho={20} /><span>Conversa com a Jana</span></button>
            {resumo && (
              <button className="jg-item" onClick={() => { setVendo('historico'); setGavetaAberta(false); }}><Ic.check tamanho={20} /><span>Decisões tomadas</span></button>
            )}
            <div className="jg-sep" />
            {gaveta.itens.map(({ id, label, Icone }) => (
              <button key={id} className="jg-item" onClick={() => { setGavetaAberta(false); gaveta.aoIr(id); }}><Icone tamanho={20} /><span>{label}</span></button>
            ))}
          </nav>
        </div>
      )}
      {vendo === 'historico' && <div className="oi-scroll"><div className="pd-corpo"><HistoricoJana online={online} aoAbrir={aoAbrir} /></div></div>}
      {vendo === 'conversa' && <>
      <div className="oi-scroll">
        <div className="ch-lista" role="log" aria-live="polite" aria-label="Conversa com a Jana">
          <div className="ch-msg jana"><span>{abertura}</span></div>
          {fila.length > 0 && (
            <div className="ch-msg jana"><span>{fila.length === 1 ? 'Tem 1 coisa que precisa de você hoje.' : `Tem ${fila.length} coisas que precisam de você hoje. Vamos uma por vez.`}</span></div>
          )}
          {oferta && (
            <div className="ch-msg jana jd-oferta">
              <span>{`Quer que eu te lembre todo dia às ${horaResumo} de ver o que precisa de você? Decisão nova aparece nas notificações do app.`}</span>
              <button className="jd-btn" disabled={oferta === 'ligando'} onClick={ligarAviso}>Ativar lembrete</button>
            </div>
          )}
          {carregando && <p className="p4-legal">Carregando a conversa…</p>}
          {msgs.map((m, i) => (
            <div key={i} className={'ch-msg ' + m.de + (m.falhou ? ' falhou' : '')}>
              <span>{m.texto}</span>
              {((m.desfazer && podeDesfazer({ status: 'aprovada', desfazer_ate: m.desfazer.ate })) || (temVoz && m.de === 'jana' && !m.falhou && i === msgs.length - 1)) && (
                <div className="ch-msg-acoes">
                  {m.desfazer && podeDesfazer({ status: 'aprovada', desfazer_ate: m.desfazer.ate }) && (
                    <button type="button" className="ch-ouvir" disabled={!online || desfazendo} onClick={() => desfazerNaConversa(i, m.desfazer!.id)}>
                      {desfazendo ? 'Desfazendo…' : 'Desfazer'}
                    </button>
                  )}
                  {temVoz && m.de === 'jana' && !m.falhou && i === msgs.length - 1 && (
                    <button type="button" className="ch-ouvir" onClick={() => (falando ? pararDeFalar() : lerEmVoz(m.texto))}>
                      {falando ? 'Parar de ouvir' : 'Ouvir'}
                    </button>
                  )}
                </div>
              )}
              {m.falhou && m.de === 'eu' ? <small>Não enviada</small> : m.criada_em && <small>{horaCurta(m.criada_em)}</small>}
            </div>
          ))}
          {atual && decisoes && (
            <CartaoDecisao key={atual.id} cartao={atual} motivos={decisoes.motivos_recusa} online={online} aoAbrir={aoAbrir}
              aoDecidir={(m, desfazer) => { setMsgs((x) => [...x, { de: 'jana', texto: m, criada_em: new Date().toISOString(), desfazer }]); recarregar(); }} />
          )}
          {painel?.tipo === 'nova' && (
            <CartaoNovaTarefa key={painel.chave} rascunho={painel.rascunho} online={online}
              aoCriar={(m) => { setPainel(null); falaDaJana(m); }} aoCancelar={() => { setPainel(null); falaDaJana('Tudo bem, não criei a tarefa.'); }} />
          )}
          {painel?.tipo === 'minhas' && (
            <CartaoMinhasTarefas key={painel.chave} online={online} aoConcluir={falaDaJana} verTodas={verTarefas} />
          )}
          {esperando && <p className="ch-digitando" role="status">Jana está escrevendo…</p>}
          <div ref={fim} />
        </div>
      </div>
      <div className="ch-rodape">
        {!online && <p className="ch-aviso" role="status">Sem conexão. O assistente precisa de internet.</p>}
        <div className="ch-sugestoes" aria-label="Sugestões">
          {SUGESTOES.map((s) => (
            <button key={s} className="pd-chip" disabled={!online || esperando} onClick={() => enviar(s)}>{s}</button>
          ))}
        </div>
        {avisoVoz && <p className="ch-aviso" role="status">{avisoVoz}</p>}
        {falando && (
          <div className="ch-falando" role="status">
            <span>Jana está falando…</span>
            <button type="button" className="pd-chip" onClick={pararDeFalar}>Parar</button>
          </div>
        )}
        <form className="ch-campo" onSubmit={(e) => { e.preventDefault(); enviar(texto); }}>
          <input value={texto} onChange={(e) => { setAvisoVoz(null); setTexto(e.target.value); }} readOnly={ouvindo}
            placeholder={ouvindo ? 'Ouvindo… pode falar' : temVoz ? 'Digite ou toque no microfone' : 'Digite sua mensagem…'} aria-label="Mensagem para a Jana"
            maxLength={1000} enterKeyHint="send" autoComplete="off" />
          {(() => {
            const b = botaoDoCampo(texto, ouvindo, temVoz);
            if (b === 'enviar') {
              return (
                <button type="submit" className="ch-enviar" disabled={!podeEnviar(texto, esperando, online)} aria-label="Enviar">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></svg>
                </button>
              );
            }
            return (
              <button type="button" className={'ch-enviar ch-mic' + (b === 'parar' ? ' ouvindo' : '')} onClick={microfone}
                disabled={b === 'microfone' && (!online || esperando)} aria-label={b === 'parar' ? 'Parar de ouvir' : 'Falar com a Jana'} aria-pressed={b === 'parar'}>
                {b === 'parar'
                  ? <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
                  : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" /></svg>}
              </button>
            );
          })()}
        </form>
      </div>
      </>}
    </>
  );
}
