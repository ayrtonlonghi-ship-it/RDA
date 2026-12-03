# -*- coding: utf-8 -*-
"""Mockup da nova tela Resumo Mensal (proposta v3.12) — para aprovação."""
from PIL import Image, ImageDraw, ImageFont

W, H = 1359, 1010
BG = (241, 242, 244)
CARD = (255, 255, 255)
AMARELO = (245, 179, 1)
DARK = (17, 17, 17)
GRAY = (110, 118, 128)
LINE = (232, 234, 238)
CHART = (31, 33, 36)

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

F = "C:/Windows/Fonts/segoeui.ttf"
FB = "C:/Windows/Fonts/segoeuib.ttf"
FSB = "C:/Windows/Fonts/segoeuisb.ttf"
def font(size, bold=False, semi=False):
    p = FB if bold else (FSB if semi else F)
    try: return ImageFont.truetype(p, size)
    except: return ImageFont.truetype("C:/Windows/Fonts/arial.ttf", size)

def card(x, y, w, h, radius=12, top_accent=False):
    d.rounded_rectangle([x, y, x + w, y + h], radius=radius, fill=CARD)
    if top_accent:
        d.rounded_rectangle([x, y, x + w, y + 14], radius=radius, fill=AMARELO)
        d.rectangle([x, y + 8, x + w, y + 14], fill=AMARELO)

def titulo_com_barra(x, y, texto, size=17):
    d.rectangle([x, y + 2, x + 4, y + 22], fill=AMARELO)
    d.text((x + 14, y), texto, font=font(size, bold=True), fill=DARK)

# ============ LINHA 1 — KPIs (só Autuações e Ocorrências atendidas) ============
kpis = [
    ("Autuações", "128", "DETRAN, DSV, AIIPPP e outras"),
    ("Ocorrências atendidas", "57", "Resultados informados pelas equipes"),
]
kx, kw, kh, gap = 50, 300, 120, 16
for i, (t, v, sub) in enumerate(kpis):
    x = kx + i * (kw + gap)
    card(x, 20, kw, kh, top_accent=True)
    d.text((x + 18, 34), t, font=font(14, semi=True), fill=DARK)
    d.text((x + 18, 56), v, font=font(34, bold=True), fill=DARK)
    d.text((x + 18, 104), sub, font=font(11), fill=GRAY)

# ============ LINHA 2 — Autuações por dia + Emprego e participação ============
card(50, 156, 750, 310)
titulo_com_barra(66, 174, "Autuações por dia")
d.text((66, 204), "Totais registrados no filtro atual", font=font(12), fill=GRAY)
pill = d.rounded_rectangle([700, 172, 784, 196], radius=12, fill=(238, 239, 242))
d.text((716, 177), "31 dias", font=font(12, semi=True), fill=DARK)

# gráfico de barras
cx, cy, cw, chh = 110, 240, 660, 180
base = cy + chh
d.line([cx, base, cx + cw, base], fill=LINE, width=2)
valores = [4, 6, 3, 8, 5, 9, 7, 12, 6, 4, 10, 8, 14, 9, 5, 11, 7, 6, 13, 8, 4, 9, 12, 6, 10, 5, 7, 3, 9, 11, 6]
bw = cw / len(valores)
for i, v in enumerate(valores):
    bh = (v / 14.0) * (chh - 26)
    d.rounded_rectangle([cx + i * bw + 3, base - bh, cx + (i + 1) * bw - 3, base - 1], radius=3, fill=CHART)
for dx, lab in [(0, "01"), (4, "05"), (9, "10"), (14, "15"), (19, "20"), (24, "25"), (30, "31")]:
    d.text((cx + dx * bw - 6, base + 6), lab, font=font(11), fill=GRAY)
d.text((cx - 34, cy - 4), "14", font=font(11), fill=GRAY)
d.text((cx - 34, base - 8), "0", font=font(11), fill=GRAY)

card(816, 156, 493, 310)
titulo_com_barra(832, 174, "Emprego e participação")
rows = [("Lançamentos", "23"), ("Dias com registros", "12 / 31"),
        ("Empregos de efetivo", "186"), ("Empregos de viaturas", "74")]
ry = 216
for i, (t, v) in enumerate(rows):
    d.text((832, ry), t, font=font(13), fill=DARK)
    d.text((1262 - d.textlength(v, font=font(16, bold=True)), ry - 2), v, font=font(16, bold=True), fill=DARK)
    if i < 3:
        d.line([832, ry + 32, 1292, ry + 32], fill=LINE, width=1)
    ry += 44
d.text((832, ry + 4), "Efetivo e viaturas são somas de empregos informados.", font=font(11), fill=GRAY)

# ============ LINHA 3 — NOVO QUADRO: Resumo operacional ============
card(50, 486, 750, 330)
titulo_com_barra(66, 504, "Resumo operacional")
d.text((66, 534), "Totais do filtro atual (mês, companhia, equipe, data e atividade)", font=font(12), fill=GRAY)

itens = [
    ("Drogas apreendidas", "2,4 kg"),
    ("Autuações estaduais", "96"),
    ("Veículos removidos", "18"),
    ("Autuações municipais", "24"),
    ("Motocicletas removidas", "9"),
    ("Armas apreendidas", "3"),
    ("Caminhões removidos", "2"),
    ("Nº de procurados recapturados", "2"),
]
col_w = (750 - 32) / 2
for i, (t, v) in enumerate(itens):
    col, row = i % 2, i // 2
    x = 66 + col * col_w
    y = 566 + row * 62
    d.text((x, y), t, font=font(13), fill=DARK)
    d.text((x + col_w - 60 - d.textlength(v, font=font(20, bold=True)), y - 4), v, font=font(20, bold=True), fill=DARK)
    d.line([x, y + 40, x + col_w - 16, y + 40], fill=LINE, width=1)

# ============ LINHA 4 — Últimos lançamentos (mantida) ============
card(50, 836, 1259, 150)
titulo_com_barra(66, 852, "Últimos lançamentos")
d.text((66, 882), "Responsável identificado em cada envio", font=font(12), fill=GRAY)
d.rounded_rectangle([50, 916, 1309, 956], radius=0, fill=(247, 248, 250))
for i, t in enumerate(["Data / atividade", "Equipe", "Responsável", "Autuações", "Drive"]):
    xs = [66, 300, 480, 760, 980]
    d.text((xs[i], 928), t, font=font(13, semi=True), fill=DARK)

img.save("mockup_resumo_geral.png")
print("OK mockup_resumo_geral.png", img.size)
