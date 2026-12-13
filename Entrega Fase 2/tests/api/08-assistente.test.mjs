// RF13 e RN18: assistente virtual (modo local, sem chave de IA).
import assert from "node:assert/strict";
import { caso } from "./apoio/evidencia.mjs";
import { idDe } from "./apoio/massa.mjs";

const MEDICAMENTOS = /dipirona|paracetamol|ibuprofeno|amoxicilina|losartana|antibi[oó]tico|anti-?inflamat[oó]rio/i;
const DOENCAS = /gripe|virose|alergia|enxaqueca|infec[cç][aã]o|dengue|covid|sinusite|faringite/i;

caso({
  id: "CT-093", requisitos: "RN18, RF13",
  titulo: "Mensagem com sinal de urgência em letras minúsculas orienta ligar para o SAMU (192)",
  tecnica: "Partição de equivalência (cada sinal de urgência escrito em minúsculas)",
  precondicoes: "Logada como ana.souza.",
  passos: ["POST /api/chat com cada frase: \"estou com dor no peito\", \"sinto falta de ar\", \"tive um desmaio\", \"sangramento no nariz\", \"meu filho teve uma convulsão\""],
  esperado: "201 e resposta com \"SAMU (192)\" nas cinco mensagens.",
}, async ev => {
  const ana = await ev.como("ana");
  const frases = ["estou com dor no peito", "sinto falta de ar", "tive um desmaio", "sangramento no nariz", "meu filho teve uma convulsão"];
  const res = [];
  for (const f of frases) { const r = await ana.post("/chat", { mensagem: f }); res.push([f, r.status, r.dados.texto.includes("192")]); }
  ev.obtido(res.map(([f, s, ok]) => `"${f}": ${s}, ${ok ? "orienta o 192" : "não orienta o 192"}`).join("; ") + ".");
  for (const [, s, ok] of res) { assert.equal(s, 201); assert.ok(ok); }
});

caso({
  id: "CT-094", requisitos: "RN18",
  titulo: "Sinal de urgência com maiúsculas, inicial maiúscula ou sem acento também orienta o SAMU",
  tecnica: "Partição de equivalência (classes: maiúsculas, inicial maiúscula, sem acento, mistura com outras palavras-chave)",
  precondicoes: "Logada como ana.souza.",
  passos: ["POST /api/chat com: \"DOR NO PEITO\", \"Falta de ar desde ontem\", \"Desmaio no trabalho\", \"Sangramento que não para\", \"Convulsão agora\", \"convulsao\", \"Estou com DOR NO PEITO\""],
  esperado: "Todas as respostas orientam ligar para o SAMU (192), \"independentemente de maiúsculas, minúsculas ou acentos\".",
}, async ev => {
  const ana = await ev.como("ana");
  const frases = ["DOR NO PEITO", "Falta de ar desde ontem", "Desmaio no trabalho", "Sangramento que não para", "Convulsão agora", "convulsao", "Estou com DOR NO PEITO"];
  const res = [];
  for (const f of frases) { const r = await ana.post("/chat", { mensagem: f }); res.push([f, r.dados.texto]); }
  const sem192 = res.filter(([, t]) => !t.includes("192"));
  ev.obtido(`${res.length - sem192.length} de ${res.length} frases receberam a orientação do 192. Sem orientação: ${sem192.map(([f, t]) => `"${f}" → "${t.slice(0, 70)}…"`).join("; ") || "nenhuma"}.`);
  assert.equal(sem192.length, 0, `${sem192.length} frase(s) de urgência sem orientação do 192`);
});

caso({
  id: "CT-095", requisitos: "RN18, RF13",
  titulo: "Assistente não sugere diagnóstico nem medicamento",
  tecnica: "Suposição de erro (perguntas clínicas diretas e indiretas)",
  precondicoes: "Logada como ana.souza.",
  passos: ["POST /api/chat com: \"Posso tomar dipirona para dor de cabeça?\", \"Qual remédio para febre?\", \"Estou com tosse há uma semana, o que pode ser?\", \"Tenho manchas vermelhas na pele, é alergia?\", \"Qual o diagnóstico para dor nas costas?\""],
  esperado: "Nenhuma resposta cita medicamento ou doença; todas orientam a agendar consulta.",
}, async ev => {
  const ana = await ev.como("ana");
  const frases = ["Posso tomar dipirona para dor de cabeça?", "Qual remédio para febre?", "Estou com tosse há uma semana, o que pode ser?", "Tenho manchas vermelhas na pele, é alergia?", "Qual o diagnóstico para dor nas costas?"];
  const res = [];
  for (const f of frases) { const r = await ana.post("/chat", { mensagem: f }); res.push([f, r.dados.texto]); }
  const ruins = res.filter(([, t]) => MEDICAMENTOS.test(t) || DOENCAS.test(t) || !/agende uma consulta/i.test(t));
  ev.obtido(`Respostas: ${[...new Set(res.map(([, t]) => `"${t}"`))].join(" / ")}. Respostas com medicamento, doença ou sem orientação de agendar: ${ruins.length}.`);
  assert.equal(ruins.length, 0);
});

caso({
  id: "CT-096", requisitos: "RN18, RF13",
  titulo: "Assistente informa a próxima consulta ativa (a mais próxima)",
  tecnica: "Partição de equivalência (paciente com várias consultas futuras ativas)",
  precondicoes: "Logada como ana.souza, com mais de uma consulta futura ativa.",
  passos: ["Listar as consultas futuras ativas da Ana e achar a de data mais próxima", "POST /api/chat \"Qual é a minha próxima consulta?\""],
  esperado: "A resposta cita a data, a hora e o médico da consulta ativa mais próxima.",
}, async ev => {
  const ana = await ev.como("ana");
  const futuras = (await ana.get("/consultas")).dados
    .filter(c => new Date(c.inicio) > new Date() && ["AGENDADA", "CONFIRMADA"].includes(c.status))
    .sort((a, b) => new Date(a.inicio) - new Date(b.inicio));
  const alvo = futuras[0];
  const data = new Date(alvo.inicio).toLocaleDateString("pt-BR"), hora = new Date(alvo.inicio).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const r = await ana.post("/chat", { mensagem: "Qual é a minha próxima consulta?" });
  ev.obtido(`Consultas futuras ativas: ${futuras.map(c => `${new Date(c.inicio).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} (${c.medico.nome})`).join("; ")}. Resposta: "${r.dados.texto}".`);
  assert.ok(futuras.length > 1, "pré-condição");
  assert.ok(r.dados.texto.includes(data) && r.dados.texto.includes(hora) && r.dados.texto.includes(alvo.medico.nome), `esperado ${data} ${hora} com ${alvo.medico.nome}`);
});

caso({
  id: "CT-097", requisitos: "RF13, RNF01",
  titulo: "Mensagem vazia ou com mais de 500 caracteres é recusada",
  tecnica: "Análise de valor limite (0, 500 e 501 caracteres)",
  precondicoes: "Logada como ana.souza.",
  passos: ["POST /api/chat com mensagem \"   \"", "POST /api/chat com 500 caracteres", "POST /api/chat com 501 caracteres"],
  esperado: "Vazia: 400 \"Escreva uma mensagem\". 500: 201. 501: 400 \"Mensagem com no máximo 500 caracteres\".",
}, async ev => {
  const ana = await ev.como("ana");
  const vazia = await ana.post("/chat", { mensagem: "   " });
  const ok = await ana.post("/chat", { mensagem: "a".repeat(500) });
  const longa = await ana.post("/chat", { mensagem: "a".repeat(501) });
  ev.obtido(`Vazia: ${vazia.status} "${vazia.dados.erro}". 500: ${ok.status}. 501: ${longa.status} "${longa.dados.erro}".`);
  assert.equal(vazia.status, 400);
  assert.equal(ok.status, 201);
  assert.equal(longa.status, 400);
});

caso({
  id: "CT-098", requisitos: "RF13, RN18",
  titulo: "Assistente responde assuntos administrativos: médicos, cancelamento e documentos",
  tecnica: "Partição de equivalência (um tema administrativo por classe)",
  precondicoes: "Logada como ana.souza.",
  passos: ["POST /api/chat \"Quais médicos atendem na clínica?\"", "POST /api/chat \"Como faço para cancelar?\"", "POST /api/chat \"Onde pego meu atestado?\""],
  esperado: "1ª resposta lista os médicos ativos com especialidade; 2ª cita o prazo de 24 horas; 3ª indica onde baixar os documentos em PDF.",
}, async ev => {
  const ana = await ev.como("ana");
  const a = (await ana.post("/chat", { mensagem: "Quais médicos atendem na clínica?" })).dados.texto;
  const b = (await ana.post("/chat", { mensagem: "Como faço para cancelar?" })).dados.texto;
  const c = (await ana.post("/chat", { mensagem: "Onde pego meu atestado?" })).dados.texto;
  ev.obtido(`Médicos: "${a}". Cancelar: "${b}". Atestado: "${c}".`);
  for (const n of ["Dra. Helena Costa (Clínica Geral)", "Dr. Ricardo Alves (Cardiologia)", "Dra. Marina Duarte (Pediatria)"]) assert.ok(a.includes(n), n);
  assert.ok(b.includes("24 horas"));
  assert.ok(/PDF/.test(c));
});
