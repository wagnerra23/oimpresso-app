// Resumo da manhã da Jana com o app fechado, SEM Firebase (ADR 0428; [W] 2026-12-15 "Manter sem Firebase"):
// notificação LOCAL que o próprio celular dispara todo dia na hora do resumo do dono (`hora_resumo` de
// GET /api/app/motor/cartoes). O texto não traz números — o celular não sabe o que o servidor tem; ao tocar, o app
// abre a conversa com a Jana, que mostra o resumo de verdade. Decisão urgente fica na tela de notificações.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { DEMO } from './api';

export const ID_RESUMO_JANA = 7700;
export const TEXTO_RESUMO = 'Bom dia! Toque para ver o que precisa de você hoje.';

/** "07:30" → { hour: 7, minute: 30 }; hora inválida → null (não agenda). */
export function horaParaAgendar(hora: string | null | undefined): { hour: number; minute: number } | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hora ?? '');
  if (!m) return null;
  const hour = Number(m[1]); const minute = Number(m[2]);
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}

const nativo = () => !DEMO && Capacitor.isNativePlatform();

/** Situação do lembrete: 'pendente' = ainda não perguntou a permissão. */
export async function estadoDoLembrete(): Promise<'ativo' | 'pendente' | 'negado' | 'indisponivel'> {
  if (!nativo()) return 'indisponivel';
  const p = await LocalNotifications.checkPermissions();
  return p.display === 'granted' ? 'ativo' : p.display === 'denied' ? 'negado' : 'pendente';
}

/** (Re)agenda o lembrete diário. Com `pedir`, pede a permissão se ainda não pediu. */
export async function agendarResumoDaJana(hora: string | null | undefined, pedir = false): Promise<'ativo' | 'negado' | 'indisponivel'> {
  const quando = horaParaAgendar(hora);
  if (!nativo() || !quando) return 'indisponivel';
  let p = await LocalNotifications.checkPermissions();
  if (p.display !== 'granted' && pedir) p = await LocalNotifications.requestPermissions();
  if (p.display !== 'granted') return 'negado';
  await LocalNotifications.cancel({ notifications: [{ id: ID_RESUMO_JANA }] }).catch(() => {});
  await LocalNotifications.schedule({ notifications: [{
    id: ID_RESUMO_JANA, title: 'Jana', body: TEXTO_RESUMO, extra: { url: '/jana' },
    schedule: { on: quando, allowWhileIdle: true }, isExactNotification: false,
  }] });
  return 'ativo';
}

let ouvindo = false;
/** Toque no lembrete da Jana abre a conversa. */
export function aoTocarLembreteDaJana(abrir: () => void) {
  if (!nativo() || ouvindo) return;
  ouvindo = true;
  LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
    if (a.notification.id === ID_RESUMO_JANA || (a.notification.extra as { url?: string } | undefined)?.url === '/jana') abrir();
  }).catch(() => { ouvindo = false; });
}
