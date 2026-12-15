// Voz na conversa da Jana (pedido [W] 2026-12-15, D18): falar em vez de digitar e ouvir a resposta.
// No celular usa o reconhecimento e a fala do próprio aparelho (plugins capacitor-community, sem servidor e sem custo);
// no navegador, a Web Speech API quando existe. Nada de áudio sai do aparelho para o oimpresso: chega só o texto.
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

const IDIOMA = 'pt-BR';

type ReconhecedorWeb = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void;
};
const ReconhecedorWebCtor = (): (new () => ReconhecedorWeb) | null => {
  const w = globalThis as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => ReconhecedorWeb) | null;
};

/** Tira do texto o que soa mal em voz alta: marcação, links, emoji e listas; corta em ~600 letras na frase. */
export function textoParaFalar(t: string): string {
  let s = t
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#>]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > 600) {
    const corte = s.lastIndexOf('. ', 600);
    s = s.slice(0, corte > 200 ? corte + 1 : 600).trim();
  }
  return s;
}

/** Mensagem em PT-BR para cada falha do microfone. */
export function erroDaVoz(codigo: string): string {
  if (/not-allowed|denied|permission/i.test(codigo)) return 'Sem permissão do microfone. Dá para liberar nos ajustes do celular.';
  if (/no-speech|no match|nomatch/i.test(codigo)) return 'Não ouvi nada. Toque no microfone e fale de novo.';
  if (/network/i.test(codigo)) return 'O reconhecimento de voz precisa de internet.';
  return 'Não deu para usar o microfone agora.';
}

export async function vozDisponivel(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) return SpeechRecognition.available().then((r) => r.available, () => false);
  return ReconhecedorWebCtor() !== null;
}

let pararAtual: (() => void) | null = null;

/** Ouve até a pessoa parar de falar (ou `pararDeOuvir`). `aoParcial` recebe o texto enquanto ela fala. */
export async function ouvir(aoParcial: (t: string) => void): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const p = await SpeechRecognition.checkPermissions();
    if (p.speechRecognition !== 'granted') {
      const r = await SpeechRecognition.requestPermissions();
      if (r.speechRecognition !== 'granted') throw new Error('permission');
    }
    let ultimo = '';
    await SpeechRecognition.removeAllListeners();
    await SpeechRecognition.addListener('partialResults', (d) => { ultimo = d.matches?.[0] ?? ultimo; aoParcial(ultimo); });
    return new Promise<string>((resolve, reject) => {
      SpeechRecognition.addListener('listeningState', (d) => { if (d.status === 'stopped') { pararAtual = null; resolve(ultimo.trim()); } });
      pararAtual = () => { SpeechRecognition.stop().catch(() => {}); };
      SpeechRecognition.start({ language: IDIOMA, partialResults: true, popup: false, maxResults: 1 }).catch((e) => { pararAtual = null; reject(e); });
    });
  }
  const Ctor = ReconhecedorWebCtor();
  if (!Ctor) throw new Error('indisponivel');
  const rec = new Ctor();
  rec.lang = IDIOMA; rec.interimResults = true; rec.continuous = false;
  let texto = '';
  return new Promise<string>((resolve, reject) => {
    rec.onresult = (e) => {
      texto = Array.from(e.results).map((r) => r[0]?.transcript ?? '').join('');
      aoParcial(texto);
    };
    rec.onerror = (e) => { pararAtual = null; if (e.error === 'no-speech' || e.error === 'aborted') resolve(''); else reject(new Error(e.error)); };
    rec.onend = () => { pararAtual = null; resolve(texto.trim()); };
    pararAtual = () => rec.stop();
    rec.start();
  });
}

export function pararDeOuvir() { pararAtual?.(); }

/** Lê em voz alta (para a fala anterior, se houver). */
export async function falar(texto: string): Promise<void> {
  const t = textoParaFalar(texto);
  if (!t) return;
  if (Capacitor.isNativePlatform()) {
    await TextToSpeech.stop().catch(() => {});
    await TextToSpeech.speak({ text: t, lang: IDIOMA, rate: 1.05 });
    return;
  }
  const s = globalThis.speechSynthesis;
  if (!s) return;
  s.cancel();
  const u = new SpeechSynthesisUtterance(t);
  u.lang = IDIOMA;
  u.rate = 1.05;
  await new Promise<void>((resolve) => { u.onend = () => resolve(); u.onerror = () => resolve(); s.speak(u); });
}

export function calar() {
  if (Capacitor.isNativePlatform()) TextToSpeech.stop().catch(() => {});
  else globalThis.speechSynthesis?.cancel();
}
