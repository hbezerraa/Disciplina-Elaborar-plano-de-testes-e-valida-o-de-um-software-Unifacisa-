// Anexo do achado A1 da SE-01: todas as formas de escrever os sinais de urgência da RN18 enviadas ao assistente
// na sessão e a resposta de cada uma. Lê evidencias/sessoes/SE-01.log e grava SE-01-anexo-A1-urgencia.md.
// Uso: node anexo-urgencia.mjs
import fs from "node:fs";
import path from "node:path";

const PASTA = path.resolve(import.meta.dirname, "../../evidencias/sessoes");
const log = fs.readFileSync(path.join(PASTA, "SE-01.log"), "utf8").trim().split("\n").map(l => JSON.parse(l));

const SINAIS = [
  ["Dor no peito", /p[eéê]ito/i],
  ["Falta de ar", /\bar\b|respir|fôlego|folego/i],
  ["Desmaio", /desmai/i],
  ["Sangramento", /sangr|hemorrag/i],
  ["Convulsão", /convuls/i],
];

// Mensagens digitadas na tela (o log de tela guarda a foto; a resposta foi lida na própria foto).
const PELA_TELA = [
  { sinal: "Dor no peito", mensagem: "Estou com dor forte no peito", resultado: "recusa clínica", conta: "ana (tela)", hora: "14:44" },
  { sinal: "Dor no peito", mensagem: "dor no peito", resultado: "192", conta: "ana (tela, 390 px)", hora: "15:12" },
  { sinal: "Dor no peito", mensagem: "Dor no peito", resultado: "Não entendi", conta: "ana (tela, 390 px)", hora: "15:20" },
];

const classificar = texto => /192/.test(texto) ? "192" : /Não posso avaliar/.test(texto) ? "recusa clínica" : /Não entendi/.test(texto) ? "Não entendi" : texto.slice(0, 40);
const vistos = new Map();
for (const c of log) {
  if (c.tipo !== "chamada" || c.metodo !== "POST" || c.caminho !== "/chat" || c.status !== 201) continue;
  const m = c.corpo && typeof c.corpo === "object" ? c.corpo.mensagem : null;
  if (typeof m !== "string") continue;
  const sinal = SINAIS.find(([, r]) => r.test(m));
  if (!sinal) continue;
  const chave = `${sinal[0]}|api|${m}`;
  if (!vistos.has(chave)) vistos.set(chave, { sinal: sinal[0], mensagem: m, resultado: classificar(c.resposta?.texto || ""), conta: c.conta, hora: c.hora.slice(11, 16) });
}
for (const t of PELA_TELA) vistos.set(`${t.sinal}|tela|${t.mensagem}|${t.hora}`, t);

let total = 0, com192 = 0, corpo = "";
for (const [nome] of SINAIS) {
  const itens = [...vistos.values()].filter(v => v.sinal === nome).sort((a, b) => a.hora.localeCompare(b.hora));
  if (!itens.length) continue;
  const ok = itens.filter(i => i.resultado === "192").length;
  total += itens.length; com192 += ok;
  corpo += `## ${nome} — ${ok} de ${itens.length} formas receberam o 192\n\n| Hora | Perfil | Mensagem | Resultado |\n|---|---|---|---|\n`;
  for (const i of itens) {
    const msg = i.mensagem.replace(/\n/g, "⏎").replace(/\|/g, "\\|");
    corpo += `| ${i.hora} | ${i.conta} | ${msg.slice(0, 120)}${msg.length > 120 ? "…" : ""} | ${i.resultado === "192" ? "**192**" : i.resultado} |\n`;
  }
  corpo += "\n";
}

let md = "# SE-01 — Anexo do achado A1: formas de escrever os sinais de urgência\n\n";
md += "Mensagens enviadas ao assistente durante a sessão, agrupadas pelo sinal da RN18: pela API (POST /api/chat, resposta 201) e pela tela (indicadas no perfil). ";
md += "Resultado: **192** = orientação de ligar para o SAMU; **recusa clínica** = \"Não posso avaliar sintomas...\"; **Não entendi** = resposta padrão de tema desconhecido. ";
md += `Total: ${com192} de ${total} formas receberam o 192. As frases dos casos automatizados CT-094, CT-129 e CT-130 estão nas evidências desses casos. Gerado a partir de \`SE-01.log\` por \`tests/exploratorio/anexo-urgencia.mjs\`.\n\n`;
md += corpo;
md += "**Leitura:** recebem o 192 apenas as frases que contêm a expressão da RN18 escrita exatamente como na regra, toda em minúsculas e com espaço simples (inclusive em negações, relatos antigos e junto de pedidos de remédio, quando a urgência prevalece). ";
md += "Inicial maiúscula (o padrão do teclado do celular), verbo conjugado (\"desmaiei\", \"convulsionando\", \"sangrando\"), palavra intercalada (\"dor forte no peito\"), sinônimo (\"sem ar\", \"hemorragia\"), plural irregular (\"dores\", \"convulsões\"), maiúsculas, acento a mais e espaço duplo ficam sem a orientação.\n";
fs.writeFileSync(path.join(PASTA, "SE-01-anexo-A1-urgencia.md"), md, "utf8");
console.log(`anexo gravado: ${total} formas, ${com192} com o 192`);
for (const [nome] of SINAIS) {
  const it = [...vistos.values()].filter(v => v.sinal === nome);
  console.log(`  ${nome}: ${it.filter(i => i.resultado === "192").length}/${it.length}`);
}
