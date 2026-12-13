// RF08, RF09, RN13 e RN14: prontuário, atestado e documentos em PDF.
import assert from "node:assert/strict";
import { caso } from "./apoio/evidencia.mjs";
import {
  MINUTO, horarioLivreQA, medicoQA, novaFicha, agendarPelaRecepcao, confirmar, iniciar,
  consultaRealizadaHoje, idDe,
} from "./apoio/massa.mjs";

const plano = t => (t || "").replace(/\s+/g, " ");
const dataBR = d => new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const horaBR = d => new Date(d).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

// Consulta de hoje do médico de teste já em atendimento (ou só confirmada).
async function emAtendimento({ iniciada = true } = {}) {
  const { medico, conta } = await medicoQA();
  const ficha = await novaFicha();
  const inicio = await horarioLivreQA(Date.now() + 8 * MINUTO);
  const c = await agendarPelaRecepcao(ficha._id, medico._id, inicio);
  await confirmar(c._id);
  if (iniciada) await iniciar(c._id, conta);
  return { c, contaMedico: conta };
}

const prontuario = dias => ({ queixa: "Lombalgia", diagnostico: "Lombalgia mecânica", conduta: "Alongamento", atestadoDias: dias });

caso({
  id: "CT-068", requisitos: "RN13, RN11",
  titulo: "Prontuário não pode ser gravado fora do atendimento",
  tecnica: "Transição de estados (prontuário com a consulta ainda Confirmada)",
  precondicoes: "Consulta de hoje confirmada, ainda não iniciada, no médico de teste.",
  passos: ["PUT /api/consultas/{id}/prontuario como o médico da consulta"],
  esperado: "422 \"O prontuário só pode ser registrado durante o atendimento\".",
}, async ev => {
  const { c, contaMedico } = await emAtendimento({ iniciada: false });
  const medico = await ev.como(contaMedico);
  const r = await medico.put(`/consultas/${c._id}/prontuario`, prontuario(0));
  ev.obtido(`${r.status} "${r.dados.erro || r.dados.status}".`);
  assert.equal(r.status, 422);
});

caso({
  id: "CT-069", requisitos: "RN13, RNF02",
  titulo: "Médico que não é o da consulta não grava o prontuário",
  tecnica: "Tabela de decisão (perfil médico × consulta de outro médico)",
  precondicoes: "Consulta de hoje em atendimento com o médico de teste; Dra. Helena Costa logada.",
  passos: ["PUT /api/consultas/{id}/prontuario como helena.costa, com diagnóstico \"Diagnóstico gravado por outro médico\""],
  esperado: "403 \"Consulta de outro médico\"; o prontuário da consulta não muda.",
}, async ev => {
  const { c } = await emAtendimento();
  const helena = await ev.como("helena");
  const r = await helena.put(`/consultas/${c._id}/prontuario`, { diagnostico: "Diagnóstico gravado por outro médico", atestadoDias: 0 });
  const det = await (await ev.como("admin")).get(`/consultas/${c._id}`);
  const p = det.dados.prontuario || {};
  const helenaId = await idDe("helena");
  ev.obtido(`${r.status}. Prontuário da consulta após a tentativa: diagnóstico "${p.diagnostico || ""}", registrado por ${p.registradoPor === helenaId ? "Dra. Helena Costa (outro médico)" : p.registradoPor || "ninguém"}.`);
  assert.equal(r.status, 403, `esperado 403, recebido ${r.status}`);
});

caso({
  id: "CT-070", requisitos: "RN13",
  titulo: "Atestado com -1 dia é recusado",
  tecnica: "Análise de valor limite (abaixo do mínimo 0)",
  precondicoes: "Consulta de hoje em atendimento com o médico de teste.",
  passos: ["PUT /api/consultas/{id}/prontuario com atestadoDias = -1"],
  esperado: "400 \"atestadoDias: de 0 a 15\"; nada gravado.",
}, async ev => {
  const { c, contaMedico } = await emAtendimento();
  const medico = await ev.como(contaMedico);
  const r = await medico.put(`/consultas/${c._id}/prontuario`, prontuario(-1));
  ev.obtido(r.status === 200 ? `200: prontuário gravado com atestadoDias = ${r.dados.prontuario.atestadoDias}.` : `${r.status} "${r.dados.erro}".`);
  assert.equal(r.status, 400, `esperado 400, recebido ${r.status}`);
});

caso({
  id: "CT-071", requisitos: "RN13",
  titulo: "Atestado com 0, 1, 14 e 15 dias é aceito",
  tecnica: "Análise de valor limite (nos limites 0 e 15 e logo depois/antes deles)",
  precondicoes: "Consulta de hoje em atendimento com o médico de teste.",
  passos: ["PUT /api/consultas/{id}/prontuario com atestadoDias 0, depois 1, 14 e 15"],
  esperado: "200 nas quatro gravações, com o valor gravado igual ao enviado.",
}, async ev => {
  const { c, contaMedico } = await emAtendimento();
  const medico = await ev.como(contaMedico);
  const res = [];
  for (const dias of [0, 1, 14, 15]) {
    const r = await medico.put(`/consultas/${c._id}/prontuario`, prontuario(dias));
    res.push([dias, r.status, r.dados.prontuario?.atestadoDias]);
  }
  ev.obtido(res.map(([d, s, g]) => `${d} dia(s): ${s}, gravado ${g}`).join("; ") + ".");
  for (const [d, s, g] of res) { assert.equal(s, 200); assert.equal(g, d); }
});

caso({
  id: "CT-072", requisitos: "RN13",
  titulo: "Atestado com 16 dias é recusado",
  tecnica: "Análise de valor limite (acima do máximo 15)",
  precondicoes: "Consulta de hoje em atendimento com o médico de teste.",
  passos: ["PUT /api/consultas/{id}/prontuario com atestadoDias = 16"],
  esperado: "400 \"atestadoDias: de 0 a 15\".",
}, async ev => {
  const { c, contaMedico } = await emAtendimento();
  const medico = await ev.como(contaMedico);
  const r = await medico.put(`/consultas/${c._id}/prontuario`, prontuario(16));
  ev.obtido(`${r.status} "${r.dados.erro || ""}".`);
  assert.equal(r.status, 400);
});

caso({
  id: "CT-073", requisitos: "RN13",
  titulo: "Atestado com valor não inteiro é recusado",
  tecnica: "Partição de equivalência (classe inválida: não inteiro)",
  precondicoes: "Consulta de hoje em atendimento com o médico de teste.",
  passos: ["PUT /api/consultas/{id}/prontuario com atestadoDias = 2.5", "PUT com atestadoDias = \"dois\""],
  esperado: "400 nos dois casos.",
}, async ev => {
  const { c, contaMedico } = await emAtendimento();
  const medico = await ev.como(contaMedico);
  const a = await medico.put(`/consultas/${c._id}/prontuario`, prontuario(2.5));
  const b = await medico.put(`/consultas/${c._id}/prontuario`, prontuario("dois"));
  ev.obtido(`2.5: ${a.status}. "dois": ${b.status}.`);
  assert.equal(a.status, 400);
  assert.equal(b.status, 400);
});

async function consultaFuturaDaAna(ana) {
  const helenaId = await idDe("helena");
  const lista = await ana.get("/consultas");
  return lista.dados
    .filter(c => c.medico._id === helenaId && c.status === "AGENDADA" && new Date(c.inicio) > new Date())
    .sort((x, y) => new Date(x.inicio) - new Date(y.inicio))[0];
}

caso({
  id: "CT-074", requisitos: "RF09, RN14, RN19",
  titulo: "Paciente baixa o comprovante de agendamento em PDF",
  tecnica: "Tabela de decisão (RN14: comprovante para qualquer consulta)",
  precondicoes: "Logada como ana.souza; consulta agendada com a Dra. Helena Costa.",
  passos: ["GET /api/consultas/{id}/comprovante.pdf", "Extrair o texto do PDF"],
  esperado: "200 application/pdf com cabeçalho \"Clínica MedAgenda\", título \"Comprovante de agendamento\", nome e CPF da paciente, data e hora da consulta, médico, convênio e valor \"R$ 200,00\".",
}, async ev => {
  const ana = await ev.como("ana");
  const c = await consultaFuturaDaAna(ana);
  const r = await ana.get(`/consultas/${c._id}/comprovante.pdf`);
  const t = plano(r.texto);
  const itens = {
    "cabeçalho": t.includes("Clínica MedAgenda"), "título": t.includes("Comprovante de agendamento"),
    "nome": t.includes("Ana Beatriz Souza"), "CPF": t.includes(c.paciente.cpf),
    "data": t.includes(dataBR(c.inicio)), "hora": t.includes(horaBR(c.inicio)),
    "médico": t.includes("Dra. Helena Costa"), "convênio": t.includes("Plano Saúde Vida"), "valor": t.includes("R$ 200,00"),
  };
  ev.obtido(`${r.status} ${r.tipo}. Conferência do texto: ${Object.entries(itens).map(([k, v]) => `${k} ${v ? "ok" : "ausente"}`).join(", ")}.`);
  assert.equal(r.status, 200);
  assert.ok(r.tipo.includes("pdf"));
  for (const [k, v] of Object.entries(itens)) assert.ok(v, k);
});

caso({
  id: "CT-075", requisitos: "RN14, RF09",
  titulo: "Receita e atestado de consulta ainda não realizada são recusados",
  tecnica: "Tabela de decisão (consulta não realizada)",
  precondicoes: "Logada como ana.souza; consulta agendada com a Dra. Helena Costa.",
  passos: ["GET /api/consultas/{id}/receita.pdf", "GET /api/consultas/{id}/atestado.pdf"],
  esperado: "422 \"Documento disponível após a consulta\" nos dois.",
}, async ev => {
  const ana = await ev.como("ana");
  const c = await consultaFuturaDaAna(ana);
  const rec = await ana.get(`/consultas/${c._id}/receita.pdf`);
  const ate = await ana.get(`/consultas/${c._id}/atestado.pdf`);
  ev.obtido(`Receita: ${rec.status} "${rec.dados?.erro}". Atestado: ${ate.status} "${ate.dados?.erro}".`);
  assert.equal(rec.status, 422);
  assert.equal(ate.status, 422);
});

caso({
  id: "CT-076", requisitos: "RN14, RF09",
  titulo: "Consulta realizada sem prescrição e sem dias de atestado não gera receita nem atestado",
  tecnica: "Tabela de decisão (realizada × sem prescrição × 0 dias)",
  precondicoes: "Consulta realizada hoje no médico de teste com prescrição vazia e 0 dias de atestado.",
  passos: ["GET /api/consultas/{id}/receita.pdf como o médico da consulta", "GET /api/consultas/{id}/atestado.pdf"],
  esperado: "Receita: 404 \"Consulta sem prescrição\". Atestado: 404 \"Consulta sem atestado\". Nenhum PDF gerado.",
}, async ev => {
  const { conta } = await medicoQA();
  const ficha = await novaFicha();
  const c = await consultaRealizadaHoje(ficha._id, 7, { queixa: "Check-up", diagnostico: "Paciente hígido", conduta: "Exames de rotina", prescricao: [], atestadoDias: 0 });
  const medico = await ev.como(conta);
  const rec = await medico.get(`/consultas/${c._id}/receita.pdf`);
  const ate = await medico.get(`/consultas/${c._id}/atestado.pdf`);
  ev.obtido(`Consulta ${c.status}. Receita: ${rec.status} "${rec.dados?.erro}". Atestado: ${ate.status} "${ate.dados?.erro}".`);
  assert.equal(rec.status, 404);
  assert.equal(ate.status, 404);
});

caso({
  id: "CT-077", requisitos: "RF09, RN14",
  titulo: "Receita e atestado de consulta realizada trazem paciente, médico e CRM",
  tecnica: "Tabela de decisão (realizada × com prescrição × 2 dias de atestado)",
  precondicoes: "Logada como ana.souza; consulta realizada com a Dra. Helena Costa (motivo \"Dor de cabeça frequente\"), com Paracetamol 750 mg e 2 dias de atestado.",
  passos: ["GET /api/consultas/{id}/receita.pdf", "GET /api/consultas/{id}/atestado.pdf", "Extrair o texto dos dois PDFs"],
  esperado: "200 nos dois. Receita com cabeçalho, \"Receituário\", nome e CPF da paciente, \"Paracetamol 750 mg\", \"Dra. Helena Costa\" e \"CRM/PB 10234\". Atestado com \"Atestado médico\", nome da paciente, \"2 dia(s)\", nome e CRM da médica.",
}, async ev => {
  const ana = await ev.como("ana");
  const lista = await ana.get("/consultas");
  const c = lista.dados.find(x => x.motivo === "Dor de cabeça frequente" && x.status === "REALIZADA");
  const rec = await ana.get(`/consultas/${c._id}/receita.pdf`);
  const ate = await ana.get(`/consultas/${c._id}/atestado.pdf`);
  const tr = plano(rec.texto), ta = plano(ate.texto);
  const naReceita = ["Clínica MedAgenda", "Receituário", "Ana Beatriz Souza", c.paciente.cpf, "Paracetamol 750 mg", "Dra. Helena Costa", "CRM/PB 10234"];
  const noAtestado = ["Clínica MedAgenda", "Atestado médico", "Ana Beatriz Souza", "2 dia(s)", "Dra. Helena Costa", "CRM/PB 10234"];
  const faltandoR = naReceita.filter(x => !tr.includes(x));
  const faltandoA = noAtestado.filter(x => !ta.includes(x));
  ev.obtido(`Receita: ${rec.status}, ${faltandoR.length ? `ausente: ${faltandoR.join(", ")}` : "todos os itens presentes"}. Atestado: ${ate.status}, ${faltandoA.length ? `ausente: ${faltandoA.join(", ")}` : "todos os itens presentes"}.`);
  assert.equal(rec.status, 200);
  assert.equal(ate.status, 200);
  assert.deepEqual(faltandoR, []);
  assert.deepEqual(faltandoA, []);
});
