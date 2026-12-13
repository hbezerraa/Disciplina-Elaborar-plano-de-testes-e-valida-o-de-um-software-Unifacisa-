// RF05, RF06, RN07 a RN10 e RNF06: agendamento de consultas.
import assert from "node:assert/strict";
import { caso } from "./apoio/evidencia.mjs";
import {
  MINUTO, DIA, isoData, emHorario, hojeZero, proximoDia, diaAnterior, esperarAte, horarioLivreQA,
  novaFicha, novoPacienteComConta, medicoQA, agendarPelaRecepcao, consultaRealizadaHoje, idDe, fichaDe,
} from "./apoio/massa.mjs";

const UTEIS = [1, 2, 3, 4, 5];

// n-ésimo dia útil a partir de hoje + 15 dias (datas sem consultas na carga inicial).
function diaUtil(n) {
  let d = new Date(hojeZero().getTime() + 15 * DIA);
  let achados = -1;
  for (;;) {
    if (UTEIS.includes(d.getDay())) achados += 1;
    if (achados === n) return d;
    d = new Date(d.getTime() + DIA);
  }
}

const hhmm = d => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const ativa = c => ["AGENDADA", "CONFIRMADA", "EM_ATENDIMENTO"].includes(c.status);

caso({
  id: "CT-027", requisitos: "RN07, RF05",
  titulo: "Agendamento em dia em que o médico não atende é recusado",
  tecnica: "Partição de equivalência (dia fora da agenda)",
  precondicoes: "Dados iniciais; logado como joana.lima (secretária).",
  passos: [
    "Agendar consulta: paciente Roberto Farias; médico Dr. Ricardo Alves (atende ter e qui)",
    "Data: a próxima segunda-feira; encaixe às 09:00",
    "POST /api/consultas",
  ],
  esperado: "422 \"Horário fora da agenda do médico\"; nenhuma consulta criada.",
}, async ev => {
  const joana = await ev.como("joana");
  const roberto = await fichaDe("Roberto Farias");
  const segunda = proximoDia([1], 1);
  const r = await joana.post("/consultas", { pacienteId: roberto._id, medicoId: await idDe("ricardo"), inicio: emHorario(segunda, "09:00").toISOString() });
  ev.obtido(`${r.status} "${r.dados.erro || r.dados.status}" para ${hhmm(emHorario(segunda, "09:00"))}.`);
  assert.equal(r.status, 422);
  assert.equal(r.dados.erro, "Horário fora da agenda do médico");
});

caso({
  id: "CT-028", requisitos: "RN07, RF05",
  titulo: "Agendamento em data e hora passadas é recusado",
  tecnica: "Partição de equivalência (data no passado)",
  precondicoes: "Logado como joana.lima; ficha QA.",
  passos: ["POST /api/consultas para a Dra. Helena Costa no último dia útil anterior a hoje, às 10:10"],
  esperado: "422 informando que a consulta deve ser em data e hora futuras; nenhuma consulta criada.",
}, async ev => {
  const joana = await ev.como("joana");
  const p = await novaFicha();
  const quando = emHorario(diaAnterior(UTEIS), "10:10");
  const r = await joana.post("/consultas", { pacienteId: p._id, medicoId: await idDe("helena"), inicio: quando.toISOString() });
  ev.obtido(`${r.status}${r.status === 201 ? ` (consulta criada para ${hhmm(quando)}, status ${r.dados.status})` : ` "${r.dados.erro}"`}.`);
  assert.equal(r.status, 422, `esperado 422, recebido ${r.status}`);
});

caso({
  id: "CT-029", requisitos: "RN07",
  titulo: "Consulta que termina exatamente no fim do bloco da agenda é aceita",
  tecnica: "Análise de valor limite (início + duração = fim do bloco)",
  precondicoes: "Logado como joana.lima; ficha QA; Dra. Helena (bloco 08:00–12:00, 30 min).",
  passos: ["POST /api/consultas com a Dra. Helena às 11:30 de um dia útil livre (termina às 12:00)"],
  esperado: "201; consulta de 11:30 às 12:00.",
}, async ev => {
  const joana = await ev.como("joana");
  const p = await novaFicha();
  const r = await joana.post("/consultas", { pacienteId: p._id, medicoId: await idDe("helena"), inicio: emHorario(diaUtil(0), "11:30").toISOString() });
  ev.obtido(`${r.status}; ${r.dados.inicio ? `${hhmm(r.dados.inicio)} até ${hhmm(r.dados.fim)}` : r.dados.erro}.`);
  assert.equal(r.status, 201);
});

caso({
  id: "CT-030", requisitos: "RN07",
  titulo: "Consulta que terminaria 1 minuto depois do fim do bloco é recusada",
  tecnica: "Análise de valor limite (um passo para fora: 11:31 + 30 min = 12:01)",
  precondicoes: "Logado como joana.lima; ficha QA; Dra. Helena (bloco 08:00–12:00, 30 min).",
  passos: ["POST /api/consultas com a Dra. Helena às 11:31 de um dia útil livre"],
  esperado: "422 \"Horário fora da agenda do médico\"; nenhuma consulta criada.",
}, async ev => {
  const joana = await ev.como("joana");
  const p = await novaFicha();
  const r = await joana.post("/consultas", { pacienteId: p._id, medicoId: await idDe("helena"), inicio: emHorario(diaUtil(1), "11:31").toISOString() });
  ev.obtido(`${r.status}${r.status === 201 ? `: consulta criada de ${hhmm(r.dados.inicio)} até ${hhmm(r.dados.fim)}, depois do fim do bloco` : ` "${r.dados.erro}"`}.`);
  assert.equal(r.status, 422, `esperado 422, recebido ${r.status}`);
});

caso({
  id: "CT-031", requisitos: "RN07, RNF01",
  titulo: "Horário igual ao de outra consulta ativa do mesmo médico é recusado",
  tecnica: "Partição de equivalência (horário ocupado)",
  precondicoes: "Logado como joana.lima; duas fichas QA.",
  passos: ["Agendar a primeira ficha com a Dra. Helena às 15:00 de um dia útil livre", "Agendar a segunda ficha no mesmo dia e horário"],
  esperado: "Primeira: 201. Segunda: 409 \"Horário já ocupado\".",
}, async ev => {
  const joana = await ev.como("joana");
  const [a, b] = [await novaFicha(), await novaFicha()];
  const inicio = emHorario(diaUtil(2), "15:00").toISOString();
  const helena = await idDe("helena");
  const r1 = await joana.post("/consultas", { pacienteId: a._id, medicoId: helena, inicio });
  const r2 = await joana.post("/consultas", { pacienteId: b._id, medicoId: helena, inicio });
  ev.obtido(`Primeira: ${r1.status}. Segunda: ${r2.status} "${r2.dados.erro || ""}".`);
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 409);
});

caso({
  id: "CT-032", requisitos: "RN07",
  titulo: "Consulta que começa antes do fim da anterior (sobreposição parcial) é recusada",
  tecnica: "Análise de valor limite (09:29, um minuto antes do fim da consulta das 09:00)",
  precondicoes: "Logado como joana.lima; duas fichas QA; consulta da Dra. Helena às 09:00 (até 09:30).",
  passos: ["Agendar a primeira ficha às 09:00", "Agendar a segunda ficha às 09:29 do mesmo dia"],
  esperado: "Segunda consulta recusada com 409 \"Horário já ocupado\" (sobreposição de 1 minuto).",
}, async ev => {
  const joana = await ev.como("joana");
  const [a, b] = [await novaFicha(), await novaFicha()];
  const dia = diaUtil(3);
  const helena = await idDe("helena");
  const r1 = await joana.post("/consultas", { pacienteId: a._id, medicoId: helena, inicio: emHorario(dia, "09:00").toISOString() });
  const r2 = await joana.post("/consultas", { pacienteId: b._id, medicoId: helena, inicio: emHorario(dia, "09:29").toISOString() });
  ev.obtido(`Consulta das 09:00: ${r1.status}. Consulta das 09:29: ${r2.status}${r2.status === 201 ? " (as duas ficaram ativas ao mesmo tempo entre 09:29 e 09:30)" : ` "${r2.dados.erro}"`}.`);
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 409, `esperado 409, recebido ${r2.status}`);
});

caso({
  id: "CT-033", requisitos: "RN07",
  titulo: "Consulta que começa no horário em que a anterior termina é aceita",
  tecnica: "Análise de valor limite (09:30, logo após a consulta das 09:00)",
  precondicoes: "Logado como joana.lima; duas fichas QA.",
  passos: ["Agendar a primeira ficha com a Dra. Helena às 09:00", "Agendar a segunda às 09:30 do mesmo dia"],
  esperado: "201 nas duas; não há sobreposição.",
}, async ev => {
  const joana = await ev.como("joana");
  const [a, b] = [await novaFicha(), await novaFicha()];
  const dia = diaUtil(4);
  const helena = await idDe("helena");
  const r1 = await joana.post("/consultas", { pacienteId: a._id, medicoId: helena, inicio: emHorario(dia, "09:00").toISOString() });
  const r2 = await joana.post("/consultas", { pacienteId: b._id, medicoId: helena, inicio: emHorario(dia, "09:30").toISOString() });
  ev.obtido(`09:00: ${r1.status}. 09:30: ${r2.status}.`);
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
});

caso({
  id: "CT-034", requisitos: "RN07, RF04, RF07",
  titulo: "Horário de consulta cancelada volta a ficar livre",
  tecnica: "Transição de estados (Agendada → Cancelada libera o horário)",
  precondicoes: "Logado como joana.lima; duas fichas QA.",
  passos: [
    "Agendar a primeira ficha com a Dra. Helena às 16:00 de um dia útil livre",
    "Cancelar a consulta informando o motivo",
    "Consultar os horários livres do dia e agendar a segunda ficha às 16:00",
  ],
  esperado: "Depois do cancelamento, 16:00 aparece nos horários livres e o novo agendamento responde 201.",
}, async ev => {
  const joana = await ev.como("joana");
  const [a, b] = [await novaFicha(), await novaFicha()];
  const dia = diaUtil(5);
  const helena = await idDe("helena");
  const inicio = emHorario(dia, "16:00").toISOString();
  const r1 = await joana.post("/consultas", { pacienteId: a._id, medicoId: helena, inicio });
  const livresAntes = await joana.get(`/medicos/${helena}/horarios?data=${isoData(dia)}`);
  const canc = await joana.patch(`/consultas/${r1.dados._id}/cancelar`, { motivo: "Paciente pediu para remarcar" });
  const livres = await joana.get(`/medicos/${helena}/horarios?data=${isoData(dia)}`);
  const r2 = await joana.post("/consultas", { pacienteId: b._id, medicoId: helena, inicio });
  ev.obtido(`Agendamento: ${r1.status}. 16:00 livre antes do cancelamento: ${livresAntes.dados.horarios.includes(inicio) ? "sim" : "não"}. Cancelamento: ${canc.status}. 16:00 livre depois: ${livres.dados.horarios.includes(inicio) ? "sim" : "não"}. Novo agendamento: ${r2.status}.`);
  assert.equal(canc.status, 200);
  assert.ok(!livresAntes.dados.horarios.includes(inicio));
  assert.ok(livres.dados.horarios.includes(inicio));
  assert.equal(r2.status, 201);
});

// O início é marcado 30 segundos depois do minuto pretendido, para que a antecedência,
// medida no envio, fique no meio daquele minuto (ex.: 2h00min30s) qualquer que seja a latência.
async function agendarComoPaciente(ev, antecedenciaMin) {
  const { medico } = await medicoQA();
  const { conta } = await novoPacienteComConta();
  const pac = await ev.como(conta);
  const enviadoEm = Date.now();
  const inicio = new Date(enviadoEm + antecedenciaMin * MINUTO + 30 * 1000);
  const r = await pac.post("/consultas", { medicoId: medico._id, inicio: inicio.toISOString() });
  const diff = Math.floor((inicio - enviadoEm) / 1000);
  return { r, inicio, diff };
}

const fmtAntecedencia = s => `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}min${String(s % 60).padStart(2, "0")}s`;

caso({
  id: "CT-035", requisitos: "RN08, RF06",
  titulo: "Paciente não agenda pelo portal com 1h59 de antecedência",
  tecnica: "Análise de valor limite (um passo abaixo de 2 horas)",
  precondicoes: "Paciente QA com conta, logado; médico de teste com agenda em todos os dias; horário calculado no momento do teste.",
  passos: ["Calcular o horário atual + 1h59min30s", "POST /api/consultas como paciente com esse horário"],
  esperado: "422 \"Agende com pelo menos 2 horas de antecedência\"; nenhuma consulta criada.",
}, async ev => {
  const { r, inicio, diff } = await agendarComoPaciente(ev, 119);
  ev.obtido(`Antecedência no envio: ${fmtAntecedencia(diff)} (consulta às ${hhmm(inicio)}). Resposta: ${r.status}${r.status === 201 ? " (consulta criada)" : ` "${r.dados.erro}"`}.`);
  assert.ok(diff < 2 * 3600, "pré-condição: menos de 2 horas");
  assert.equal(r.status, 422, `esperado 422, recebido ${r.status}`);
});

caso({
  id: "CT-036", requisitos: "RN08, RF06",
  titulo: "Paciente agenda pelo portal com 2h00 de antecedência",
  tecnica: "Análise de valor limite (no limite de 2 horas)",
  precondicoes: "Paciente QA com conta, logado; médico de teste com agenda em todos os dias.",
  passos: ["Calcular o horário atual + 2h00min30s", "POST /api/consultas como paciente"],
  esperado: "201; consulta criada para o próprio paciente.",
}, async ev => {
  const { r, inicio, diff } = await agendarComoPaciente(ev, 120);
  ev.obtido(`Antecedência no envio: ${fmtAntecedencia(diff)} (consulta às ${hhmm(inicio)}). Resposta: ${r.status}.`);
  assert.ok(diff >= 2 * 3600 && diff < 2 * 3600 + 60, "pré-condição: entre 2h00min00s e 2h00min59s");
  assert.equal(r.status, 201);
});

caso({
  id: "CT-037", requisitos: "RN08, RF06",
  titulo: "Paciente agenda pelo portal com 2h01 de antecedência",
  tecnica: "Análise de valor limite (um passo acima de 2 horas)",
  precondicoes: "Paciente QA com conta, logado; médico de teste com agenda em todos os dias.",
  passos: ["Calcular o horário atual + 2h01min30s", "POST /api/consultas como paciente"],
  esperado: "201.",
}, async ev => {
  const { r, inicio, diff } = await agendarComoPaciente(ev, 121);
  ev.obtido(`Antecedência no envio: ${fmtAntecedencia(diff)} (consulta às ${hhmm(inicio)}). Resposta: ${r.status}.`);
  assert.equal(r.status, 201);
});

caso({
  id: "CT-038", requisitos: "RN08, RF05",
  titulo: "Recepção agenda encaixe com menos de 2 horas de antecedência",
  tecnica: "Tabela de decisão (perfil recepção × antecedência menor que 2 h)",
  precondicoes: "Logado como joana.lima; ficha QA; médico de teste.",
  passos: ["POST /api/consultas como secretária para daqui a 30 minutos"],
  esperado: "201 (a regra de 2 horas vale só para o paciente pelo portal).",
}, async ev => {
  const joana = await ev.como("joana");
  const { medico } = await medicoQA();
  const p = await novaFicha();
  const inicio = await horarioLivreQA(Date.now() + 30 * MINUTO);
  const r = await joana.post("/consultas", { pacienteId: p._id, medicoId: medico._id, inicio: inicio.toISOString() });
  ev.obtido(`Encaixe às ${hhmm(inicio)}: ${r.status}.`);
  assert.equal(r.status, 201);
});

async function pacienteComConsultas(qtd, minutoBase) {
  const { medico } = await medicoQA();
  const pac = await novoPacienteComConta();
  for (let i = 0; i < qtd; i++) {
    await agendarPelaRecepcao(pac.ficha._id, medico._id, emHorario(new Date(hojeZero().getTime() + (20 + i) * DIA), minutoBase));
  }
  return { ...pac, medico };
}

caso({
  id: "CT-039", requisitos: "RN09, RF06",
  titulo: "Paciente com 2 consultas futuras agenda a 3ª",
  tecnica: "Análise de valor limite (no máximo de 3)",
  precondicoes: "Paciente QA com conta e 2 consultas futuras agendadas pela recepção.",
  passos: ["Logado como o paciente, POST /api/consultas para uma 3ª data futura"],
  esperado: "201.",
}, async ev => {
  const { conta, medico } = await pacienteComConsultas(2, "10:00");
  const pac = await ev.como(conta);
  const r = await pac.post("/consultas", { medicoId: medico._id, inicio: emHorario(new Date(hojeZero().getTime() + 25 * DIA), "10:00").toISOString() });
  const minhas = await pac.get("/consultas");
  ev.obtido(`3ª consulta: ${r.status}. Consultas futuras ativas do paciente: ${minhas.dados.filter(c => ativa(c) && new Date(c.inicio) > new Date()).length}.`);
  assert.equal(r.status, 201);
});

caso({
  id: "CT-040", requisitos: "RN09, RF06",
  titulo: "Paciente com 3 consultas futuras agendadas não marca a 4ª",
  tecnica: "Análise de valor limite (um acima do máximo)",
  precondicoes: "Paciente QA com conta e 3 consultas futuras com status Agendada.",
  passos: ["Logado como o paciente, POST /api/consultas para uma 4ª data futura"],
  esperado: "422 \"O paciente já tem 3 consultas futuras\".",
}, async ev => {
  const { conta, medico } = await pacienteComConsultas(3, "10:15");
  const pac = await ev.como(conta);
  const r = await pac.post("/consultas", { medicoId: medico._id, inicio: emHorario(new Date(hojeZero().getTime() + 26 * DIA), "10:15").toISOString() });
  ev.obtido(`4ª consulta: ${r.status} "${r.dados.erro || ""}".`);
  assert.equal(r.status, 422);
});

caso({
  id: "CT-041", requisitos: "RN09, RF06",
  titulo: "Consulta confirmada também conta no limite de 3 consultas futuras",
  tecnica: "Tabela de decisão (status das consultas futuras: agendada × confirmada)",
  precondicoes: "Dados iniciais: Ana Souza tem 3 consultas futuras ativas (2 agendadas e 1 confirmada); logada como ana.souza.",
  passos: ["Conferir as consultas futuras da Ana", "POST /api/consultas como Ana para a Dra. Helena em um dia útil livre às 08:00"],
  esperado: "422 \"O paciente já tem 3 consultas futuras\"; nenhuma consulta criada.",
}, async ev => {
  const ana = await ev.como("ana");
  const minhas = await ana.get("/consultas");
  const futuras = minhas.dados.filter(c => ativa(c) && new Date(c.inicio) > new Date());
  const r = await ana.post("/consultas", { medicoId: await idDe("helena"), inicio: emHorario(diaUtil(6), "08:00").toISOString() });
  ev.obtido(`Ana tinha ${futuras.length} consultas futuras ativas (${futuras.map(c => c.status.toLowerCase()).join(", ")}). Nova tentativa: ${r.status}${r.status === 201 ? " (4ª consulta criada)" : ` "${r.dados.erro}"`}.`);
  assert.equal(futuras.length, 3, "pré-condição");
  assert.equal(r.status, 422, `esperado 422, recebido ${r.status}`);
});

caso({
  id: "CT-042", requisitos: "RN09, RF05",
  titulo: "Limite de 3 consultas futuras vale também quando a recepção agenda",
  tecnica: "Tabela de decisão (quem agenda: recepção)",
  precondicoes: "Logado como joana.lima; ficha QA com 3 consultas futuras agendadas.",
  passos: ["POST /api/consultas como secretária para a 4ª consulta da ficha"],
  esperado: "422 \"O paciente já tem 3 consultas futuras\".",
}, async ev => {
  const { ficha, medico } = await pacienteComConsultas(3, "10:30");
  const joana = await ev.como("joana");
  const r = await joana.post("/consultas", { pacienteId: ficha._id, medicoId: medico._id, inicio: emHorario(new Date(hojeZero().getTime() + 27 * DIA), "10:30").toISOString() });
  ev.obtido(`4ª consulta pela recepção: ${r.status} "${r.dados.erro || ""}".`);
  assert.equal(r.status, 422);
});

caso({
  id: "CT-043", requisitos: "RN10, RF05",
  titulo: "Primeira consulta usa o valor do médico e o convênio do paciente",
  tecnica: "Partição de equivalência (tipo Primeira consulta)",
  precondicoes: "Logado como joana.lima; Fernanda Rocha Alves (Plano Saúde Vida) e Dr. Ricardo Alves (R$ 350,00).",
  passos: ["POST /api/consultas para Fernanda com o Dr. Ricardo numa terça ou quinta livre às 14:00, tipo PRIMEIRA"],
  esperado: "201 com valor 350, convênio \"Plano Saúde Vida\" e tipo PRIMEIRA.",
}, async ev => {
  const joana = await ev.como("joana");
  const fernanda = await fichaDe("Fernanda Rocha");
  const dia = proximoDia([2, 4], 15);
  const r = await joana.post("/consultas", { pacienteId: fernanda._id, medicoId: await idDe("ricardo"), inicio: emHorario(dia, "14:00").toISOString(), tipo: "PRIMEIRA" });
  ev.obtido(`${r.status}; valor ${r.dados.valor}; convênio "${r.dados.convenio}"; tipo ${r.dados.tipo}.`);
  assert.equal(r.status, 201);
  assert.equal(r.dados.valor, 350);
  assert.equal(r.dados.convenio, "Plano Saúde Vida");
});

caso({
  id: "CT-044", requisitos: "RN10, RF05",
  titulo: "Retorno com consulta realizada com o mesmo médico nos últimos 30 dias é gratuito",
  tecnica: "Tabela de decisão (regra 1: realizada = sim, dentro de 30 dias = sim)",
  precondicoes: "Dados iniciais: Miguel Duarte Neves teve consulta realizada com a Dra. Marina Duarte há menos de 30 dias; logado como joana.lima.",
  passos: ["Conferir a consulta realizada do Miguel com a Dra. Marina", "POST /api/consultas tipo RETORNO para Miguel com a Dra. Marina no próximo dia de atendimento, às 17:00"],
  esperado: "201 com tipo RETORNO e valor 0 (R$ 0,00).",
}, async ev => {
  const joana = await ev.como("joana");
  const miguel = await fichaDe("Miguel Duarte");
  const marina = await idDe("marina");
  const hist = await joana.get(`/consultas?pacienteId=${miguel._id}&medicoId=${marina}&status=REALIZADA`);
  const ultima = hist.dados.map(c => new Date(c.inicio)).filter(d => d < new Date()).sort((a, b) => b - a)[0];
  const dia = proximoDia([1, 3, 5], 1);
  const r = await joana.post("/consultas", { pacienteId: miguel._id, medicoId: marina, inicio: emHorario(dia, "17:00").toISOString(), tipo: "RETORNO" });
  ev.obtido(`Última consulta realizada com a Dra. Marina: ${hhmm(ultima)}. Retorno em ${hhmm(emHorario(dia, "17:00"))}: ${r.status}, tipo ${r.dados.tipo}, valor ${r.dados.valor}.`);
  assert.ok((emHorario(dia, "17:00") - ultima) <= 30 * DIA, "pré-condição: até 30 dias");
  assert.equal(r.status, 201);
  assert.equal(r.dados.valor, 0);
});

caso({
  id: "CT-045", requisitos: "RN10, RN11",
  titulo: "Retorno baseado em consulta com falta (não realizada) é recusado",
  tecnica: "Tabela de decisão (regra 3: consulta anterior com o mesmo médico, mas com status Faltou)",
  precondicoes: "Ficha QA com uma consulta de hoje no médico de teste marcada como Faltou; logado como joana.lima.",
  passos: [
    "Agendar a ficha para daqui a 20 segundos e, passado o horário, registrar a falta",
    "POST /api/consultas tipo RETORNO para a mesma ficha e o mesmo médico daqui a 7 dias",
  ],
  esperado: "422 \"Retorno exige consulta realizada com o mesmo médico nos últimos 30 dias\".",
}, async ev => {
  const joana = await ev.como("joana");
  const { medico } = await medicoQA();
  const p = await novaFicha();
  const inicio = Date.now() + 20 * 1000;
  const c = await agendarPelaRecepcao(p._id, medico._id, inicio);
  await esperarAte(inicio + 2000);
  const falta = await joana.patch(`/consultas/${c._id}/falta`);
  const r = await joana.post("/consultas", { pacienteId: p._id, medicoId: medico._id, inicio: emHorario(new Date(hojeZero().getTime() + 7 * DIA), "11:00").toISOString(), tipo: "RETORNO" });
  ev.obtido(`Consulta anterior: ${falta.dados.status}. Retorno: ${r.status}${r.status === 201 ? `, criado com valor ${r.dados.valor}` : ` "${r.dados.erro}"`}.`);
  assert.equal(falta.dados.status, "FALTOU", "pré-condição");
  assert.equal(r.status, 422, `esperado 422, recebido ${r.status}`);
});

caso({
  id: "CT-046", requisitos: "RN10",
  titulo: "Retorno com médico diferente do da consulta realizada é recusado",
  tecnica: "Tabela de decisão (regra 3: realizada com outro médico)",
  precondicoes: "Miguel Duarte Neves tem consulta realizada só com a Dra. Marina; logado como joana.lima.",
  passos: ["POST /api/consultas tipo RETORNO para Miguel com a Dra. Helena Costa num dia útil livre às 08:30"],
  esperado: "422 \"Retorno exige consulta realizada com o mesmo médico nos últimos 30 dias\".",
}, async ev => {
  const joana = await ev.como("joana");
  const miguel = await fichaDe("Miguel Duarte");
  const helena = await idDe("helena");
  const comHelena = await joana.get(`/consultas?pacienteId=${miguel._id}&medicoId=${helena}`);
  const r = await joana.post("/consultas", { pacienteId: miguel._id, medicoId: helena, inicio: emHorario(diaUtil(7), "08:30").toISOString(), tipo: "RETORNO" });
  ev.obtido(`Consultas do Miguel com a Dra. Helena: ${comHelena.dados.length}. Retorno: ${r.status} "${r.dados.erro || ""}".`);
  assert.equal(r.status, 422);
});

caso({
  id: "CT-047", requisitos: "RN10",
  titulo: "Retorno de paciente sem consulta anterior é recusado",
  tecnica: "Tabela de decisão (regra 4: sem consulta realizada, fora do prazo)",
  precondicoes: "Ficha QA nova, sem histórico; logado como joana.lima.",
  passos: ["POST /api/consultas tipo RETORNO para a ficha nova com o médico de teste daqui a 3 dias"],
  esperado: "422 \"Retorno exige consulta realizada com o mesmo médico nos últimos 30 dias\".",
}, async ev => {
  const joana = await ev.como("joana");
  const { medico } = await medicoQA();
  const p = await novaFicha();
  const r = await joana.post("/consultas", { pacienteId: p._id, medicoId: medico._id, inicio: emHorario(new Date(hojeZero().getTime() + 3 * DIA), "11:15").toISOString(), tipo: "RETORNO" });
  ev.obtido(`${r.status} "${r.dados.erro || ""}".`);
  assert.equal(r.status, 422);
});

caso({
  id: "CT-048", requisitos: "RN10",
  titulo: "Retorno com consulta realizada exatamente 30 dias antes é aceito",
  tecnica: "Análise de valor limite (no limite de 30 dias)",
  precondicoes: "Ficha QA com consulta realizada hoje no médico de teste (agendada, confirmada, atendida e finalizada no teste).",
  passos: ["Realizar a consulta de hoje (horário H)", "POST /api/consultas tipo RETORNO para H + 30 dias, mesmo médico"],
  esperado: "201 com valor 0.",
}, async ev => {
  const joana = await ev.como("joana");
  const p = await novaFicha();
  const feita = await consultaRealizadaHoje(p._id, 2);
  const quando = new Date(new Date(feita.inicio).getTime() + 30 * DIA);
  const r = await joana.post("/consultas", { pacienteId: p._id, medicoId: feita.medico._id || feita.medico, inicio: quando.toISOString(), tipo: "RETORNO" });
  ev.obtido(`Consulta realizada em ${hhmm(feita.inicio)} (${feita.status}). Retorno em ${hhmm(quando)}: ${r.status}, valor ${r.dados.valor}.`);
  assert.equal(r.status, 201);
  assert.equal(r.dados.valor, 0);
});

caso({
  id: "CT-049", requisitos: "RN10",
  titulo: "Retorno com consulta realizada 31 dias antes é recusado",
  tecnica: "Análise de valor limite (um dia além do prazo) — regra 2 da tabela de decisão",
  precondicoes: "Outra ficha QA com consulta realizada hoje no médico de teste.",
  passos: ["Realizar a consulta de hoje (horário H)", "POST /api/consultas tipo RETORNO para H + 31 dias, mesmo médico"],
  esperado: "422 \"Retorno exige consulta realizada com o mesmo médico nos últimos 30 dias\".",
}, async ev => {
  const joana = await ev.como("joana");
  const p = await novaFicha();
  const feita = await consultaRealizadaHoje(p._id, 3);
  const quando = new Date(new Date(feita.inicio).getTime() + 31 * DIA);
  const r = await joana.post("/consultas", { pacienteId: p._id, medicoId: feita.medico._id || feita.medico, inicio: quando.toISOString(), tipo: "RETORNO" });
  ev.obtido(`Consulta realizada em ${hhmm(feita.inicio)}. Retorno em ${hhmm(quando)}: ${r.status} "${r.dados.erro || ""}".`);
  assert.equal(r.status, 422);
});

caso({
  id: "CT-050", requisitos: "RNF06, RN07",
  titulo: "Pedidos simultâneos para o mesmo horário não geram consultas duplicadas",
  tecnica: "Suposição de erro (duplo clique / requisições simultâneas)",
  precondicoes: "Logado como joana.lima; ficha QA; horário livre da Dra. Helena.",
  passos: [
    "Enviar ao mesmo tempo 5 POST /api/consultas iguais (mesma ficha, médico e horário)",
    "Listar as consultas da ficha naquele horário",
  ],
  esperado: "Uma resposta 201 e as demais 409; apenas uma consulta ativa no horário.",
}, async ev => {
  const joana = await ev.como("joana");
  const p = await novaFicha();
  const corpo = { pacienteId: p._id, medicoId: await idDe("helena"), inicio: emHorario(diaUtil(8), "14:00").toISOString() };
  const respostas = await Promise.all(Array.from({ length: 5 }, () => joana.post("/consultas", corpo)));
  const lista = await joana.get(`/consultas?pacienteId=${p._id}`);
  const ativas = lista.dados.filter(c => ativa(c) && c.inicio === corpo.inicio);
  ev.obtido(`Códigos: ${respostas.map(r => r.status).join(", ")}. Consultas ativas criadas no horário: ${ativas.length}.`);
  assert.equal(respostas.filter(r => r.status === 201).length, 1, "só um 201");
  assert.equal(ativas.length, 1, "só uma consulta");
});
