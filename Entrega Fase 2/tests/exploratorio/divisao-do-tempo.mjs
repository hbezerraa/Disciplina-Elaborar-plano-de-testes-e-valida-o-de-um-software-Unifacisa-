// Divisão aproximada do tempo de uma sessão exploratória, calculada pelo log (evidencias/sessoes/<ID>.log).
// Cada intervalo entre dois registros conta para a atividade da última anotação feita antes dele.
// Intervalo de mais de 10 minutos sem nenhum registro é tratado como interrupção: fica fora do tempo da sessão
// e aparece separado no resultado, com os trechos efetivamente trabalhados.
// Uso: node divisao-do-tempo.mjs SE-01
import fs from "node:fs";
import path from "node:path";

const PASTA = path.resolve(import.meta.dirname, "../../evidencias/sessoes");
const id = process.argv[2];
const log = fs.readFileSync(path.join(PASTA, `${id}.log`), "utf8").trim().split("\n").map(l => JSON.parse(l));
const instante = h => new Date(h.replace(" ", "T") + "-03:00").getTime();

const CATEGORIAS = [
  ["preparação e obstáculos", /erro do terminal|erro no nosso script|parou no nosso script|pararam no nosso script|Massa restaurada|foi engano nosso|Limpeza do ambiente|Tokens guardados descartados|Massa conferida|Sessão retomada/i],
  ["registro", /^Registro|registro final|Início do registro|Folha da sessão|Relatos de defeito|Conferência das evidências|Debriefing|Fim da parte de exploração|Revisão final|Fim da sessão/i],
  ["investigação e casos novos", /Caso novo|Casos novos escritos|executad[oa]s? às|Resultado dos casos novos|Escrevendo o caso|Triagem|confirmado na tela|Confirmado A2/i],
];
const categoria = texto => (CATEGORIAS.find(([, r]) => r.test(texto)) || ["exploração"])[0];

const LIMITE_INTERRUPCAO = 10 * 60000;
let atual = "exploração";
const soma = {};
const interrupcoes = [];
const trechos = [{ inicio: log[0].hora }];
for (let i = 0; i < log.length - 1; i++) {
  if (log[i].tipo === "nota") atual = categoria(log[i].texto);
  const intervalo = instante(log[i + 1].hora) - instante(log[i].hora);
  if (intervalo > LIMITE_INTERRUPCAO) {
    interrupcoes.push(`${log[i].hora.slice(11, 16)} às ${log[i + 1].hora.slice(11, 16)} (${Math.round(intervalo / 60000)} min)`);
    trechos.at(-1).fim = log[i].hora;
    trechos.push({ inicio: log[i + 1].hora });
    continue;
  }
  soma[atual] = (soma[atual] || 0) + intervalo;
}
trechos.at(-1).fim = log.at(-1).hora;
const total = Object.values(soma).reduce((a, b) => a + b, 0);
const ordem = ["exploração", "investigação e casos novos", "registro", "preparação e obstáculos"];
const partes = ordem.filter(k => soma[k]).map(k => `${k} ${Math.round(soma[k] / 60000)} min (${Math.round(100 * soma[k] / total)}%)`);
const resumo = {
  inicio: log[0].hora.slice(11, 16),
  fim: log.at(-1).hora.slice(11, 16),
  minutos: Math.round(total / 60000),
  trechos: trechos.map(t => `${t.inicio.slice(11, 16)} às ${t.fim.slice(11, 16)} (${Math.round((instante(t.fim) - instante(t.inicio)) / 60000)} min)`).join("; "),
  interrupcoes: interrupcoes.join("; ") || "nenhuma",
  divisao: partes.join("; "),
  chamadas: log.filter(l => l.tipo === "chamada").length,
  telas: log.filter(l => l.tipo === "tela").length,
  anotacoes: log.filter(l => l.tipo === "nota").length,
};
console.log(JSON.stringify(resumo, null, 1));
