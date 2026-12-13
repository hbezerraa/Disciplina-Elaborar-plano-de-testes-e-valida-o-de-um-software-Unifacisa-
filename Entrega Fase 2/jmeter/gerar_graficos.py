"""Gráficos em SVG a partir das séries geradas por analisar_resultados.py (<nome>-serie.csv).

Uso (dentro da pasta jmeter):
  python gerar_graficos.py resultados/stress-serie.csv relatorios/graficos/stress.svg --titulo "Teste de stress até 2.400 usuários" --ruptura 14 --rotulo-ruptura "Primeiros erros e ruptura (1.200 usuários)" --recuperacao 28
  python gerar_graficos.py resultados/stress-ate-800-serie.csv relatorios/graficos/stress-ate-800.svg --titulo "Teste de stress até 800 usuários" --recuperacao 12

Painéis empilhados com o mesmo eixo de tempo (um eixo vertical por painel, sem eixo duplo):
usuários ativos, vazão, p95 do tempo de resposta (escala logarítmica) e porcentagem de erros.
"""
import argparse
import csv
import math
from pathlib import Path

SUPERFICIE = "#ffffff"
TINTA = "#191919"
TINTA_2 = "#666666"
GRADE = "#e7e7e7"
EIXO = "#c2c2c2"
SERIE = "#257de0"
SERIE_2 = "#f47230"
FAIXA = "#f2f2f2"
FONTE = "Segoe UI, system-ui, -apple-system, sans-serif"

LARGURA = 960
MARGEM_E, MARGEM_D = 78, 150
ALTURA_PAINEL, ESPACO_TITULO, ESPACO_ENTRE = 150, 30, 26


def br(n, casas=0):
    s = f"{n:,.{casas}f}"
    return s.replace(",", "X").replace(".", ",").replace("X", ".")


def ticks_lineares(maximo, alvo=4):
    if maximo <= 0:
        return [0, 1]
    bruto = maximo / alvo
    mag = 10 ** math.floor(math.log10(bruto))
    passo = next(m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= bruto)
    topo = math.ceil(maximo / passo) * passo
    return [i * passo for i in range(int(round(topo / passo)) + 1)]


def esc(t):
    return str(t).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def texto(x, y, t, tam=11, cor=TINTA_2, ancora="start", peso=400, extra=""):
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-family="{FONTE}" font-size="{tam}" fill="{cor}" '
            f'text-anchor="{ancora}" font-weight="{peso}" style="font-variant-numeric: tabular-nums" {extra}>{esc(t)}</text>')


def ler_serie(caminho):
    with open(caminho, encoding="utf-8") as f:
        linhas = list(csv.DictReader(f, delimiter=";"))
    num = lambda v: float(v) if v not in ("", None) else None
    return [{k: num(v) for k, v in l.items()} for l in linhas]


def painel(svg, y0, serie, campo, titulo, unidade, x_de, total_min, log=False, limiares=(), formato=lambda v: br(v), extras=(), rotulo=None):
    largura_plot = LARGURA - MARGEM_E - MARGEM_D
    campos = [(campo, SERIE, rotulo)] + list(extras)
    linhas_serie = [([(p["segundo"] / 60, p[c]) for p in serie if p.get(c) is not None], cor, rot) for c, cor, rot in campos]
    pontos = linhas_serie[0][0]
    valores = [v for l, _, _ in linhas_serie for _, v in l]
    svg.append(texto(MARGEM_E, y0 + 16, titulo, tam=13, cor=TINTA, peso=600))
    topo_plot = y0 + ESPACO_TITULO
    base_plot = topo_plot + ALTURA_PAINEL
    if log:
        alvo = max(max(valores), max([l[0] for l in limiares] or [1])) * 1.05
        k = math.floor(math.log10(alvo))
        vmin, vmax = 5, next(m * 10 ** k for m in (1, 2, 5, 10) if m * 10 ** k >= alvo)
        y_de = lambda v: base_plot - (math.log10(max(v, vmin)) - math.log10(vmin)) / (math.log10(vmax) - math.log10(vmin)) * ALTURA_PAINEL
        marcas = [10 ** i for i in range(1, int(math.floor(math.log10(vmax))) + 1)]
    else:
        marcas = ticks_lineares(max(max(valores), max([l[0] for l in limiares] or [0])))
        vmax = marcas[-1]
        y_de = lambda v: base_plot - v / vmax * ALTURA_PAINEL
    for m in marcas:
        y = y_de(m)
        cor = EIXO if (m == 0 and not log) else GRADE
        svg.append(f'<line x1="{MARGEM_E}" y1="{y:.1f}" x2="{MARGEM_E + largura_plot}" y2="{y:.1f}" stroke="{cor}" stroke-width="1"/>')
        svg.append(texto(MARGEM_E - 8, y + 4, formato(m) + unidade, ancora="end"))
    if log:
        svg.append(f'<line x1="{MARGEM_E}" y1="{base_plot:.1f}" x2="{MARGEM_E + largura_plot}" y2="{base_plot:.1f}" stroke="{EIXO}" stroke-width="1"/>')
    for valor, rotulo in limiares:
        y = y_de(valor)
        svg.append(f'<line x1="{MARGEM_E}" y1="{y:.1f}" x2="{MARGEM_E + largura_plot}" y2="{y:.1f}" stroke="{TINTA_2}" stroke-width="1"/>')
        svg.append(texto(MARGEM_E + largura_plot + 8, y + 4, rotulo, tam=11, cor=TINTA_2))
    rotulos = []
    for pts, cor, rot in reversed(linhas_serie):
        d = " ".join(("M" if i == 0 else "L") + f"{x_de(x):.1f},{y_de(v):.1f}" for i, (x, v) in enumerate(pts))
        svg.append(f'<path d="{d}" fill="none" stroke="{cor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>')
        if rot:
            rotulos.append([y_de(max(v for x, v in pts if x >= pts[-1][0] - 1.5)), rot, cor])
    rotulos.sort()
    for i in range(1, len(rotulos)):
        if rotulos[i][0] - rotulos[i - 1][0] < 16:
            rotulos[i][0] = rotulos[i - 1][0] + 16
    for y, rot, cor in rotulos:
        svg.append(f'<rect x="{MARGEM_E + largura_plot + 8}" y="{y - 5:.1f}" width="10" height="10" rx="2" fill="{cor}"/>')
        svg.append(texto(MARGEM_E + largura_plot + 22, y + 4, rot, tam=11, cor=TINTA))
    return topo_plot, base_plot


def main():
    p = argparse.ArgumentParser()
    p.add_argument("serie")
    p.add_argument("saida")
    p.add_argument("--titulo", required=True)
    p.add_argument("--ruptura", type=float, help="minuto do início do degrau de ruptura")
    p.add_argument("--primeiros-erros", type=float, help="minuto do início do degrau com os primeiros erros")
    p.add_argument("--recuperacao", type=float, help="minuto em que começa a fase de recuperação")
    p.add_argument("--rotulo-ruptura", default="Ruptura")
    p.add_argument("--rotulo-erros", default="Primeiros erros")
    a = p.parse_args()

    serie = ler_serie(a.serie)
    total_min = math.ceil(max(s["segundo"] for s in serie) / 60)
    largura_plot = LARGURA - MARGEM_E - MARGEM_D
    x_de = lambda m: MARGEM_E + m / total_min * largura_plot
    tem_erros = any((s["erros_pct"] or 0) > 0 for s in serie)
    paineis = 4 if tem_erros else 3
    altura = 64 + paineis * (ESPACO_TITULO + ALTURA_PAINEL + ESPACO_ENTRE) + 34

    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{LARGURA}" height="{altura}" viewBox="0 0 {LARGURA} {altura}">',
           f'<rect width="100%" height="100%" fill="{SUPERFICIE}"/>',
           texto(MARGEM_E, 30, a.titulo, tam=17, cor=TINTA, peso=600),
           texto(MARGEM_E, 50, "Janelas de 10 segundos; cada requisição contada no instante em que foi enviada", tam=12)]
    y = 64
    limites = []
    def bloco(*args, **kw):
        nonlocal y
        t, b = painel(svg, y, serie, *args, x_de=x_de, total_min=total_min, **kw)
        limites.append((t, b))
        y = b + ESPACO_ENTRE
    bloco("usuarios", "Usuários simultâneos", "", formato=lambda v: br(v))
    if tem_erros:
        bloco("vazao_ok", "Vazão (requisições por segundo)", "", formato=lambda v: br(v),
              extras=[("vazao", SERIE_2, "Total")], rotulo="Com sucesso")
    else:
        bloco("vazao", "Vazão (requisições por segundo)", "", formato=lambda v: br(v))
    bloco("p95", "Tempo de resposta p95 (escala logarítmica)", " ms", log=True,
          limiares=[(800, "800 ms: limite RNF03"), (5000, "5 s: critério de ruptura"), (30000, "30 s: tempo limite")] if tem_erros else [(800, "800 ms: limite RNF03")],
          formato=lambda v: br(v))
    if tem_erros:
        bloco("erros_pct", "Requisições com erro", "%", limiares=[(5, "5%: critério de ruptura")], formato=lambda v: br(v))

    topo, base = limites[0][0], limites[-1][1]
    if a.recuperacao is not None:
        x1, x2 = x_de(a.recuperacao), x_de(total_min)
        svg.insert(2, f'<rect x="{x1:.1f}" y="{topo - 4:.1f}" width="{x2 - x1:.1f}" height="{base - topo + 4:.1f}" fill="{FAIXA}"/>')
        svg.append(texto((x1 + x2) / 2, topo - 8, "Recuperação", tam=11, ancora="middle"))
    for minuto, rotulo, lado in ((a.primeiros_erros, a.rotulo_erros, "end"), (a.ruptura, a.rotulo_ruptura, "start")):
        if minuto is None:
            continue
        x = x_de(minuto)
        svg.append(f'<line x1="{x:.1f}" y1="{topo - 4:.1f}" x2="{x:.1f}" y2="{base:.1f}" stroke="{TINTA}" stroke-width="1"/>')
        svg.append(texto(x - 5 if lado == "end" else x + 5, topo + 10, rotulo, tam=11, cor=TINTA, ancora=lado))
    for m in range(0, total_min + 1, 2 if total_min <= 16 else 4):
        x = x_de(m)
        svg.append(texto(x, base + 18, f"{m} min", ancora="middle"))
    svg.append("</svg>")
    Path(a.saida).parent.mkdir(parents=True, exist_ok=True)
    Path(a.saida).write_text("\n".join(svg), encoding="utf-8")
    print(f"Gráfico salvo em {a.saida} ({LARGURA} × {altura})")


if __name__ == "__main__":
    main()
