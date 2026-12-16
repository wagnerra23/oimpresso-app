import { describe, expect, it } from 'vitest';
import { horaParaAgendar, TEXTO_RESUMO } from './lembreteJana';
import { textoDoLembrete } from './telas/Assistente';

// Resumo da manhã sem Firebase (ADR 0428): o celular agenda sozinho na hora do resumo do dono.
describe('lembrete da Jana', () => {
  it('converte a hora do resumo em hora e minuto para o agendamento diário', () => {
    expect(horaParaAgendar('07:30')).toEqual({ hour: 7, minute: 30 });
    expect(horaParaAgendar('06:00')).toEqual({ hour: 6, minute: 0 });
  });

  it('hora vazia ou inválida não agenda', () => {
    expect(horaParaAgendar(null)).toBeNull();
    expect(horaParaAgendar('')).toBeNull();
    expect(horaParaAgendar('7:30')).toBeNull();
    expect(horaParaAgendar('25:00')).toBeNull();
  });

  it('o texto do lembrete não traz números nem valor (o celular não sabe o que o servidor tem)', () => {
    expect(TEXTO_RESUMO).not.toMatch(/\d|R\$/);
  });

  it('a Jana responde conforme a permissão', () => {
    expect(textoDoLembrete('ativo', '07:30')).toContain('às 07:30');
    expect(textoDoLembrete('negado', '07:30')).toContain('ajustes do celular');
    expect(textoDoLembrete('indisponivel', null)).toContain('app instalado');
  });
});
