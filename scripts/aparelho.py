#!/usr/bin/env python3
"""Percorre o Financeiro do app de demonstração num Android emulado, tocando na tela como uma pessoa.

Dados fictícios (src/demo.ts); nada vai para servidor. Lê a tela pelo uiautomator (o que o leitor de tela lê) e falha se
o app cair, se uma tela não abrir ou se algo com texto ficar para fora da largura. Uso: scripts/aparelho.py <apk> <saida>
"""
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

APK, SAIDA = sys.argv[1], sys.argv[2]
PACOTE = 'com.oimpresso.app'
os.makedirs(SAIDA, exist_ok=True)
falhas, passos = [], []


def adb(*a, bruto=False, tempo=90):
    r = subprocess.run(['adb', *a], capture_output=True, timeout=tempo)
    return r.stdout if bruto else r.stdout.decode(errors='replace')


def tela():
    """[(texto, (x1, y1, x2, y2), classe)] do que está visível."""
    for _ in range(4):
        adb('shell', 'uiautomator', 'dump', '/sdcard/t.xml')
        x = adb('exec-out', 'cat', '/sdcard/t.xml')
        if x.lstrip().startswith('<?xml'):
            break
        time.sleep(1)
    else:
        return []
    itens, campos = [], 0
    for n in ET.fromstring(x).iter('node'):
        t = (n.get('text') or n.get('content-desc') or n.get('hint') or '').strip()
        if n.get('class', '').endswith('EditText'):
            # O Android entrega o rótulo do campo ao leitor de tela, mas não ao dump: o campo vai pela ordem na tela.
            campos += 1
            t = f'[campo {campos}] {t}'
        b = [int(v) for v in re.findall(r'-?\d+', n.get('bounds', '')) or [0, 0, 0, 0]]
        if b[2] > b[0] and b[3] > b[1]:
            itens.append((t, b, n.get('class', '')))
    return itens


def achar(padrao, segundos=25, ultimo=False):
    fim = time.time() + segundos
    while time.time() < fim:
        a = [i for i in tela() if re.search(padrao, i[0])]
        if a:
            return a[-1] if ultimo else a[0]
        time.sleep(1)
    return None


def tocar(padrao, segundos=25, ultimo=False):
    i = achar(padrao, segundos, ultimo)
    if i is None:
        raise RuntimeError(f'não achei "{padrao}" na tela: ' + ' | '.join(t for t, *_ in tela() if t)[:600])
    x1, y1, x2, y2 = i[1]
    adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
    time.sleep(1.5)


def conferir(nome, *esperados):
    itens = tela()
    texto = ' | '.join(t for t, *_ in itens if t)
    for e in esperados:
        if not re.search(e, texto):
            falhas.append(f'{nome}: falta "{e}"')
    larg = max((b[2] for _, b, c in itens if c.endswith('FrameLayout')), default=0)
    for t, b, _ in itens:
        if t and larg and b[2] > larg + 2:
            falhas.append(f'{nome}: passa da tela: "{t[:40]}"')
    if re.search(r'undefined|NaN|Invalid Date', texto):
        falhas.append(f'{nome}: texto quebrado')
    with open(f'{SAIDA}/{len(passos):02d}-{re.sub("[^a-z0-9]+", "-", nome.lower())}.png', 'wb') as f:
        f.write(adb('exec-out', 'screencap', '-p', bruto=True))
    passos.append(nome)
    print(f'--- {nome}\n{texto[:700]}', flush=True)


def vivo(nome):
    if not adb('shell', 'pidof', PACOTE).strip():
        falhas.append(f'{nome}: o app fechou sozinho')


def abrir_app():
    adb('shell', 'monkey', '-p', PACOTE, '-c', 'android.intent.category.LAUNCHER', '1')


def entrar():
    abrir_app()
    if achar(r'^\[campo 2\]', 90) is None:
        raise RuntimeError('a tela de entrada não abriu: ' + ' | '.join(t for t, *_ in tela() if t)[:400])
    for _ in range(3):  # aparelho lento: o teclado ainda abrindo perde o que foi digitado
        tocar(r'^\[campo 1\]')
        adb('shell', 'input', 'text', 'demo')
        if achar(r'^\[campo 1\].*demo', 5):
            break
    tocar(r'^\[campo 2\]')
    adb('shell', 'input', 'text', 'demo123')
    adb('shell', 'input', 'keyevent', '111')  # fecha o teclado sem voltar
    time.sleep(1)
    tocar(r'^Entrar$', ultimo=True)


def financeiro():
    tocar(r'Abrir menu', 40)
    tocar(r'^Mais$', ultimo=True)
    for _ in range(4):
        if achar(r'^Financeiro', 3):
            break
        adb('shell', 'input', 'swipe', '300', '900', '300', '400', '300')
    tocar(r'^Financeiro', ultimo=True)


def roteiro():
    entrar()
    financeiro()
    conferir('Hoje', r'Pagar hoje', r'Receber hoje')
    tocar(r'^Pagar$')
    conferir('Pagar', r'\[campo 1\]', r'Confirmar pagamento')
    adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0')
    adb('shell', 'settings', 'put', 'system', 'user_rotation', '1')
    time.sleep(3)
    conferir('Pagar deitado')
    vivo('girar')
    adb('shell', 'settings', 'put', 'system', 'user_rotation', '0')
    time.sleep(3)
    conferir('Pagar depois de girar', r'Confirmar pagamento')
    adb('shell', 'cmd', 'uimode', 'night', 'yes')
    time.sleep(3)
    conferir('Pagar com o celular no escuro', r'Confirmar pagamento')
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
    time.sleep(2)
    abrir_app()
    time.sleep(3)
    conferir('Voltar de outro app', r'Confirmar pagamento')
    adb('shell', 'svc', 'wifi', 'disable')
    adb('shell', 'svc', 'data', 'disable')
    time.sleep(3)
    tocar(r'Confirmar pagamento')
    time.sleep(2)
    conferir('Pago sem rede (demonstração)', r'Pago')
    adb('shell', 'svc', 'wifi', 'enable')
    adb('shell', 'svc', 'data', 'enable')
    vivo('rede')
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
    time.sleep(2)
    conferir('Botão voltar do Android', r'Pagar hoje')
    tocar(r'^Lançamentos$')
    conferir('Lançamentos', r'Saldo do mês')
    tocar(r'\+ Novo')
    conferir('Novo lançamento', r'\[campo 2\]', r'Salvar|Lançar')
    adb('shell', 'settings', 'put', 'system', 'font_scale', '1.3')
    time.sleep(6)
    vivo('letra grande')
    if achar(r'Use o mesmo usuário', 4):
        entrar()
    adb('shell', 'am', 'force-stop', PACOTE)
    abrir_app()
    if achar(r'Use o mesmo usuário', 20):
        entrar()
    financeiro()
    conferir('Hoje com letra grande', r'Pagar hoje')
    tocar(r'^Pagar$')
    conferir('Pagar com letra grande', r'\[campo 1\]')


print(adb('install', '-r', '-g', APK, tempo=300).strip())
print('Android', adb('shell', 'getprop', 'ro.build.version.release').strip(), '·', adb('shell', 'wm', 'size').strip())
print(adb('shell', 'dumpsys', 'webviewupdate')[:400])
adb('shell', 'settings', 'put', 'system', 'font_scale', '1.0')
adb('logcat', '-c')
try:
    roteiro()
except Exception as e:  # noqa: BLE001 — o motivo vai para o relatório
    falhas.append(str(e))
    with open(f'{SAIDA}/99-parou.png', 'wb') as f:
        f.write(adb('exec-out', 'screencap', '-p', bruto=True))
log = adb('logcat', '-d')
for linha in log.splitlines():
    if 'Error injecting safe area CSS' in linha:  # aviso do Capacitor antes de a página existir
        continue
    if 'FATAL EXCEPTION' in linha or ('Capacitor/Console' in linha and ' E ' in linha):
        falhas.append('log: ' + linha[-300:])
print('\nPassos:', len(passos))
print('\n'.join('FALHA ' + f for f in falhas) if falhas else 'Nenhuma falha.')
sys.exit(1 if falhas else 0)
