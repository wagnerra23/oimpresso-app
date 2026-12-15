import { describe, expect, it } from 'vitest';
import { destinoDoToque, pushNoBuild } from './push-regras';

describe('pushNoBuild', () => {
  it('liga só quando o build marcou VITE_PUSH=1 (google-services.json presente)', () => {
    expect(pushNoBuild('1')).toBe(true);
  });

  it('build sem push (VITE_PUSH ausente ou vazio) não chama o Firebase', () => {
    expect(pushNoBuild(undefined)).toBe(false);
    expect(pushNoBuild('')).toBe(false);
    expect(pushNoBuild('0')).toBe(false);
    expect(pushNoBuild('true')).toBe(false);
  });
});

describe('destinoDoToque (a Jana fala primeiro, ERP #12558)', () => {
  it('"/jana" abre a conversa; o resto, e dado ausente, abre o ponto como antes', () => {
    expect(destinoDoToque({ url: '/jana' })).toBe('jana');
    expect(destinoDoToque({ url: '/ponto/mobile' })).toBe('ponto');
    expect(destinoDoToque({})).toBe('ponto');
    expect(destinoDoToque(undefined)).toBe('ponto');
    expect(destinoDoToque({ url: 42 })).toBe('ponto');
  });
});
