// A versão enviada ao ERP é a mesma do pacote, e a resposta 426 leva à tela de atualizar sem apagar o acesso.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import fluxoAndroid from '../.github/workflows/android-release.yml?raw';
import gradle from '../android/app/build.gradle?raw';
import xcode from '../ios/App/App.xcodeproj/project.pbxproj?raw';
import pacote from '../package.json';

const request = vi.fn();
const remove = vi.fn();
const guardado: Record<string, string> = {};
vi.mock('@capacitor/core', () => ({ CapacitorHttp: { request: (o: unknown) => request(o) }, Capacitor: { getPlatform: () => 'web', isNativePlatform: () => false } }));
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: ({ key }: { key: string }) => Promise.resolve({ value: guardado[key] ?? null }),
    set: ({ key, value }: { key: string; value: string }) => { guardado[key] = value; return Promise.resolve(); },
    remove: ({ key }: { key: string }) => { remove(key); delete guardado[key]; return Promise.resolve(); },
  },
}));

const { api, carregarToken, encerrarAcesso, lojaDeVenda, guardarLojaDeVenda, quandoDesatualizar, quandoExpirar, sair } = await import('./api');
const { CABECALHO_VERSAO, VERSAO } = await import('./versao');
const resp = (status: number, data: unknown = {}) => ({ status, data, headers: {}, url: '' });

beforeEach(async () => { request.mockReset(); remove.mockReset(); for (const k of Object.keys(guardado)) delete guardado[k]; guardado['oi.token'] = 'abc'; await carregarToken(); });

describe('versão do aplicativo', () => {
  it('é a mesma do package.json', () => {
    expect(VERSAO).toBe(pacote.version);
  });

  it('é a mesma que vai às lojas e ao log de falhas', () => {
    expect(gradle).toContain(`versionName "${VERSAO}"`);
    expect([...xcode.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1])).toEqual([VERSAO, VERSAO]);
    expect(fluxoAndroid).toContain(`oimpresso-app@${VERSAO}+`);
  });

  it('vai em todo pedido', async () => {
    request.mockResolvedValue(resp(200, {}));
    await api.dashboard();
    expect(request.mock.calls[0][0].headers[CABECALHO_VERSAO]).toBe(VERSAO);
  });

  it('426 avisa para atualizar e mantém a pessoa conectada', async () => {
    const desatualizar = vi.fn(), expirar = vi.fn();
    quandoDesatualizar(desatualizar); quandoExpirar(expirar);
    request.mockResolvedValue(resp(426, { message: 'Esta versão do aplicativo não funciona mais. Atualize para continuar.', atualizar: true, versao_minima: '2.0' }));
    await expect(api.dashboard()).rejects.toMatchObject({ status: 426, codigo: 'atualizar' });
    expect(desatualizar).toHaveBeenCalledWith('Esta versão do aplicativo não funciona mais. Atualize para continuar.');
    expect(expirar).not.toHaveBeenCalled();
    expect(guardado['oi.token']).toBe('abc');
  });
});

describe('sair da conta', () => {
  it('encerra o acesso no servidor com o token deste aparelho e depois o apaga', async () => {
    request.mockResolvedValue(resp(200, { ok: true }));
    await encerrarAcesso();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toMatchObject({ method: 'POST', url: 'https://oimpresso.com/api/app/sair', headers: { Authorization: 'Bearer abc' } });
    expect(guardado['oi.token']).toBeUndefined();
  });

  it('sem internet, sai do aparelho do mesmo jeito', async () => {
    request.mockRejectedValue(new Error('offline'));
    await encerrarAcesso();
    expect(guardado['oi.token']).toBeUndefined();
  });

  it('acesso recusado pelo servidor não chama a saída de novo', async () => {
    request.mockResolvedValue(resp(401));
    await expect(api.dashboard()).rejects.toMatchObject({ status: 401 });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('esquece a loja escolhida para vender', async () => {
    await guardarLojaDeVenda(7);
    expect(await lojaDeVenda()).toBe(7);
    await sair();
    expect(await lojaDeVenda()).toBeNull();
  });
});
