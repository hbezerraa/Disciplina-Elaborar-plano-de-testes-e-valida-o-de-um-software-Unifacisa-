// Monta a linha do tempo de uma sessão exploratória a partir do log (evidencias/sessoes/<ID>.log).
// Uso: node linha-do-tempo.mjs SE-01  → grava evidencias/sessoes/<ID>-linha-do-tempo.md
import fs from "node:fs";
import path from "node:path";

const PASTA = path.resolve(import.meta.dirname, "../../evidencias/sessoes");
const id = process.argv[2];
const linhas = fs.readFileSync(path.join(PASTA, `${id}.log`), "utf8").trim().split("\n").map(l => JSON.parse(l));

const curto = (t, n) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
// Senhas de contas de teste e tokens não aparecem na linha do tempo (o log bruto fica como foi gravado).
const mascarar = t => t.replace(/"senha":"[^"]*"/g, '"senha":"•••"').replace(/"token":"[^"]*"?/g, '"token":"(omitido)"');
const celula = t => mascarar(String(t)).replace(/\|/g, "\\|").replace(/\n/g, " ");

function resumoResposta(r) {
  if (r === null || r === undefined) return "";
  if (typeof r === "string") return curto(r, 120);
  if (Array.isArray(r)) return `lista com ${r.length} item(ns)`;
  if (r.pdf) return `PDF ${r.pdf} (${r.bytes} bytes)`;
  if (r.texto) return `"${curto(r.texto, 120)}"`;
  if (r.erro) return `"${r.erro}"`;
  return curto(JSON.stringify(r), 120);
}

let md = `# ${id} — linha do tempo gerada a partir do registro da sessão\n\n`;
md += `Início: ${linhas[0].hora} · Fim: ${linhas.at(-1).hora} · ${linhas.length} registros `;
md += `(${linhas.filter(l => l.tipo === "nota").length} anotações, ${linhas.filter(l => l.tipo === "chamada").length} chamadas à API, ${linhas.filter(l => l.tipo === "tela").length} observações de tela)\n\n`;
md += "| Hora | Tipo | Perfil | Ação | Resultado |\n|---|---|---|---|---|\n";
// Conta criada na sessão aparece no log como "email:senha"; na linha do tempo fica só o e-mail.
const perfil = conta => String(conta).split(":")[0];
const instante = h => new Date(h.replace(" ", "T") + "-03:00").getTime();
let anterior = null;
for (const l of linhas) {
  const hora = l.hora.slice(11);
  if (anterior && instante(l.hora) - instante(anterior.hora) > 10 * 60000) {
    const min = Math.round((instante(l.hora) - instante(anterior.hora)) / 60000);
    md += `| ${anterior.hora.slice(11)} a ${hora} | interrupção | | Sessão interrompida: ${min} min sem registros (fora do tempo da sessão) | |\n`;
  }
  anterior = l;
  if (l.tipo === "nota") md += `| ${hora} | anotação | | ${celula(l.texto)} | |\n`;
  else if (l.tipo === "chamada") {
    const corpo = l.corpo === undefined ? "" : typeof l.corpo === "string" ? ` ${curto(mascarar(l.corpo), 80)}` : ` ${curto(mascarar(JSON.stringify(l.corpo)), 80)}`;
    md += `| ${hora} | API | ${perfil(l.conta)} | ${celula(`${l.metodo} ${l.caminho}${corpo}`)} | ${celula(`${l.status} em ${l.ms} ms · ${resumoResposta(l.resposta)}`)} |\n`;
  } else if (l.tipo === "tela") {
    const o = l.observado || {};
    const ult = (o.ultimosBaloes || []).slice(-2).map(b => curto(b.replace(/\n\d\d:\d\d$/, ""), 90)).join(" / ");
    md += `| ${hora} | tela | ${perfil(l.conta)} | ${celula(`${l.rota} ${(l.mensagens || []).join(" · ")}`)} | ${celula(`foto ${l.foto}; avisos: ${(o.avisos || []).join(", ") || "nenhum"}; últimos balões: ${ult}`)} |\n`;
  }
}
const saida = path.join(PASTA, `${id}-linha-do-tempo.md`);
fs.writeFileSync(saida, md, "utf8");
console.log(`gravado ${path.relative(process.cwd(), saida)} (${linhas.length} registros)`);
