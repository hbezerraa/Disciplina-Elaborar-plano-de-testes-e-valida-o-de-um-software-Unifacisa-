// Apoio às sessões exploratórias: faz chamadas à API e registra tudo com horário.
// Uso:
//   node sessao.mjs SE-01 chamar <conta> <MÉTODO> <caminho> [corpo-json]
//   node sessao.mjs SE-01 nota "texto da anotação"
//   node sessao.mjs SE-01 pdf <conta> <caminho> <arquivo-de-saida.pdf>
//   node sessao.mjs SE-01 bruto <conta> <MÉTODO> <caminho> <texto-do-corpo>   (corpo enviado como está, sem conversão para JSON)
// <conta> é um nome da lista CONTAS (ana, joana, helena...), "anonimo" ou "email:senha" (conta criada na sessão).
// O registro fica em evidencias/sessoes/<sessao>.log (uma linha JSON por ação).
import fs from "node:fs";
import path from "node:path";
import { requisicao, sessao, CONTAS } from "../api/apoio/api.mjs";
import { textoDoPdf } from "../api/apoio/pdf.mjs";

const PASTA = path.resolve(import.meta.dirname, "../../evidencias/sessoes");
fs.mkdirSync(path.join(PASTA, "pdf"), { recursive: true });

const [, , idSessao, acao, ...resto] = process.argv;
const doisDigitos = n => String(n).padStart(2, "0");
const agora = () => {
  const d = new Date();
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())} ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}:${doisDigitos(d.getSeconds())}`;
};
const registrar = obj => fs.appendFileSync(path.join(PASTA, `${idSessao}.log`), JSON.stringify({ hora: agora(), ...obj }) + "\n", "utf8");

// Os tokens ficam guardados entre uma chamada e outra para não repetir o login.
const ARQ_TOKENS = path.join(PASTA, `.tokens-${idSessao}.json`);
const tokens = fs.existsSync(ARQ_TOKENS) ? JSON.parse(fs.readFileSync(ARQ_TOKENS, "utf8")) : {};
async function tokenDe(conta) {
  if (!conta || conta === "anonimo") return null;
  // Conta criada durante a sessão: "email:senha" faz o login com esses dados.
  if (!CONTAS[conta] && conta.includes("@") && conta.includes(":") && !tokens[conta]) {
    const [email, senha] = conta.split(":");
    const r = await requisicao("POST", "/auth/login", { corpo: { email, senha } });
    if (r.status !== 200) throw new Error(`login de ${email} recusado: ${r.status}`);
    tokens[conta] = r.dados.token;
    fs.writeFileSync(ARQ_TOKENS, JSON.stringify(tokens), "utf8");
  }
  if (!CONTAS[conta] && !tokens[conta]) throw new Error(`conta desconhecida: ${conta}`);
  if (!tokens[conta]) {
    tokens[conta] = (await sessao(conta)).token;
    fs.writeFileSync(ARQ_TOKENS, JSON.stringify(tokens), "utf8");
  }
  return tokens[conta];
}

const curto = (v, n = 1500) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s && s.length > n ? s.slice(0, n) + ` ... (${s.length} caracteres)` : s;
};

if (acao === "renovar") {
  // Depois de restaurar a massa, as contas são recriadas com outros ids e os tokens guardados
  // passam a apontar para contas que não existem mais: apagar o cache obriga um login novo.
  if (fs.existsSync(ARQ_TOKENS)) fs.unlinkSync(ARQ_TOKENS);
  registrar({ tipo: "nota", texto: "Tokens guardados descartados (massa restaurada); as próximas chamadas fazem login de novo." });
  console.log(`[${agora()}] tokens descartados`);
} else if (acao === "nota") {
  const texto = resto.join(" ");
  registrar({ tipo: "nota", texto });
  console.log(`[${agora()}] nota registrada`);
} else if (acao === "chamar" || acao === "pdf" || acao === "bruto") {
  let [conta, metodo, caminho, corpoTexto] = acao === "pdf" ? [resto[0], "GET", resto[1]] : resto;
  // Corpo grande demais para a linha de comando: "@arquivo:<caminho>" lê o corpo do arquivo
  // e o registro guarda só o tamanho, não o conteúdo.
  let resumoDoCorpo;
  if (corpoTexto && corpoTexto.startsWith("@arquivo:")) {
    const arquivo = corpoTexto.slice("@arquivo:".length);
    corpoTexto = fs.readFileSync(arquivo, "utf8");
    resumoDoCorpo = `(corpo lido de ${path.basename(arquivo)}: ${corpoTexto.length} caracteres)`;
  }
  const corpo = corpoTexto && acao === "chamar" ? JSON.parse(corpoTexto) : acao === "bruto" ? corpoTexto : undefined;
  const opcoes = acao === "bruto" ? { token: await tokenDe(conta), textoBruto: corpoTexto } : { token: await tokenDe(conta), corpo };
  const r = await requisicao(metodo, caminho, opcoes);
  let resposta = r.dados;
  if (Buffer.isBuffer(r.dados)) {
    const arquivo = resto[2] || `${idSessao}_${Date.now()}.pdf`;
    fs.writeFileSync(path.join(PASTA, "pdf", arquivo), r.dados);
    resposta = { pdf: `pdf/${arquivo}`, bytes: r.dados.length, texto: textoDoPdf(r.dados) };
  }
  registrar({ tipo: "chamada", conta, metodo, caminho, corpo: resumoDoCorpo ?? corpo, status: r.status, ms: r.ms, resposta });
  console.log(`[${agora()}] ${conta} ${metodo} ${caminho} -> ${r.status} (${r.ms} ms)`);
  console.log(curto(resposta, Number(process.env.LIMITE || 1500)));
} else {
  console.log("Ação desconhecida. Use: chamar, bruto, pdf, nota ou renovar.");
  process.exit(1);
}
