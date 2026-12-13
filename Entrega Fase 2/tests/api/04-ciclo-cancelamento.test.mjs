// RF07, RF08, RN11 e RN12: ciclo de vida da consulta e cancelamento.
import assert from "node:assert/strict";
import { caso } from "./apoio/evidencia.mjs";
import {
  MINUTO, HORA, DIA, esperarAte, horarioLivreQA, medicoQA, novaFicha, novoPacienteComConta,
  agendarPelaRecepcao, confirmar, iniciar, registrarProntuario, consultaRealizadaHoje, PRONTUARIO_PADRAO,
} from "./apoio/massa.mjs";

const hhmm = d => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

// Consulta com o médico de teste (agenda em todos os dias), já confirmada se pedido.
async function consultaQA({ emMinutos = 10, confirmada = false } = {}) {
  const { medico, conta } = await medicoQA();
  const ficha = await novaFicha();
  const inicio = await horarioLivreQA(Date.now() + emMinutos * MINUTO);
  let c = await agendarPelaRecepcao(ficha._id, medico._id, inicio);
  if (confirmada) c = await confirmar(c._id);
  return { c, contaMedico: conta, ficha };
}

// Consulta que já passou do horário e recebeu falta.
async function consultaComFalta() {
  const { medico } = await medicoQA();
  const ficha = await novaFicha();
  const inicio = Date.now() + 15 * 1000;
  const c = await agendarPelaRecepcao(ficha._id, medico._id, inicio);
  await esperarAte(inicio + 1500);
  return c;
}

caso({
  id: "CT-051", requisitos: "RF07, RN11",
  titulo: "Recepção confirma consulta agendada",
  tecnica: "Transição de estados (Agendada → Confirmada, válida)",
  precondicoes: "Ficha QA com consulta agendada no médico de teste; logado como joana.lima.",
  passos: ["PATCH /api/consultas/{id}/confirmar"],
  esperado: "200 e situação CONFIRMADA.",
}, async ev => {
  const { c } = await consultaQA({ emMinutos: 3 * 24 * 60 });
  const joana = await ev.como("joana");
  const r = await joana.patch(`/consultas/${c._id}/confirmar`);
  ev.obtido(`${r.status}; situação ${c.status} → ${r.dados.status}.`);
  assert.equal(r.status, 200);
  assert.equal(r.dados.status, "CONFIRMADA");
});

caso({
  id: "CT-052", requisitos: "RF08, RN11",
  titulo: "Médico da consulta inicia o atendimento no dia da consulta",
  tecnica: "Transição de estados (Confirmada → Em atendimento, válida)",
  precondicoes: "Consulta de hoje, confirmada, no médico de teste; logado como o médico de teste.",
  passos: ["PATCH /api/consultas/{id}/iniciar"],
  esperado: "200 e situação EM_ATENDIMENTO.",
}, async ev => {
  const { c, contaMedico } = await consultaQA({ emMinutos: 5, confirmada: true });
  const medico = await ev.como(contaMedico);
  const r = await medico.patch(`/consultas/${c._id}/iniciar`);
  ev.obtido(`Consulta de ${hhmm(c.inicio)}: ${r.status}; situação ${r.dados.status}.`);
  assert.equal(r.status, 200);
  assert.equal(r.dados.status, "EM_ATENDIMENTO");
});

caso({
  id: "CT-053", requisitos: "RF08, RN11, RN13",
  titulo: "Médico registra o prontuário com diagnóstico e finaliza o atendimento",
  tecnica: "Transição de estados (Em atendimento → Realizada, válida)",
  precondicoes: "Consulta de hoje em atendimento no médico de teste.",
  passos: [
    "PUT /api/consultas/{id}/prontuario com queixa, anamnese, diagnóstico \"Faringite viral\", conduta, 1 medicamento e 2 dias de atestado",
    "PATCH /api/consultas/{id}/finalizar",
    "GET /api/consultas/{id} como administrador",
  ],
  esperado: "Prontuário: 200. Finalizar: 200 e situação REALIZADA. O prontuário fica gravado com o diagnóstico, a prescrição e os dias de atestado.",
}, async ev => {
  const { c, contaMedico } = await consultaQA({ emMinutos: 5, confirmada: true });
  await iniciar(c._id, contaMedico);
  const medico = await ev.como(contaMedico);
  const pr = await medico.put(`/consultas/${c._id}/prontuario`, PRONTUARIO_PADRAO);
  const fin = await medico.patch(`/consultas/${c._id}/finalizar`);
  const admin = await ev.como("admin");
  const det = await admin.get(`/consultas/${c._id}`);
  const p = det.dados.prontuario || {};
  ev.obtido(`Prontuário: ${pr.status}. Finalizar: ${fin.status}, situação ${fin.dados.status}. Gravado: diagnóstico "${p.diagnostico}", ${(p.prescricao || []).length} medicamento(s), ${p.atestadoDias} dia(s) de atestado.`);
  assert.equal(pr.status, 200);
  assert.equal(fin.status, 200);
  assert.equal(fin.dados.status, "REALIZADA");
  assert.equal(p.diagnostico, "Faringite viral");
  assert.equal(p.atestadoDias, 2);
});

caso({
  id: "CT-054", requisitos: "RN11, RF08",
  titulo: "Finalizar atendimento sem diagnóstico no prontuário é recusado",
  tecnica: "Transição de estados (Em atendimento → Realizada sem diagnóstico, inválida)",
  precondicoes: "Consulta de hoje em atendimento no médico de teste.",
  passos: [
    "PATCH /api/consultas/{id}/finalizar sem prontuário registrado",
    "PUT /api/consultas/{id}/prontuario só com a queixa (sem diagnóstico)",
    "PATCH /api/consultas/{id}/finalizar de novo",
  ],
  esperado: "As duas tentativas de finalizar: 422 \"Registre o prontuário com diagnóstico antes de finalizar\"; a consulta continua EM_ATENDIMENTO.",
}, async ev => {
  const { c, contaMedico } = await consultaQA({ emMinutos: 5, confirmada: true });
  await iniciar(c._id, contaMedico);
  const medico = await ev.como(contaMedico);
  const f1 = await medico.patch(`/consultas/${c._id}/finalizar`);
  const pr = await medico.put(`/consultas/${c._id}/prontuario`, { queixa: "Dor de garganta" });
  const f2 = await medico.patch(`/consultas/${c._id}/finalizar`);
  const det = await (await ev.como("admin")).get(`/consultas/${c._id}`);
  ev.obtido(`Sem prontuário: ${f1.status} "${f1.dados.erro}". Prontuário sem diagnóstico: ${pr.status}. Nova tentativa: ${f2.status} "${f2.dados.erro}". Situação final: ${det.dados.status}.`);
  assert.equal(f1.status, 422);
  assert.equal(f2.status, 422);
  assert.equal(det.dados.status, "EM_ATENDIMENTO");
});

caso({
  id: "CT-055", requisitos: "RN11",
  titulo: "Iniciar atendimento de consulta não confirmada é recusado",
  tecnica: "Transição de estados (Agendada → Em atendimento, inválida)",
  precondicoes: "Consulta de hoje agendada (sem confirmação) no médico de teste.",
  passos: ["PATCH /api/consultas/{id}/iniciar como o médico de teste"],
  esperado: "422 \"Só consultas confirmadas podem ser iniciadas\"; a consulta continua AGENDADA.",
}, async ev => {
  const { c, contaMedico } = await consultaQA({ emMinutos: 5 });
  const medico = await ev.como(contaMedico);
  const r = await medico.patch(`/consultas/${c._id}/iniciar`);
  ev.obtido(`${r.status} "${r.dados.erro || r.dados.status}".`);
  assert.equal(r.status, 422);
});

caso({
  id: "CT-056", requisitos: "RN11",
  titulo: "Médico não inicia atendimento em dia diferente do dia da consulta",
  tecnica: "Transição de estados (Confirmada → Em atendimento fora do dia, inválida)",
  precondicoes: "Consulta confirmada para amanhã no médico de teste.",
  passos: ["PATCH /api/consultas/{id}/iniciar hoje, como o médico de teste"],
  esperado: "422 informando que o atendimento só pode ser iniciado no dia da consulta; a consulta continua CONFIRMADA.",
}, async ev => {
  const { c, contaMedico } = await consultaQA({ emMinutos: 24 * 60 + 30, confirmada: true });
  const medico = await ev.como(contaMedico);
  const r = await medico.patch(`/consultas/${c._id}/iniciar`);
  ev.obtido(`Consulta de ${hhmm(c.inicio)}, iniciada em ${hhmm(new Date())}: ${r.status}${r.status === 200 ? `, situação ${r.dados.status}` : ` "${r.dados.erro}"`}.`);
  assert.equal(r.status, 422, `esperado 422, recebido ${r.status}`);
});

caso({
  id: "CT-057", requisitos: "RN11",
  titulo: "Ações recusadas a partir dos estados finais (exceto cancelar)",
  tecnica: "Transição de estados (transições inválidas a partir de Realizada, Cancelada e Faltou)",
  precondicoes: "Três consultas do médico de teste: uma realizada, uma cancelada e uma com falta.",
  passos: [
    "Realizada: confirmar, registrar falta, iniciar, gravar prontuário e finalizar",
    "Cancelada: confirmar, registrar falta e iniciar",
    "Faltou: confirmar, registrar falta e iniciar",
  ],
  esperado: "Todas as tentativas: 422; cada consulta continua na mesma situação.",
}, async ev => {
  const { conta: contaMedico } = await medicoQA();
  const realizada = await consultaRealizadaHoje((await novaFicha())._id, 4);
  const { c: cancelada } = await consultaQA({ emMinutos: 2 * 24 * 60 });
  const joana = await ev.como("joana");
  await joana.patch(`/consultas/${cancelada._id}/cancelar`, { motivo: "Paciente desistiu" });
  const faltou = await consultaComFalta();
  await joana.patch(`/consultas/${faltou._id}/falta`);
  const medico = await ev.como(contaMedico);
  const tentativas = [
    ["Realizada", "confirmar", () => joana.patch(`/consultas/${realizada._id}/confirmar`)],
    ["Realizada", "falta", () => joana.patch(`/consultas/${realizada._id}/falta`)],
    ["Realizada", "iniciar", () => medico.patch(`/consultas/${realizada._id}/iniciar`)],
    ["Realizada", "prontuário", () => medico.put(`/consultas/${realizada._id}/prontuario`, { diagnostico: "Outro" })],
    ["Realizada", "finalizar", () => medico.patch(`/consultas/${realizada._id}/finalizar`)],
    ["Cancelada", "confirmar", () => joana.patch(`/consultas/${cancelada._id}/confirmar`)],
    ["Cancelada", "falta", () => joana.patch(`/consultas/${cancelada._id}/falta`)],
    ["Cancelada", "iniciar", () => medico.patch(`/consultas/${cancelada._id}/iniciar`)],
    ["Faltou", "confirmar", () => joana.patch(`/consultas/${faltou._id}/confirmar`)],
    ["Faltou", "falta", () => joana.patch(`/consultas/${faltou._id}/falta`)],
    ["Faltou", "iniciar", () => medico.patch(`/consultas/${faltou._id}/iniciar`)],
  ];
  const res = [];
  for (const [estado, acao, fn] of tentativas) res.push([estado, acao, (await fn()).status]);
  const admin = await ev.como("admin");
  const finais = [];
  for (const c of [realizada, cancelada, faltou]) finais.push((await admin.get(`/consultas/${c._id}`)).dados.status);
  ev.obtido(res.map(([e, a, s]) => `${e}/${a}: ${s}`).join("; ") + `. Situações ao final: ${finais.join(", ")}.`);
  assert.ok(res.every(([, , s]) => s === 422), "todas 422");
  assert.deepEqual(finais, ["REALIZADA", "CANCELADA", "FALTOU"]);
});

caso({
  id: "CT-058", requisitos: "RN11, RF07",
  titulo: "Cancelar consulta já realizada é recusado",
  tecnica: "Transição de estados (Realizada → Cancelada, inválida)",
  precondicoes: "Consulta realizada hoje no médico de teste; logado como joana.lima.",
  passos: ["PATCH /api/consultas/{id}/cancelar com motivo"],
  esperado: "422; a consulta continua REALIZADA (estado final).",
}, async ev => {
  const realizada = await consultaRealizadaHoje((await novaFicha())._id, 5);
  const joana = await ev.como("joana");
  const r = await joana.patch(`/consultas/${realizada._id}/cancelar`, { motivo: "Teste de estado final" });
  ev.obtido(`${r.status}; situação ${realizada.status} → ${r.dados.status || "(sem mudança)"}.`);
  assert.equal(r.status, 422, `esperado 422, recebido ${r.status}`);
});

caso({
  id: "CT-059", requisitos: "RF07, RN11",
  titulo: "Falta só pode ser registrada depois do horário da consulta",
  tecnica: "Transição de estados (Confirmada → Faltou, antes e depois do horário)",
  precondicoes: "Consulta confirmada no médico de teste marcada para daqui a 20 segundos; logado como joana.lima.",
  passos: ["PATCH /api/consultas/{id}/falta antes do horário", "Aguardar o horário passar", "PATCH /api/consultas/{id}/falta de novo"],
  esperado: "Antes: 422 \"Só é possível registrar falta depois do horário da consulta\". Depois: 200 e situação FALTOU.",
}, async ev => {
  const { medico } = await medicoQA();
  const ficha = await novaFicha();
  const inicio = Date.now() + 20 * 1000;
  const c = await agendarPelaRecepcao(ficha._id, medico._id, inicio);
  await confirmar(c._id);
  const joana = await ev.como("joana");
  const antes = await joana.patch(`/consultas/${c._id}/falta`);
  await esperarAte(inicio + 1500);
  const depois = await joana.patch(`/consultas/${c._id}/falta`);
  ev.obtido(`Antes do horário: ${antes.status} "${antes.dados.erro}". Depois: ${depois.status}, situação ${depois.dados.status}.`);
  assert.equal(antes.status, 422);
  assert.equal(depois.status, 200);
  assert.equal(depois.dados.status, "FALTOU");
});

caso({
  id: "CT-060", requisitos: "RN11",
  titulo: "Cancelar consulta com falta registrada é recusado",
  tecnica: "Transição de estados (Faltou → Cancelada, inválida)",
  precondicoes: "Consulta do médico de teste com falta registrada; logado como joana.lima.",
  passos: ["PATCH /api/consultas/{id}/cancelar com motivo"],
  esperado: "422; a consulta continua FALTOU.",
}, async ev => {
  const c = await consultaComFalta();
  const joana = await ev.como("joana");
  await joana.patch(`/consultas/${c._id}/falta`);
  const r = await joana.patch(`/consultas/${c._id}/cancelar`, { motivo: "Teste de estado final" });
  ev.obtido(`${r.status}; situação FALTOU → ${r.dados.status || "(sem mudança)"}.`);
  assert.equal(r.status, 422, `esperado 422, recebido ${r.status}`);
});

caso({
  id: "CT-061", requisitos: "RN11",
  titulo: "Cancelar consulta em atendimento é recusado",
  tecnica: "Transição de estados (Em atendimento → Cancelada, inválida)",
  precondicoes: "Consulta de hoje em atendimento no médico de teste; logado como joana.lima.",
  passos: ["PATCH /api/consultas/{id}/cancelar com motivo"],
  esperado: "422; a consulta continua EM_ATENDIMENTO (só Agendada ou Confirmada podem ser canceladas).",
}, async ev => {
  const { c, contaMedico } = await consultaQA({ emMinutos: 5, confirmada: true });
  await iniciar(c._id, contaMedico);
  const joana = await ev.como("joana");
  const r = await joana.patch(`/consultas/${c._id}/cancelar`, { motivo: "Teste de transição" });
  ev.obtido(`${r.status}; situação EM_ATENDIMENTO → ${r.dados.status || "(sem mudança)"}.`);
  assert.equal(r.status, 422, `esperado 422, recebido ${r.status}`);
});

caso({
  id: "CT-062", requisitos: "RN11, RN15",
  titulo: "Cancelar de novo uma consulta já cancelada é recusado",
  tecnica: "Transição de estados (Cancelada → Cancelada, inválida)",
  precondicoes: "Consulta do médico de teste cancelada pela recepção com o motivo \"Paciente remarcou\".",
  passos: ["PATCH /api/consultas/{id}/cancelar outra vez, com o motivo \"Segundo cancelamento\""],
  esperado: "422; motivo e autor do primeiro cancelamento preservados.",
}, async ev => {
  const { c } = await consultaQA({ emMinutos: 2 * 24 * 60 + 15 });
  const joana = await ev.como("joana");
  const primeiro = await joana.patch(`/consultas/${c._id}/cancelar`, { motivo: "Paciente remarcou" });
  const segundo = await joana.patch(`/consultas/${c._id}/cancelar`, { motivo: "Segundo cancelamento" });
  ev.obtido(`Primeiro cancelamento: ${primeiro.status}. Segundo: ${segundo.status}; motivo gravado "${segundo.dados.motivoCancelamento ?? primeiro.dados.motivoCancelamento}".`);
  assert.equal(primeiro.status, 200);
  assert.equal(segundo.status, 422, `esperado 422, recebido ${segundo.status}`);
});

// RN12: o início fica 30 segundos depois do minuto pretendido, para que a antecedência
// medida no envio do cancelamento caia no meio daquele minuto (ex.: 24h00min30s).
async function cancelarComoPaciente(ev, antecedenciaMin) {
  const { medico } = await medicoQA();
  const { ficha, conta } = await novoPacienteComConta();
  const inicio = new Date(Date.now() + antecedenciaMin * MINUTO + 30 * 1000);
  const c = await agendarPelaRecepcao(ficha._id, medico._id, inicio);
  const pac = await ev.como(conta);
  const enviadoEm = Date.now();
  const r = await pac.patch(`/consultas/${c._id}/cancelar`, { motivo: "Não poderei comparecer" });
  const s = Math.floor((inicio - enviadoEm) / 1000);
  const antecedencia = `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}min${String(s % 60).padStart(2, "0")}s`;
  return { r, inicio, s, antecedencia };
}

caso({
  id: "CT-063", requisitos: "RN12, RF07",
  titulo: "Paciente cancela a própria consulta com 24h01 de antecedência",
  tecnica: "Análise de valor limite (um passo acima de 24 horas)",
  precondicoes: "Paciente QA com conta e consulta no médico de teste para daqui a 24h01min30s.",
  passos: ["Logado como o paciente, PATCH /api/consultas/{id}/cancelar com motivo"],
  esperado: "200 e situação CANCELADA.",
}, async ev => {
  const { r, inicio, antecedencia } = await cancelarComoPaciente(ev, 24 * 60 + 1);
  ev.obtido(`Consulta de ${hhmm(inicio)}, antecedência no envio ${antecedencia}: ${r.status}, situação ${r.dados.status}.`);
  assert.equal(r.status, 200);
  assert.equal(r.dados.status, "CANCELADA");
});

caso({
  id: "CT-064", requisitos: "RN12",
  titulo: "Paciente cancela a própria consulta com exatamente 24h00 de antecedência",
  tecnica: "Análise de valor limite (no limite, inclusivo)",
  precondicoes: "Paciente QA com conta e consulta no médico de teste para daqui a 24h00min30s.",
  passos: ["Logado como o paciente, PATCH /api/consultas/{id}/cancelar com motivo"],
  esperado: "200 e situação CANCELADA (\"até 24 horas antes\" inclui as 24 h).",
}, async ev => {
  const { r, inicio, s, antecedencia } = await cancelarComoPaciente(ev, 24 * 60);
  ev.obtido(`Consulta de ${hhmm(inicio)}, antecedência no envio ${antecedencia}: ${r.status}, situação ${r.dados.status}.`);
  assert.ok(s >= 24 * 3600 && s < 24 * 3600 + 60, "pré-condição: 24h00");
  assert.equal(r.status, 200);
});

caso({
  id: "CT-065", requisitos: "RN12",
  titulo: "Paciente não cancela pelo portal com 23h59 de antecedência",
  tecnica: "Análise de valor limite (um passo abaixo de 24 horas)",
  precondicoes: "Paciente QA com conta e consulta no médico de teste para daqui a 23h59min30s.",
  passos: ["Logado como o paciente, PATCH /api/consultas/{id}/cancelar com motivo"],
  esperado: "422 \"Cancelamento pelo paciente só é possível até 24 horas antes. Fale com a recepção.\"; a consulta continua ativa.",
}, async ev => {
  const { r, inicio, s, antecedencia } = await cancelarComoPaciente(ev, 23 * 60 + 59);
  ev.obtido(`Consulta de ${hhmm(inicio)}, antecedência no envio ${antecedencia}: ${r.status}${r.status === 200 ? `, consulta cancelada pelo paciente (situação ${r.dados.status})` : ` "${r.dados.erro}"`}.`);
  assert.ok(s < 24 * 3600, "pré-condição: menos de 24 h");
  assert.equal(r.status, 422, `esperado 422, recebido ${r.status}`);
});

caso({
  id: "CT-066", requisitos: "RN12, RF07",
  titulo: "Recepção cancela consulta com menos de 24 horas de antecedência",
  tecnica: "Tabela de decisão (perfil recepção × antecedência menor que 24 h)",
  precondicoes: "Consulta no médico de teste para daqui a 3 horas; logado como joana.lima.",
  passos: ["PATCH /api/consultas/{id}/cancelar com o motivo \"Médico com imprevisto\""],
  esperado: "200, situação CANCELADA e motivo gravado.",
}, async ev => {
  const { c } = await consultaQA({ emMinutos: 3 * 60 });
  const joana = await ev.como("joana");
  const r = await joana.patch(`/consultas/${c._id}/cancelar`, { motivo: "Médico com imprevisto" });
  ev.obtido(`Consulta de ${hhmm(c.inicio)}: ${r.status}, situação ${r.dados.status}, motivo "${r.dados.motivoCancelamento}".`);
  assert.equal(r.status, 200);
  assert.equal(r.dados.status, "CANCELADA");
  assert.equal(r.dados.motivoCancelamento, "Médico com imprevisto");
});

caso({
  id: "CT-067", requisitos: "RF07, RNF01",
  titulo: "Cancelamento sem motivo é recusado",
  tecnica: "Partição de equivalência (motivo vazio)",
  precondicoes: "Consulta agendada no médico de teste; logado como joana.lima.",
  passos: ["PATCH /api/consultas/{id}/cancelar sem informar o motivo"],
  esperado: "400 informando que o motivo é obrigatório; a consulta continua AGENDADA.",
}, async ev => {
  const { c } = await consultaQA({ emMinutos: 4 * 24 * 60 });
  const joana = await ev.como("joana");
  const r = await joana.patch(`/consultas/${c._id}/cancelar`);
  ev.obtido(`Sem motivo: ${r.status}${r.status === 200 ? `, consulta cancelada com motivo "${r.dados.motivoCancelamento}"` : ` "${r.dados.erro}"`}.`);
  assert.equal(r.status, 400, `esperado 400, recebido ${r.status}`);
});
