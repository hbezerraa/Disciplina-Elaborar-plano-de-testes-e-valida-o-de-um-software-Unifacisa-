"""Resumo dos resultados do JMeter (arquivos .jtl em CSV, formato padrão do JMeter 5.6).

Uso (dentro da pasta jmeter):
  python analisar_resultados.py carga  resultados/carga.jtl
  python analisar_resultados.py stress resultados/stress.jtl --degraus 50,50,100,200,200,200,200,200,200,200,200,200,200,200
  python analisar_resultados.py stress resultados/stress-ate-800.jtl --degraus 50,50,100,200,200,200

Gera ao lado do .jtl:
  <nome>-resumo.md   tabela por requisição (carga) ou por degrau (stress)
  <nome>-resumo.csv  a mesma tabela em CSV
  <nome>-serie.csv   janelas de 10 s (usuários ativos, vazão, média, p95, erros), usada nos gráficos
  <nome>-por-requisicao.csv  (stress) cada requisição em cada degrau

Cada requisição é atribuída ao momento em que foi enviada. No JMeter 5.6.3 o campo timeStamp do .jtl
já é o início da amostra (sampleresult.timestamp.start=true no jmeter.properties).
Percentis pelo método do posto mais próximo (nearest rank).
"""
import argparse
import csv
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

RNF03 = ("05 Horários livres (RNF03)", "06 Agenda do dia (RNF03)")
DURACAO_DEGRAU_S = 120
JANELA_SERIE_S = 10


def percentil(ordenados, p):
    if not ordenados:
        return None
    return ordenados[max(0, math.ceil(p / 100 * len(ordenados)) - 1)]


def tipo_de_erro(codigo, mensagem):
    """Erros de rede viram o nome da exceção com a mensagem; erros HTTP viram o código."""
    if codigo.startswith("Non HTTP"):
        excecao = codigo.split(":", 1)[-1].strip().split(".")[-1]
        detalhe = mensagem.split(":", 1)[-1].strip() if mensagem else ""
        return f"{excecao} ({detalhe})" if detalhe else excecao
    return f"HTTP {codigo}"


def em_cascata(tipo):
    """401 e 404 no stress vêm de um passo anterior que falhou (token ou médico não extraído)."""
    return tipo in ("HTTP 401", "HTTP 404")


class Grupo:
    def __init__(self):
        self.tempos = []
        self.erros = 0
        self.tipos = Counter()
        self.usuarios_max = 0

    def adicionar(self, elapsed, ok, codigo, mensagem, usuarios):
        self.tempos.append(elapsed)
        self.usuarios_max = max(self.usuarios_max, usuarios)
        if not ok:
            self.erros += 1
            self.tipos[tipo_de_erro(codigo, mensagem)] += 1

    def resumo(self, duracao_s):
        o = sorted(self.tempos)
        n = len(o)
        if not n:
            return dict(amostras=0)
        return dict(
            amostras=n,
            vazao=round(n / duracao_s, 1) if duracao_s else None,
            vazao_ok=round((n - self.erros) / duracao_s, 1) if duracao_s else None,
            media=round(sum(o) / n),
            p50=percentil(o, 50), p90=percentil(o, 90), p95=percentil(o, 95), p99=percentil(o, 99),
            maximo=o[-1],
            erros=self.erros,
            erros_pct=round(100 * self.erros / n, 2),
            tipos=dict(self.tipos.most_common()),
            usuarios_max=self.usuarios_max,
        )


def ler(jtl):
    with open(jtl, encoding="utf-8", newline="") as f:
        for linha in csv.DictReader(f):
            try:
                inicio = int(linha["timeStamp"])
                elapsed = int(linha["elapsed"])
            except (TypeError, ValueError):
                continue
            yield dict(
                inicio=inicio, elapsed=elapsed, rotulo=linha["label"], ok=linha["success"] == "true",
                codigo=linha["responseCode"], mensagem=linha.get("responseMessage") or "",
                usuarios=int(linha.get("allThreads") or 0),
            )


def gravar_csv(caminho, linhas):
    if not linhas:
        return
    with open(caminho, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(linhas[0].keys()), delimiter=";")
        w.writeheader()
        w.writerows(linhas)


def serie(amostras, inicio_teste):
    janelas = defaultdict(Grupo)
    for a in amostras:
        janelas[(a["inicio"] - inicio_teste) // (JANELA_SERIE_S * 1000)].adicionar(a["elapsed"], a["ok"], a["codigo"], a["mensagem"], a["usuarios"])
    linhas = []
    for k in sorted(janelas):
        r = janelas[k].resumo(JANELA_SERIE_S)
        linhas.append(dict(segundo=k * JANELA_SERIE_S, usuarios=r["usuarios_max"], vazao=r["vazao"], vazao_ok=r["vazao_ok"], media=r["media"],
                           p95=r["p95"], maximo=r["maximo"], erros_pct=r["erros_pct"]))
    return linhas


def carga(jtl):
    amostras = list(ler(jtl))
    ini = min(a["inicio"] for a in amostras)
    fim = max(a["inicio"] + a["elapsed"] for a in amostras)
    duracao = (fim - ini) / 1000
    por_rotulo = defaultdict(Grupo)
    total = Grupo()
    for a in amostras:
        por_rotulo[a["rotulo"]].adicionar(a["elapsed"], a["ok"], a["codigo"], a["mensagem"], a["usuarios"])
        total.adicionar(a["elapsed"], a["ok"], a["codigo"], a["mensagem"], a["usuarios"])
    linhas = []
    for rotulo in sorted(por_rotulo) + ["Total"]:
        r = (total if rotulo == "Total" else por_rotulo[rotulo]).resumo(duracao)
        linhas.append({"Requisição": rotulo, "Amostras": r["amostras"], "Vazão (req/s)": r["vazao"], "Média (ms)": r["media"],
                       "p90 (ms)": r["p90"], "p95 (ms)": r["p95"], "p99 (ms)": r["p99"], "Máx (ms)": r["maximo"],
                       "Erros": r["erros"], "Erros (%)": r["erros_pct"]})
    rnf03 = {r: por_rotulo[r].resumo(duracao) for r in RNF03 if r in por_rotulo}
    atende = all(v["p95"] < 800 and v["erros_pct"] < 1 for v in rnf03.values())
    md = [f"Duração: {duracao:.0f} s; usuários simultâneos (máx.): {total.usuarios_max}.", ""]
    md += tabela_md(linhas)
    md += ["", "RNF03 (p95 < 800 ms e erros < 1% com 50 usuários): " + ("atendido" if atende else "não atendido") + " — " +
           "; ".join(f"{k}: p95 {v['p95']} ms, erros {v['erros_pct']}%" for k, v in rnf03.items())]
    return linhas, md, serie(amostras, ini)


def stress(jtl, degraus):
    amostras = list(ler(jtl))
    ini = min(a["inicio"] for a in amostras)
    fim = max(a["inicio"] + a["elapsed"] for a in amostras)
    n = len(degraus)
    fases = defaultdict(Grupo)
    por_rotulo = defaultdict(Grupo)
    rotulos = set()
    for a in amostras:
        k = min(int((a["inicio"] - ini) / 1000 // DURACAO_DEGRAU_S), n)
        args = (a["elapsed"], a["ok"], a["codigo"], a["mensagem"], a["usuarios"])
        fases[k].adicionar(*args)
        por_rotulo[(a["rotulo"], k)].adicionar(*args)
        rotulos.add(a["rotulo"])

    def descricao(k):
        if k < n:
            return f"Degrau {k + 1}", sum(degraus[:k + 1]), DURACAO_DEGRAU_S
        return "Recuperação", degraus[0], (fim - ini) / 1000 - n * DURACAO_DEGRAU_S

    linhas = []
    primeiro_erro = ruptura = capacidade = None
    fora_rnf03 = False
    for k in range(n + 1):
        nome, usuarios, duracao = descricao(k)
        r = fases[k].resumo(duracao)
        r05, r06 = (por_rotulo[(rot, k)].resumo(duracao) for rot in RNF03)
        if not r["amostras"]:
            continue
        linhas.append({"Fase": nome, "Usuários": usuarios, "Início (min)": round(k * DURACAO_DEGRAU_S / 60, 1),
                       "Amostras": r["amostras"], "Vazão (req/s)": r["vazao"], "Vazão com sucesso (req/s)": r["vazao_ok"],
                       "Média (ms)": r["media"], "p95 (ms)": r["p95"],
                       "p99 (ms)": r["p99"], "Máx (ms)": r["maximo"], "Erros (%)": r["erros_pct"],
                       "p95 05 (ms)": r05.get("p95"), "Erros 05 (%)": r05.get("erros_pct"),
                       "p95 06 (ms)": r06.get("p95"), "Erros 06 (%)": r06.get("erros_pct"),
                       "Tipos de erro": ", ".join(f"{t} ({q})" for t, q in r["tipos"].items())})
        if k < n:
            if primeiro_erro is None and r["erros"]:
                primeiro_erro = (nome, usuarios)
            if ruptura is None and (r["erros_pct"] > 5 or r["p95"] > 5000):
                ruptura = (nome, usuarios, r["erros_pct"], r["p95"])
            # O RNF03 vale para cada uma das duas requisições: as duas precisam ficar dentro do limite.
            dentro = all(x.get("p95") is not None and x["p95"] < 800 and x["erros_pct"] < 1 for x in (r05, r06))
            if dentro and not fora_rnf03:
                capacidade = (nome, usuarios)
            elif not dentro:
                fora_rnf03 = True

    # Por requisição: em que degrau cada uma passa de 800 ms no p95 e em que degrau aparecem os primeiros erros.
    por_req = []
    longo = []
    for rot in sorted(rotulos):
        lento = com_erro = None
        total = Grupo()
        for k in range(n + 1):
            nome, usuarios, duracao = descricao(k)
            g = por_rotulo[(rot, k)]
            r = g.resumo(duracao)
            if not r["amostras"]:
                continue
            total.tempos += g.tempos
            total.erros += g.erros
            total.tipos.update(g.tipos)
            longo.append({"Requisição": rot, "Fase": nome, "Usuários": usuarios, "Amostras": r["amostras"], "Vazão (req/s)": r["vazao"],
                          "Média (ms)": r["media"], "p95 (ms)": r["p95"], "Máx (ms)": r["maximo"], "Erros (%)": r["erros_pct"],
                          "Tipos de erro": ", ".join(f"{t} ({q})" for t, q in r["tipos"].items())})
            if k < n and lento is None and r["p95"] > 800:
                lento = f"{nome} ({usuarios})"
            if k < n and com_erro is None and r["erros"]:
                com_erro = f"{nome} ({usuarios})"
        t = total.resumo(1)
        proprios = sum(q for tp, q in total.tipos.items() if not em_cascata(tp))
        cascata = sum(q for tp, q in total.tipos.items() if em_cascata(tp))
        por_req.append({"Requisição": rot, "p95 > 800 ms a partir de": lento or "não passou", "Erros a partir de": com_erro or "sem erros",
                        "Erros no teste": t["erros"], "Erros (%)": t["erros_pct"],
                        "Falhas da própria requisição": proprios, "Erros em cascata (401/404)": cascata,
                        "Tipos de erro": ", ".join(f"{tp} ({q})" for tp, q in t["tipos"].items())})

    md = [f"Início: amostra mais antiga; duração total {(fim - ini) / 1000:.0f} s; degraus de {DURACAO_DEGRAU_S} s.", ""]
    md += tabela_md(linhas)
    md += ["",
           f"Último degrau dentro do RNF03 (p95 < 800 ms e erros < 1% em 05 e em 06, cada uma): {capacidade[0]} ({capacidade[1]} usuários)." if capacidade else "Nenhum degrau dentro do RNF03.",
           f"Primeiros erros: {primeiro_erro[0]} ({primeiro_erro[1]} usuários)." if primeiro_erro else "Nenhum erro durante os degraus.",
           (f"Ruptura (erros > 5% ou p95 > 5 s): {ruptura[0]} ({ruptura[1]} usuários) — erros {ruptura[2]}%, p95 {ruptura[3]} ms."
            if ruptura else "Ruptura não atingida (erros ≤ 5% e p95 ≤ 5 s em todos os degraus)."),
           "", "Por requisição:", ""]
    md += tabela_md(por_req)
    return linhas, md, serie(amostras, ini), longo


def tabela_md(linhas):
    if not linhas:
        return []
    cab = list(linhas[0].keys())
    saida = ["| " + " | ".join(cab) + " |", "|" + "|".join("---" for _ in cab) + "|"]
    for l in linhas:
        saida.append("| " + " | ".join("" if l[c] is None else str(l[c]).replace(".", ",") if isinstance(l[c], float) else str(l[c]) for c in cab) + " |")
    return saida


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("tipo", choices=["carga", "stress"])
    p.add_argument("jtl")
    p.add_argument("--degraus", default="50,50,100,200,200,200,200,200,200,200,200,200,200,200")
    a = p.parse_args()
    jtl = Path(a.jtl)
    longo = None
    if a.tipo == "carga":
        linhas, md, ser = carga(jtl)
    else:
        linhas, md, ser, longo = stress(jtl, [int(x) for x in a.degraus.split(",")])
    base = jtl.with_suffix("")
    if longo:
        gravar_csv(f"{base}-por-requisicao.csv", longo)
    gravar_csv(f"{base}-resumo.csv", linhas)
    gravar_csv(f"{base}-serie.csv", ser)
    Path(f"{base}-resumo.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n".join(md))


if __name__ == "__main__":
    main()
