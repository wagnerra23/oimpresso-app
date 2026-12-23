// Comprovantes do lançamento (foto do recibo, boleto pago, nota): os mesmos anexos do título na web
// (fin_titulo_anexos). Fotografar ou escolher da galeria reaproveita a câmera e as regras da aba Anexos da OS.
import { Browser } from '@capacitor/browser';
import { useEffect, useState } from 'react';
import { useAjustes } from '../ajustes';
import { cancelouEscolha, ehImagem, erroDoEnvio, textoAnexo, type OrigemAnexo } from '../anexos-regras';
import { api, type AnexoOs, type ListaAnexosOs } from '../api';
import { escolherFoto } from '../camera';
import { novaChave } from '../venda';

export function ComprovantesLancamento({ id, avisar }: { id: number; avisar?: (texto: string, tom?: 'ok' | 'warn' | 'erro') => void }) {
  const ajustes = useAjustes();
  const [lista, setLista] = useState<ListaAnexosOs | null>(null);
  const [oculto, setOculto] = useState(false);
  const [enviando, setEnviando] = useState<OrigemAnexo | null>(null);
  const [vendo, setVendo] = useState<AnexoOs | null>(null);

  useEffect(() => {
    let vivo = true;
    setLista(null); setOculto(false);
    // ERP anterior à rota (404) ou falha: a seção some e o resto do lançamento segue na tela.
    api.anexosLancamento(id).then((l) => { if (vivo) setLista(l); }).catch(() => { if (vivo) setOculto(true); });
    return () => { vivo = false; };
  }, [id]);

  const enviar = async (origem: OrigemAnexo) => {
    setEnviando(origem);
    try {
      const arquivo = await escolherFoto(origem);
      if (!arquivo) return;
      const novo = await api.enviarAnexoLancamento(id, arquivo, origem, novaChave());
      setLista((l) => (l ? { ...l, itens: [novo, ...l.itens.filter((a) => a.id !== novo.id)] } : l));
      avisar?.('Comprovante guardado.', 'ok');
    } catch (e) {
      if (!cancelouEscolha(e)) avisar?.(erroDoEnvio(e, 'lancamento'), 'erro');
    } finally { setEnviando(null); }
  };
  const abrir = (a: AnexoOs) => {
    if (ehImagem(a) && (a.miniatura || a.url)) setVendo(a);
    else if (/^https:\/\//.test(a.url)) void Browser.open({ url: a.url });
  };

  if (oculto || !lista || (lista.itens.length === 0 && !lista.pode_enviar)) return null;
  return (
    <section className="fd-comp" aria-label="Comprovantes">
      <h3 className="fd-titulo">Comprovantes{lista.itens.length > 0 && <span>{lista.itens.length}</span>}</h3>
      {lista.itens.length > 0 && (
        <div className="anx-grade">
          {lista.itens.map((a) => (
            <button key={a.id} className="anx-item" onClick={() => abrir(a)} aria-label={a.nome}>
              {ehImagem(a) && a.miniatura ? <img className="anx-mini" src={a.miniatura} alt="" loading="lazy" />
                : <span className={'anx-mini anx-vazia' + (ehImagem(a) ? '' : ' pdf')}>{ehImagem(a) ? '' : 'PDF'}<i>{a.nome}</i></span>}
              <span className="anx-txt">{textoAnexo(a)}</span>
            </button>
          ))}
        </div>
      )}
      {lista.pode_enviar && (
        <div className={'ld-secundarias' + (ajustes.app_anexos_camera ? '' : ' fd-uma')}>
          {ajustes.app_anexos_camera && <button className="oi-btn" disabled={enviando !== null} onClick={() => enviar('camera')}>{enviando === 'camera' ? 'Enviando…' : 'Tirar foto'}</button>}
          <button className="oi-btn" disabled={enviando !== null} onClick={() => enviar('galeria')}>{enviando === 'galeria' ? 'Enviando…' : 'Da galeria'}</button>
        </div>
      )}
      {vendo && (
        <div className="anx-ver" role="dialog" aria-modal="true" aria-label={vendo.nome} onClick={() => setVendo(null)}>
          <img src={vendo.url || vendo.miniatura || ''} alt={vendo.nome} />
          <span>{textoAnexo(vendo)}</span>
          <button className="oi-btn" onClick={() => setVendo(null)}>Fechar</button>
        </div>
      )}
    </section>
  );
}
