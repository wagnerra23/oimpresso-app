// "Atualize o aplicativo": aparece quando o ERP não aceita mais a versão instalada (resposta 426). A pessoa continua
// conectada: depois de atualizar, abre onde estava. Sem isso o app mostraria um erro em cada tela.
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import logo from '../assets/oimpresso-logo.png';
import { LOJA_ANDROID, VERSAO } from '../versao';

export function Atualizar({ mensagem, tentarDeNovo }: { mensagem: string; tentarDeNovo: () => void }) {
  const android = Capacitor.getPlatform() === 'android';
  return (
    <div className="oi-scroll">
      <div className="p4-vazio" role="alert" style={{ paddingTop: 96, gap: 12 }}>
        <img src={logo} alt="" style={{ width: 56 }} />
        <b>Atualize o aplicativo</b>
        <span>{mensagem}</span>
        {!android && <span>Abra a App Store, procure por oimpresso e toque em Atualizar.</span>}
        <span style={{ fontSize: 11.5, color: 'var(--text-mute)' }}>Versão instalada: {VERSAO}</span>
      </div>
      <div className="oi-section">
        {android && <button className="p4-cta" onClick={() => Browser.open({ url: LOJA_ANDROID })}>Abrir a Google Play</button>}
        <button className="oi-btn block" style={{ minHeight: 48 }} onClick={tentarDeNovo}>Já atualizei</button>
      </div>
    </div>
  );
}
