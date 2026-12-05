"""Ícones do app VivaFibro (com.oimpresso.fisio) a partir do símbolo oficial.

Fonte: fisio-twa/marca/vivafibro-app.png — cópia de public/uniafibro/vivafibro-app.png do repo do ERP
(o mesmo ícone do site vivafibro.com.br e do app instalado pelo navegador). Não desenhar à mão.

Uso: python -I fisio-twa/scripts/icone-vivafibro.py
Gera mipmap-*/ic_launcher.png (o símbolo com os cantos arredondados) e play-icon-512.png
(quadrado cheio no roxo do manual, #42307D: a Play aplica a própria máscara).
"""
import os

from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
TWA = os.path.dirname(AQUI)
FONTE = os.path.join(TWA, "marca", "vivafibro-app.png")
ROXO = (66, 48, 125, 255)  # #42307D, fundo do próprio símbolo

TAMANHOS = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}

fonte = Image.open(FONTE).convert("RGBA")

for pasta, lado in TAMANHOS.items():
    destino = os.path.join(TWA, "app", "src", "main", "res", f"mipmap-{pasta}", "ic_launcher.png")
    fonte.resize((lado, lado), Image.LANCZOS).save(destino, optimize=True)

cheio = Image.new("RGBA", (512, 512), ROXO)
cheio.alpha_composite(fonte.resize((420, 420), Image.LANCZOS), (46, 46))
cheio.convert("RGB").save(os.path.join(TWA, "play-icon-512.png"), optimize=True)
print("ok")
