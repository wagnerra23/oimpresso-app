// Tarefas na conversa da Jana (pedido [W] 2026-12-15). Ver, concluir e criar sem sair da conversa.
// Criar segue a ADR 0440: a Jana só monta o cartão; o usuário confere e toca em "Criar tarefa", e só então
// o app grava (POST /api/app/tarefas, ERP #12561 — a mesma gravação da tela web). O pedido é entendido
// AQUI, por regra, sem ir ao modelo: nada que o usuário não viu no cartão é gravado.
import { useEffect, useRef, useState } from 'react';
import { api, ErroApi, type ResponsavelTarefa, type Tarefa } from '../api';

/** Erro das rotas de tarefa em PT-BR (o 429 do Laravel chega em inglês). */
export function erroDaTarefa(e: unknown): string {
  if (e instanceof ErroApi && e.status === 403) return 'Sua empresa não tem o módulo de tarefas, ou seu usuário não tem acesso.';
  if (e instanceof ErroApi && e.status === 429) return 'Muitas tarefas em pouco tempo. Espere um minuto.';
  return e instanceof Error && e.message ? e.message : 'Não foi possível salvar a tarefa.';
}

export interface RascunhoTarefa { titulo: string; responsavel: string | null; prazo: string | null }

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function diaDaqui(dias: number, hoje = new Date()): string {
  const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const PEDIDO = /^\s*(?:jana[,\s]+)?(?:(?:por\s+favor|pfv?)[,\s]+)?(?:cri[ae]r?|abr[ae]|abrir|anot[ae]r?|coloc[ae]r?|faz(?:er)?|nova)\s+(?:uma\s+)?(?:nova\s+)?tarefa\b[\s:,-]*/i;

/**
 * "Cria uma tarefa para o Felipe conferir a arte amanhã" → { titulo: "Conferir a arte", responsavel: "Felipe",
 * prazo: amanhã }. Null quando o texto não é pedido de tarefa. `responsavel` é o NOME dito; quem confere se a
 * pessoa existe é o cartão, contra a lista do servidor.
 */
export function pedidoDeTarefa(texto: string, hoje = new Date()): RascunhoTarefa | null {
  const m = PEDIDO.exec(texto);
  if (!m) return null;
  let resto = texto.slice(m[0].length).trim();
  let prazo: string | null = null;
  // `\b` do JS não vê "ã" como letra: limites explícitos.
  const datas: Array<[RegExp, number]> = [[/(?<![\wÀ-ÿ])depois\s+de\s+amanh[ãa](?![\wÀ-ÿ])/i, 2], [/(?<![\wÀ-ÿ])amanh[ãa](?![\wÀ-ÿ])/i, 1], [/(?<![\wÀ-ÿ])hoje(?![\wÀ-ÿ])/i, 0]];
  for (const [re, dias] of datas) {
    if (re.test(resto)) { prazo = diaDaqui(dias, hoje); resto = resto.replace(re, ' '); break; }
  }
  resto = resto.replace(/\s+(?:para|pra|at[ée])\s*$/i, ' ');
  let responsavel: string | null = null;
  const p = /^(?:para|pra|pro)\s+(?:o\s+|a\s+)?([A-Za-zÀ-ÿ]+)\b[\s:,-]*/i.exec(resto);
  if (p) { responsavel = p[1]; resto = resto.slice(p[0].length); }
  resto = resto.replace(/\s{2,}/g, ' ').replace(/[\s.,;-]+$/, '').trim();
  return { titulo: resto ? resto[0].toUpperCase() + resto.slice(1) : '', responsavel, prazo };
}

/** "Minhas tarefas", "o que tenho para fazer?", "quais são as minhas tarefas". */
export function pedeMinhasTarefas(texto: string): boolean {
  const t = sem(texto);
  return /\bminhas\s+tarefas\b/.test(t) || /\bo\s+que\s+(?:eu\s+)?tenho\s+(?:pra|para)\s+fazer\b/.test(t)
    || /\bquais\s+(?:sao\s+)?(?:as\s+)?(?:minhas\s+)?tarefas\b/.test(t);
}

/** Primeiro nome dito → pessoa da lista (sem acento e sem caixa). Mais de uma com o mesmo nome: nenhuma. */
export function acharResponsavel(nome: string | null, lista: ResponsavelTarefa[]): ResponsavelTarefa | null {
  if (!nome) return null;
  const alvo = sem(nome);
  const achados = lista.filter((r) => sem(r.nome).split(/\s+/)[0] === alvo);
  return achados.length === 1 ? achados[0] : null;
}

type Prazo = 'sem' | 'hoje' | 'amanha' | 'data';
function prazoInicial(prazo: string | null, hoje = new Date()): Prazo {
  if (!prazo) return 'sem';
  if (prazo === diaDaqui(0, hoje)) return 'hoje';
  if (prazo === diaDaqui(1, hoje)) return 'amanha';
  return 'data';
}

export function CartaoNovaTarefa({ rascunho, online, aoCriar, aoCancelar }: {
  rascunho: RascunhoTarefa; online: boolean; aoCriar: (mensagem: string) => void; aoCancelar: () => void;
}) {
  const [titulo, setTitulo] = useState(rascunho.titulo);
  const [lista, setLista] = useState<ResponsavelTarefa[] | null>(null);
  const [eu, setEu] = useState<number | null>(null);
  const [quem, setQuem] = useState<number | null>(null);
  const [naoAchei, setNaoAchei] = useState<string | null>(null);
  const [prazo, setPrazo] = useState<Prazo>(prazoInicial(rascunho.prazo));
  const [data, setData] = useState(rascunho.prazo ?? diaDaqui(2));
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);

  useEffect(() => {
    api.responsaveisTarefa().then((r) => {
      setLista(r.responsaveis); setEu(r.eu);
      const achado = acharResponsavel(rascunho.responsavel, r.responsaveis);
      setQuem(achado?.id ?? r.eu);
      if (rascunho.responsavel && !achado) setNaoAchei(rascunho.responsavel);
    }).catch((e) => setErro(erroDaTarefa(e)));
  }, [rascunho.responsavel]);

  const prazoFinal = prazo === 'sem' ? null : prazo === 'hoje' ? diaDaqui(0) : prazo === 'amanha' ? diaDaqui(1) : data;
  const podeCriar = titulo.trim().length >= 3 && lista !== null && !gravando && online;
  const criar = async () => {
    setErro(null); setGravando(true);
    try {
      const r = await api.criarTarefa({ titulo: titulo.trim(), responsavel_id: quem !== eu ? quem : null, prazo: prazoFinal });
      aoCriar(r.mensagem);
    } catch (e) { setErro(erroDaTarefa(e)); } finally { setGravando(false); }
  };

  return (
    <div className="jd-cartao" role="group" aria-label="Nova tarefa">
      <div className="jd-topo"><b>Nova tarefa</b></div>
      <input className="jd-outro" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={255}
        placeholder="O que precisa ser feito?" aria-label="Título da tarefa" autoFocus={!rascunho.titulo} />
      <label className="jt-campo">
        <span className="p4-rotulo">Para quem</span>
        <select value={quem ?? ''} disabled={!lista || lista.length < 2} onChange={(e) => setQuem(Number(e.target.value))} aria-label="Responsável">
          {!lista && <option value="">Carregando…</option>}
          {lista?.map((r) => <option key={r.id} value={r.id}>{r.id === eu ? `${r.nome} (eu)` : r.nome}</option>)}
        </select>
      </label>
      {naoAchei && <p className="jd-aviso">{`Não achei "${naoAchei}" na equipe. Escolha a pessoa na lista.`}</p>}
      <div className="jt-campo">
        <span className="p4-rotulo">Prazo</span>
        <div className="jd-motivos">
          {([['sem', 'Sem prazo'], ['hoje', 'Hoje'], ['amanha', 'Amanhã'], ['data', 'Outra data']] as const).map(([k, rot]) => (
            <button key={k} type="button" className={'pd-chip' + (prazo === k ? ' ativo' : '')} aria-pressed={prazo === k} onClick={() => setPrazo(k)}>{rot}</button>
          ))}
        </div>
        {prazo === 'data' && <input type="date" className="jd-outro" value={data} min={diaDaqui(0)} onChange={(e) => setData(e.target.value)} aria-label="Data do prazo" />}
      </div>
      {erro && <p className="jd-erro" role="alert">{erro}</p>}
      <div className="jd-acoes">
        <button className="jd-btn jd-principal" disabled={!podeCriar} onClick={criar}>{gravando ? 'Criando…' : 'Criar tarefa'}</button>
        <button className="jd-btn sec" disabled={gravando} onClick={aoCancelar}>Cancelar</button>
      </div>
    </div>
  );
}

const MAX_NA_CONVERSA = 5;

export function CartaoMinhasTarefas({ online, aoConcluir, verTodas }: {
  online: boolean; aoConcluir: (mensagem: string) => void; verTodas?: () => void;
}) {
  const [itens, setItens] = useState<Tarefa[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [concluindo, setConcluindo] = useState<string | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => { api.tarefas('todo').then((r) => setItens(r.itens)).catch((e) => setErro(erroDaTarefa(e))); }, []);
  // Chega depois da rolagem da conversa: rola até o fim do cartão quando a lista aparece.
  useEffect(() => { if (itens || erro) caixa.current?.scrollIntoView?.({ block: 'end', behavior: 'smooth' }); }, [itens === null, erro]);

  const concluir = async (t: Tarefa) => {
    setErro(null); setConcluindo(t.id);
    try {
      await api.concluirTodo(t.id.replace('todo:', ''));
      setItens((x) => (x ?? []).filter((i) => i.id !== t.id));
      aoConcluir(`Concluída: ${t.titulo}.`);
    } catch (e) { setErro(erroDaTarefa(e)); } finally { setConcluindo(null); }
  };

  return (
    <div ref={caixa} className="jd-cartao" role="group" aria-label="Minhas tarefas">
      <div className="jd-topo"><b>Minhas tarefas</b>{itens && <span className="oi-mono">{itens.length}</span>}</div>
      {!itens && !erro && <p className="jd-para">Carregando…</p>}
      {itens?.length === 0 && <p className="jd-para">Nenhuma tarefa aberta. Tudo em dia.</p>}
      {itens?.slice(0, MAX_NA_CONVERSA).map((t) => (
        <div key={t.id} className="jt-item">
          <div className="jt-texto">
            <span>{t.titulo}</span>
            {t.prazo && <small className={t.atrasado ? 'jt-atrasada' : undefined}>{t.atrasado ? 'Atrasada · ' : ''}{prazoCurto(t.prazo)}</small>}
          </div>
          <button className="jd-btn sec" disabled={!online || concluindo !== null} onClick={() => concluir(t)}>
            {concluindo === t.id ? 'Concluindo…' : 'Concluir'}
          </button>
        </div>
      ))}
      {erro && <p className="jd-erro" role="alert">{erro}</p>}
      {verTodas && itens && itens.length > 0 && (
        <button className="jd-btn txt" onClick={verTodas}>{itens.length > MAX_NA_CONVERSA ? `Ver todas (${itens.length})` : 'Abrir em Tarefas'}</button>
      )}
    </div>
  );
}

/** "2026-12-16" → "16/12". */
export function prazoCurto(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-');
  return d && m ? `${d}/${m}` : iso;
}
