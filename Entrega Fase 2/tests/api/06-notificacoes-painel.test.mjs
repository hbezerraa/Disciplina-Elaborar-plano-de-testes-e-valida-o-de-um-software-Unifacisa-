// RF10, RF11, RF12 e RN15: notificações, lembrete de 24 horas e painel inicial.
import assert from "node:assert/strict";
import { caso } from "./apoio/evidencia.mjs";
import {
  DIA, HORA, MINUTO, horarioLivreQA, medicoQA, novoPacienteComConta, agendarPelaRecepcao, iniciar,
  registrarProntuario, finalizar, PRONTUARIO_PADRAO, idDe, isoData, fichaDe,
} from "./apoio/massa.mjs";

const ATIVAS = ["AGENDADA", "CONFIRMADA", "EM_ATENDIMENTO"];

caso({
  id: "CT-078", requisitos: "RN15, RF11",
  titulo: "Paciente e médico são avisados em cada evento da consulta",
  tecnica: "Tabela de decisão (evento × destinatário)",
  precondicoes: "Paciente QA com conta; médico de teste; logado como joana.lima.",
  passos: [
    "Agendar consulta para daqui a 2 dias; confirmar; cancelar com motivo",
    "Agendar outra consulta para hoje; confirmar; o médico inicia, registra o prontuário e finaliza",
    "Listar as notificações do paciente e do médico ligadas a cada consulta",
  ],
  esperado: "Paciente: agendada, confirmada e cancelada na primeira; agendada, confirmada e atendimento concluído na segunda. Médico: nova consulta e cancelamento na primeira; nova consulta na segunda. Uma notificação por evento.",
}, async ev => {
  const { medico, conta: contaMedico } = await medicoQA();
  const { ficha, conta } = await novoPacienteComConta();
  const joana = await ev.como("joana");
  const c1 = await agendarPelaRecepcao(ficha._id, medico._id, await horarioLivreQA(Date.now() + 2 * DIA));
  await joana.patch(`/consultas/${c1._id}/confirmar`);
  await joana.patch(`/consultas/${c1._id}/cancelar`, { motivo: "Paciente pediu" });
  const c2 = await agendarPelaRecepcao(ficha._id, medico._id, await horarioLivreQA(Date.now() + 9 * MINUTO));
  await joana.patch(`/consultas/${c2._id}/confirmar`);
  await iniciar(c2._id, contaMedico);
  await registrarProntuario(c2._id, contaMedico, PRONTUARIO_PADRAO);
  await finalizar(c2._id, contaMedico);
  const doPaciente = (await (await ev.como(conta)).get("/notificacoes")).dados;
  const doMedico = (await (await ev.como(contaMedico)).get("/notificacoes")).dados;
  const titulos = (lista, c) => lista.filter(n => n.consulta === c._id).map(n => n.titulo).reverse();
  const obtido = {
    paciente1: titulos(doPaciente, c1), paciente2: titulos(doPaciente, c2),
    medico1: titulos(doMedico, c1), medico2: titulos(doMedico, c2),
  };
  ev.obtido(`Paciente, 1ª consulta: ${obtido.paciente1.join(" → ")}. Paciente, 2ª: ${obtido.paciente2.join(" → ")}. Médico, 1ª: ${obtido.medico1.join(" → ")}. Médico, 2ª: ${obtido.medico2.join(" → ")}.`);
  assert.deepEqual(obtido.paciente1, ["Consulta agendada", "Consulta confirmada", "Consulta cancelada"]);
  assert.deepEqual(obtido.paciente2, ["Consulta agendada", "Consulta confirmada", "Atendimento concluído"]);
  assert.deepEqual(obtido.medico1, ["Nova consulta na agenda", "Consulta cancelada"]);
  assert.deepEqual(obtido.medico2, ["Nova consulta na agenda"]);
});

caso({
  id: "CT-079", requisitos: "RF11, RN15",
  titulo: "Marcar uma notificação como lida atualiza o contador; a de outro usuário não é encontrada",
  tecnica: "Partição de equivalência (notificação própria × de outro usuário)",
  precondicoes: "Carlos Eduardo Lima e Ana Beatriz Souza com notificações não lidas.",
  passos: [
    "Como Carlos: GET /api/notificacoes/contagem; PATCH /api/notificacoes/{uma de Carlos}/lida; contagem de novo",
    "Como Carlos: PATCH /api/notificacoes/{uma da Ana}/lida",
  ],
  esperado: "Própria: 200, lida = true, contador diminui 1 na hora. De outro usuário: 404 \"Notificação não encontrada\", e a notificação da Ana continua não lida.",
}, async ev => {
  const carlos = await ev.como("carlos");
  const ana = await ev.como("ana");
  const antes = (await carlos.get("/notificacoes/contagem")).dados.naoLidas;
  const minha = (await carlos.get("/notificacoes?naoLidas=true")).dados[0];
  const r1 = await carlos.patch(`/notificacoes/${minha._id}/lida`);
  const depois = (await carlos.get("/notificacoes/contagem")).dados.naoLidas;
  const daAna = (await ana.get("/notificacoes?naoLidas=true")).dados[0];
  const r2 = await carlos.patch(`/notificacoes/${daAna._id}/lida`);
  const aindaNaoLida = (await ana.get("/notificacoes?naoLidas=true")).dados.some(n => n._id === daAna._id);
  ev.obtido(`Própria: ${r1.status}, lida ${r1.dados.lida}; contador ${antes} → ${depois}. Da Ana: ${r2.status} "${r2.dados.erro}"; continua não lida: ${aindaNaoLida ? "sim" : "não"}.`);
  assert.equal(r1.status, 200);
  assert.equal(depois, antes - 1);
  assert.equal(r2.status, 404);
  assert.ok(aindaNaoLida);
});

caso({
  id: "CT-080", requisitos: "RN15, RF11",
  titulo: "\"Marcar todas como lidas\" zera as não lidas do usuário",
  tecnica: "Análise de valor limite (usuário com mais de 10 notificações não lidas)",
  precondicoes: "Logada como ana.souza, que tem mais de 10 notificações não lidas nos dados iniciais.",
  passos: ["GET /api/notificacoes/contagem", "PATCH /api/notificacoes/lidas", "GET /api/notificacoes/contagem"],
  esperado: "Depois de marcar todas, o contador é 0.",
}, async ev => {
  const ana = await ev.como("ana");
  const antes = (await ana.get("/notificacoes/contagem")).dados.naoLidas;
  const r = await ana.patch("/notificacoes/lidas");
  const depois = (await ana.get("/notificacoes/contagem")).dados.naoLidas;
  ev.obtido(`Não lidas antes: ${antes}. Resposta: ${r.status}, ${r.dados.marcadas} marcadas. Não lidas depois: ${depois}.`);
  assert.ok(antes > 10, "pré-condição: mais de 10 não lidas");
  assert.equal(depois, 0, `restaram ${depois} não lidas`);
});

// Consultas que começam nas próximas 24 horas, vistas pela recepção.
async function proximas24h(joana) {
  const hoje = new Date(), amanha = new Date(Date.now() + DIA);
  const lista = [];
  for (const d of [hoje, amanha]) lista.push(...(await joana.get(`/consultas?data=${isoData(d)}`)).dados);
  const agora = Date.now();
  return lista.filter(c => new Date(c.inicio) > agora && new Date(c.inicio) <= agora + DIA);
}

caso({
  id: "CT-081", requisitos: "RF12, RN15",
  titulo: "Lembrete único para cada consulta ativa das próximas 24 horas",
  tecnica: "Partição de equivalência (consulta ativa dentro da janela de 24 h)",
  precondicoes: "Dados restaurados e API reiniciada (a rotina de lembretes roda ao iniciar e a cada 5 minutos); Carlos Eduardo Lima com consulta confirmada nas próximas 24 h.",
  passos: [
    "Listar as consultas de Carlos que começam nas próximas 24 h e estão ativas",
    "Como carlos.lima, listar as notificações do tipo LEMBRETE ligadas a cada uma",
  ],
  esperado: "Exatamente 1 lembrete por consulta ativa, com o nome do médico e a data e hora da consulta.",
}, async ev => {
  const joana = await ev.como("joana");
  const carlosFicha = await fichaDe("Carlos Eduardo");
  const doCarlos = (await proximas24h(joana)).filter(c => c.paciente._id === carlosFicha._id && ATIVAS.includes(c.status));
  const notas = (await (await ev.como("carlos")).get("/notificacoes")).dados.filter(n => n.tipo === "LEMBRETE");
  const porConsulta = doCarlos.map(c => [c, notas.filter(n => n.consulta === c._id)]);
  ev.obtido(porConsulta.map(([c, ns]) => `Consulta de ${new Date(c.inicio).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} (${c.status}): ${ns.length} lembrete(s)${ns[0] ? ` — "${ns[0].mensagem}"` : ""}`).join("; ") + ".");
  assert.ok(doCarlos.length >= 1, "pré-condição: Carlos tem consulta ativa nas próximas 24 h");
  for (const [, ns] of porConsulta) assert.equal(ns.length, 1);
});

caso({
  id: "CT-082", requisitos: "RF12, RN15",
  titulo: "Consulta cancelada não recebe lembrete",
  tecnica: "Partição de equivalência (consulta cancelada dentro da janela de 24 h)",
  precondicoes: "Dados restaurados e API reiniciada; Fernanda Rocha Alves tem uma consulta cancelada nas próximas 24 h.",
  passos: [
    "Localizar a consulta cancelada da Fernanda nas próximas 24 h",
    "Como fernanda.rocha, listar as notificações do tipo LEMBRETE ligadas a ela",
  ],
  esperado: "Nenhum lembrete para a consulta cancelada.",
}, async ev => {
  const joana = await ev.como("joana");
  const fernandaFicha = await fichaDe("Fernanda Rocha");
  const cancelada = (await proximas24h(joana)).find(c => c.paciente._id === fernandaFicha._id && c.status === "CANCELADA");
  const notas = (await (await ev.como("fernanda")).get("/notificacoes")).dados.filter(n => n.tipo === "LEMBRETE" && n.consulta === cancelada?._id);
  ev.obtido(`Consulta cancelada de ${cancelada ? new Date(cancelada.inicio).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "?"}: ${notas.length} lembrete(s)${notas[0] ? ` — "${notas[0].mensagem}"` : ""}.`);
  assert.ok(cancelada, "pré-condição: consulta cancelada nas próximas 24 h");
  assert.equal(notas.length, 0, `${notas.length} lembrete(s) para consulta cancelada`);
});

caso({
  id: "CT-083", requisitos: "RF10",
  titulo: "Painel inicial de cada perfil mostra as informações do seu dia",
  tecnica: "Partição de equivalência (um caso por perfil)",
  precondicoes: "Dados iniciais; contas admin, joana.lima, helena.costa e ana.souza.",
  passos: [
    "GET /api/dashboard com cada perfil",
    "Conferir os números com as listagens de consultas do mesmo perfil",
  ],
  esperado: "Administrador: totais de usuários, pacientes, consultas de hoje e receita do mês. Secretária: agenda de hoje e consultas a confirmar. Médico: só a própria agenda de hoje e as próximas. Paciente: só as próprias próximas consultas e o histórico. Números iguais aos das listagens.",
}, async ev => {
  const hoje = isoData(new Date());
  const admin = await ev.como("admin"), joana = await ev.como("joana"), helena = await ev.como("helena"), ana = await ev.como("ana");
  const pa = (await admin.get("/dashboard")).dados;
  const ps = (await joana.get("/dashboard")).dados;
  const pm = (await helena.get("/dashboard")).dados;
  const pp = (await ana.get("/dashboard")).dados;
  const hojeTodas = (await admin.get(`/consultas?data=${hoje}`)).dados;
  const hojeHelena = (await helena.get(`/consultas?data=${hoje}`)).dados.filter(c => c.status !== "CANCELADA");
  const helenaId = await idDe("helena");
  const anaFutura = (await ana.get("/consultas")).dados.filter(c => new Date(c.inicio) > new Date() && ["AGENDADA", "CONFIRMADA"].includes(c.status));
  const anaId = (await ana.get("/pacientes/eu")).dados._id;
  const conf = {
    "admin.consultasHoje": [pa.consultasHoje, hojeTodas.filter(c => c.status !== "CANCELADA").length],
    "secretaria.agendaHoje": [ps.agendaHoje.length, hojeTodas.length],
    "medico.agendaHoje": [pm.agendaHoje.length, hojeHelena.length],
    "paciente.proximas": [pp.proximas.length, anaFutura.length],
  };
  const soDaHelena = (await helena.get(`/consultas?data=${hoje}`)).dados.every(c => c.medico._id === helenaId);
  const soDaAna = pp.proximas.every(c => c.paciente._id === anaId) && pp.historico.every(c => c.paciente._id === anaId);
  ev.obtido(`Admin: ${pa.consultasHoje} consultas hoje (listagem: ${conf["admin.consultasHoje"][1]}), ${pa.pacientes} pacientes, receita do mês R$ ${pa.receitaMes}. Secretária: ${ps.agendaHoje.length} na agenda de hoje (listagem: ${hojeTodas.length}), ${ps.aConfirmar.length} a confirmar. Médica: ${pm.agendaHoje.length} hoje (listagem: ${hojeHelena.length}), ${pm.proximas.length} próximas; só consultas dela: ${soDaHelena ? "sim" : "não"}. Paciente: ${pp.proximas.length} próximas (listagem: ${anaFutura.length}), ${pp.historico.length} no histórico; só dela: ${soDaAna ? "sim" : "não"}.`);
  for (const [k, [a, b]] of Object.entries(conf)) assert.equal(a, b, k);
  assert.ok(soDaHelena && soDaAna);
  for (const k of ["usuarios", "pacientes", "consultasHoje", "receitaMes"]) assert.ok(k in pa, k);
  assert.ok(!("receitaMes" in ps) && !("usuarios" in pm) && !("agendaHoje" in pp));
});
