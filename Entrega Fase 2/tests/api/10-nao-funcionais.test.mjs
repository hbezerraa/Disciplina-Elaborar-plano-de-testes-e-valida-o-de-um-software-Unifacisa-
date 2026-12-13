// RNF01 e RNF02: padrão de códigos da API, senhas, token e mensagens de erro.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { caso } from "./apoio/evidencia.mjs";
import { CONTAS } from "./apoio/api.mjs";
import { gerarCpf, RODADA } from "./apoio/massa.mjs";

caso({
  id: "CT-115", requisitos: "RNF01",
  titulo: "Cada situação do padrão da API responde com o código previsto",
  tecnica: "Partição de equivalência (uma situação por código: 201, 400, 401, 403, 404, 409 e 422)",
  precondicoes: "Dados iniciais; tokens de joana.lima, ana.souza e admin.",
  passos: [
    "201: POST /api/pacientes com dados válidos",
    "400: POST /api/pacientes sem corpo; corpo com JSON malformado",
    "401: GET /api/consultas sem token",
    "403: GET /api/relatorios/financeiro como paciente",
    "404: GET /api/consultas/000000000000000000000000; GET /api/consultas/abc; GET /api/rota-inexistente",
    "409: POST /api/usuarios com e-mail já cadastrado",
    "422: PATCH /api/consultas/{cancelada}/confirmar",
  ],
  esperado: "Os códigos 201, 400, 400, 401, 403, 404, 404, 404, 409 e 422, cada um com mensagem em português no campo \"erro\" (exceto o 201).",
}, async ev => {
  const joana = await ev.como("joana"), ana = await ev.como("ana"), admin = await ev.como("admin"), anon = await ev.como(null);
  const cancelada = (await admin.get("/consultas?status=CANCELADA")).dados[0];
  const casos = [
    ["criação", 201, () => joana.post("/pacientes", { nome: `QA Paciente RNF01 ${RODADA}`, cpf: gerarCpf(), dataNascimento: "1990-01-01", telefone: "(83) 99999-0003" })],
    ["dados inválidos", 400, () => joana.post("/pacientes", {})],
    ["JSON malformado", 400, () => joana.bruto("POST", "/pacientes", "{\"nome\": \"QA\",")],
    ["sem autenticação", 401, () => anon.get("/consultas")],
    ["sem permissão", 403, () => ana.get("/relatorios/financeiro?inicio=2026-11-01&fim=2026-11-30")],
    ["recurso inexistente", 404, () => admin.get("/consultas/000000000000000000000000")],
    ["identificador malformado", 404, () => admin.get("/consultas/abc")],
    ["rota inexistente", 404, () => admin.get("/rota-inexistente")],
    ["conflito (e-mail repetido)", 409, () => admin.post("/usuarios", { nome: "QA Repetido", email: CONTAS.joana[0], senha: "QaTeste@2026", perfil: "SECRETARIA" })],
    ["regra de negócio", 422, () => joana.patch(`/consultas/${cancelada._id}/confirmar`)],
  ];
  const res = [];
  for (const [nome, esperado, fn] of casos) {
    const r = await fn();
    res.push([nome, esperado, r.status, r.dados?.erro]);
  }
  ev.obtido(res.map(([n, e, s, m]) => `${n}: ${s}${s !== e ? ` (esperado ${e})` : ""}${m ? ` "${m}"` : ""}`).join("; ") + ".");
  for (const [n, e, s, m] of res) {
    assert.equal(s, e, n);
    if (e !== 201) assert.ok(typeof m === "string" && m.length > 0, `${n}: mensagem`);
  }
});

caso({
  id: "CT-116", requisitos: "RNF02",
  titulo: "Senhas guardadas só como hash e nunca devolvidas pela API",
  tecnica: "Suposição de erro (inspeção do banco e das respostas que trazem usuários)",
  precondicoes: "Dados iniciais; acesso de leitura ao MongoDB do ambiente de teste (contêiner medagenda-mongo-1).",
  passos: [
    "Consultar no MongoDB, só para leitura, os campos de senha da coleção usuarios",
    "Chamar login, GET /api/perfil, GET /api/usuarios (admin), POST /api/usuarios, GET /api/medicos e GET /api/consultas",
    "Procurar nas respostas o campo senhaHash, qualquer hash bcrypt ou a senha em texto",
  ],
  esperado: "No banco, todas as senhas são hash bcrypt (começam com $2) e não há campo com a senha em texto. Nenhuma resposta da API traz senhaHash, hash ou senha.",
}, async ev => {
  const saida = execFileSync("docker", ["exec", "medagenda-mongo-1", "mongosh", "medagenda", "--quiet", "--eval",
    "JSON.stringify(db.usuarios.find({}, { _id: 0, email: 1, senhaHash: 1, senha: 1 }).toArray())"], { encoding: "utf8" });
  const usuarios = JSON.parse(saida.trim().split("\n").at(-1));
  const semHash = usuarios.filter(u => !/^\$2[aby]\$\d{2}\$/.test(u.senhaHash || ""));
  const comTexto = usuarios.filter(u => "senha" in u);
  ev.observar(`MongoDB: ${usuarios.length} usuários; exemplo de senhaHash: ${usuarios[0].senhaHash.slice(0, 7)}… (${usuarios[0].senhaHash.length} caracteres).`);
  const admin = await ev.como("admin"), ana = await ev.como("ana");
  const anon = await ev.como(null);
  const respostas = [
    await anon.post("/auth/login", { email: CONTAS.ana[0], senha: CONTAS.ana[1] }),
    await ana.get("/perfil"),
    await admin.get("/usuarios"),
    await admin.post("/usuarios", { nome: "QA Secretária RNF02", email: `qa.rnf02.${RODADA}@teste.dev`, senha: "QaTeste@2026", perfil: "SECRETARIA" }),
    await ana.get("/medicos"),
    await admin.get("/consultas"),
  ];
  const vazamentos = respostas.filter(r => /senhaHash|\$2[aby]\$\d{2}\$|Paciente@2026|QaTeste@2026/.test(JSON.stringify(r.dados)));
  ev.obtido(`Banco: ${usuarios.length - semHash.length} de ${usuarios.length} senhas em hash bcrypt; ${comTexto.length} registro(s) com senha em texto. API: ${vazamentos.length} de ${respostas.length} respostas com senha ou hash.`);
  assert.equal(semHash.length, 0);
  assert.equal(comTexto.length, 0);
  assert.equal(vazamentos.length, 0);
});

function tokenAssinado(payload, segredo) {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}`;
  return `${corpo}.${crypto.createHmac("sha256", segredo).update(corpo).digest("base64url")}`;
}

caso({
  id: "CT-117", requisitos: "RNF02, RNF01",
  titulo: "Token expira em 8 horas e as mensagens de erro não expõem detalhes internos",
  tecnica: "Análise de valor limite (token vencido) e suposição de erro (entradas malformadas)",
  precondicoes: "Login de ana.souza; chave de assinatura do ambiente de teste (variável JWT_SECRET do docker-compose.yml).",
  passos: [
    "Decodificar o token do login e calcular exp − iat",
    "Chamar GET /api/consultas com o token alterado (assinatura inválida) e com um token da Ana vencido há 1 minuto",
    "Enviar entradas malformadas: GET /api/consultas?data=abc, POST /api/consultas com pacienteId = {\"$gt\": \"\"}, POST /api/chat com mensagem de 300 kB",
  ],
  esperado: "Validade de 8 h (28 800 s). Token alterado e token vencido: 401 \"Sessão expirada. Faça login novamente\". Entradas malformadas: 400 (ou 413) com mensagem genérica, sem stack trace, nome de coleção, caminho de arquivo ou erro do banco.",
}, async ev => {
  const anon = await ev.como(null);
  const login = await anon.post("/auth/login", { email: CONTAS.ana[0], senha: CONTAS.ana[1] });
  const token = login.dados.token;
  const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  const validade = payload.exp - payload.iat;
  const agora = Math.floor(Date.now() / 1000);
  const vencido = tokenAssinado({ ...payload, iat: agora - 8 * 3600 - 60, exp: agora - 60 }, "troque-este-segredo");
  const alterado = token.slice(0, -3) + (token.endsWith("AAA") ? "BBB" : "AAA");
  const comToken = t => ev.cliente("token de teste", t);
  const r1 = await comToken(alterado).get("/consultas");
  const r2 = await comToken(vencido).get("/consultas");
  const r2b = await comToken(tokenAssinado({ ...payload, iat: agora - 60, exp: agora + 3600 }, "troque-este-segredo")).get("/consultas");
  const ana = await ev.como("ana");
  const m1 = await ana.get("/consultas?data=abc");
  const m2 = await ana.post("/consultas", { pacienteId: { $gt: "" }, medicoId: { $gt: "" }, inicio: "amanhã" });
  const m3 = await ana.post("/chat", { mensagem: "x".repeat(300 * 1024) });
  const internos = /at\s+\S+\s+\(|node_modules|\/app\/|\\src\\|Mongo|Cast to|E11000|stack|ValidationError|ReferenceError|TypeError/;
  const malformadas = [["data=abc", m1], ["pacienteId objeto", m2], ["mensagem de 300 kB", m3]];
  const vazou = malformadas.filter(([, r]) => internos.test(typeof r.dados === "string" ? r.dados : JSON.stringify(r.dados)));
  ev.obtido(`Validade do token: ${validade} s (${validade / 3600} h). Token alterado: ${r1.status} "${r1.dados.erro}". Token vencido: ${r2.status} "${r2.dados.erro}" (controle: o mesmo token dentro da validade responde ${r2b.status}). Entradas malformadas: ${malformadas.map(([n, r]) => `${n} → ${r.status} ${typeof r.dados === "string" ? `"${r.dados.slice(0, 60)}"` : JSON.stringify(r.dados)}`).join("; ")}. Respostas com detalhe interno: ${vazou.length}.`);
  assert.equal(validade, 8 * 3600);
  assert.equal(r1.status, 401);
  assert.equal(r2.status, 401);
  assert.equal(r2b.status, 200, "controle: chave do ambiente de teste");
  for (const [, r] of malformadas) assert.ok([400, 413].includes(r.status), `código ${r.status}`);
  assert.equal(vazou.length, 0, `detalhe interno em: ${vazou.map(([n]) => n).join(", ")}`);
});
