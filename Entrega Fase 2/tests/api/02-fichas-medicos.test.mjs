// RF03, RF04, RN05 e RN06: fichas de pacientes, médicos e horários livres.
import assert from "node:assert/strict";
import { caso } from "./apoio/evidencia.mjs";
import { RODADA, DIA, isoData, fichaDe, idDe, novaFicha, consultasDoDia, emHorario, gerarCpf } from "./apoio/massa.mjs";

let seq = 0;
const nomeQA = () => `QA Paciente Ficha ${RODADA}${++seq}`;
const ficha = (extra = {}) => ({ nome: nomeQA(), cpf: gerarCpf(), dataNascimento: "1990-05-10", telefone: "(83) 99999-0001", ...extra });

caso({
  id: "CT-015", requisitos: "RN05, RF03",
  titulo: "Ficha com CPF válido e ainda não cadastrado é criada",
  tecnica: "Partição de equivalência (classe válida)",
  precondicoes: "Dados iniciais restaurados; logado como joana.lima (secretária).",
  passos: [
    "POST /api/pacientes com nome QA, CPF 123.456.789-09, nascimento 10/05/1990 e telefone (83) 99999-0001, sem informar convênio",
  ],
  esperado: "201 com a ficha criada, CPF no formato 123.456.789-09 e convênio \"Particular\" (padrão).",
}, async ev => {
  const joana = await ev.como("joana");
  const r = await joana.post("/pacientes", ficha({ cpf: "123.456.789-09" }));
  ev.obtido(`${r.status}; CPF gravado ${r.dados.cpf}; convênio "${r.dados.convenio}".`);
  assert.equal(r.status, 201);
  assert.equal(r.dados.cpf, "123.456.789-09");
  assert.equal(r.dados.convenio, "Particular");
});

caso({
  id: "CT-016", requisitos: "RN05, RNF01",
  titulo: "CPF com dígitos verificadores errados é recusado",
  tecnica: "Partição de equivalência (classe inválida: dígito verificador)",
  precondicoes: "Logado como joana.lima (secretária).",
  passos: ["POST /api/pacientes com os mesmos dados válidos, trocando o CPF por 123.456.789-00"],
  esperado: "400 com mensagem sobre CPF inválido; nenhuma ficha criada.",
}, async ev => {
  const joana = await ev.como("joana");
  const r = await joana.post("/pacientes", ficha({ cpf: "123.456.789-00" }));
  ev.obtido(r.status === 201 ? `201: ficha criada com o CPF ${r.dados.cpf}.` : `${r.status} ${JSON.stringify(r.dados)}.`);
  assert.equal(r.status, 400, `esperado 400, recebido ${r.status}`);
});

caso({
  id: "CT-017", requisitos: "RN05, RNF01",
  titulo: "CPF já usado por outro paciente é recusado",
  tecnica: "Partição de equivalência (classe inválida: CPF repetido)",
  precondicoes: "Logado como joana.lima; ficha de Ana Beatriz Souza existente.",
  passos: ["Ler o CPF da ficha de Ana Beatriz Souza", "POST /api/pacientes com nome QA e o mesmo CPF da Ana"],
  esperado: "409 (conflito) informando que o CPF já está cadastrado; nenhuma ficha nova.",
}, async ev => {
  const joana = await ev.como("joana");
  const ana = await fichaDe("Ana Beatriz");
  const r = await joana.post("/pacientes", ficha({ cpf: ana.cpf }));
  ev.obtido(r.status === 201 ? `201: segunda ficha criada com o CPF ${r.dados.cpf}, o mesmo de ${ana.nome}.` : `${r.status} "${r.dados.erro}".`);
  assert.equal(r.status, 409, `esperado 409, recebido ${r.status}`);
});

caso({
  id: "CT-018", requisitos: "RN05, RNF01",
  titulo: "CPF com letras ou vazio é recusado",
  tecnica: "Partição de equivalência (classes inválidas: formato e vazio)",
  precondicoes: "Logado como joana.lima.",
  passos: ["POST /api/pacientes com CPF 123.ABC.789-0", "POST /api/pacientes com CPF vazio"],
  esperado: "400 nos dois casos, com a mensagem \"cpf: CPF inválido\".",
}, async ev => {
  const joana = await ev.como("joana");
  const letras = await joana.post("/pacientes", ficha({ cpf: "123.ABC.789-0" }));
  const vazio = await joana.post("/pacientes", ficha({ cpf: "" }));
  ev.obtido(`Com letras: ${letras.status} (${(letras.dados.detalhes || []).join("; ")}). Vazio: ${vazio.status} (${(vazio.dados.detalhes || []).join("; ")}).`);
  assert.equal(letras.status, 400);
  assert.equal(vazio.status, 400);
});

caso({
  id: "CT-019", requisitos: "RN05",
  titulo: "Nome do paciente com 2 ou 121 caracteres é recusado",
  tecnica: "Análise de valor limite (fora da faixa de 3 a 120)",
  precondicoes: "Logado como joana.lima.",
  passos: ["POST /api/pacientes com nome \"Lu\" (2 caracteres)", "POST /api/pacientes com nome de 121 caracteres"],
  esperado: "400 nos dois casos, com a mensagem \"nome: de 3 a 120 caracteres\".",
}, async ev => {
  const joana = await ev.como("joana");
  const dois = await joana.post("/pacientes", ficha({ nome: "Lu" }));
  const cento21 = await joana.post("/pacientes", ficha({ nome: "QA " + "x".repeat(118) }));
  ev.obtido(`2 caracteres: ${dois.status}. 121 caracteres: ${cento21.status}.`);
  assert.equal(dois.status, 400);
  assert.equal(cento21.status, 400);
});

caso({
  id: "CT-020", requisitos: "RN05",
  titulo: "Nome do paciente com 3 ou 120 caracteres é aceito",
  tecnica: "Análise de valor limite (nos limites 3 e 120)",
  precondicoes: "Logado como joana.lima.",
  passos: ["POST /api/pacientes com nome \"Bia\" (3 caracteres)", "POST /api/pacientes com nome de 120 caracteres"],
  esperado: "201 nos dois casos.",
}, async ev => {
  const joana = await ev.como("joana");
  const tres = await joana.post("/pacientes", ficha({ nome: "Bia" }));
  const cento20 = await joana.post("/pacientes", ficha({ nome: "QA " + "y".repeat(117) }));
  ev.obtido(`3 caracteres: ${tres.status}. 120 caracteres: ${cento20.status}.`);
  assert.equal(tres.status, 201);
  assert.equal(cento20.status, 201);
});

caso({
  id: "CT-021", requisitos: "RN05",
  titulo: "Data de nascimento de hoje é aceita e a de amanhã é recusada",
  tecnica: "Análise de valor limite (data não posterior a hoje)",
  precondicoes: "Logado como joana.lima; datas calculadas no momento do teste.",
  passos: ["POST /api/pacientes com data de nascimento igual a hoje", "POST /api/pacientes com data de nascimento igual a amanhã"],
  esperado: "Hoje: 201. Amanhã: 400 com mensagem sobre a data de nascimento.",
}, async ev => {
  const joana = await ev.como("joana");
  const hoje = isoData(new Date());
  const amanha = isoData(new Date(Date.now() + DIA));
  const r1 = await joana.post("/pacientes", ficha({ dataNascimento: hoje }));
  const r2 = await joana.post("/pacientes", ficha({ dataNascimento: amanha }));
  ev.obtido(`Nascimento ${hoje}: ${r1.status}. Nascimento ${amanha}: ${r2.status}${r2.status === 201 ? " (ficha criada com data futura)" : ""}.`);
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 400, `amanhã: esperado 400, recebido ${r2.status}`);
});

caso({
  id: "CT-022", requisitos: "RN05",
  titulo: "Telefone fora do formato (83) 99999-9999 é recusado",
  tecnica: "Partição de equivalência (telefone inválido)",
  precondicoes: "Logado como joana.lima.",
  passos: ["POST /api/pacientes com telefone 123", "POST /api/pacientes com telefone (83) 9999"],
  esperado: "400 nos dois casos, com a mensagem \"telefone: formato (83) 99999-9999\".",
}, async ev => {
  const joana = await ev.como("joana");
  const a = await joana.post("/pacientes", ficha({ telefone: "123" }));
  const b = await joana.post("/pacientes", ficha({ telefone: "(83) 9999" }));
  ev.obtido(`"123": ${a.status}. "(83) 9999": ${b.status}.`);
  assert.equal(a.status, 400);
  assert.equal(b.status, 400);
});

caso({
  id: "CT-023", requisitos: "RF03",
  titulo: "Recepção busca ficha por parte do nome e por CPF e edita o telefone",
  tecnica: "Partição de equivalência (busca por nome, por CPF formatado e por CPF só com dígitos)",
  precondicoes: "Logado como joana.lima; ficha QA criada no teste.",
  passos: [
    "GET /api/pacientes?busca=souza",
    "GET /api/pacientes?busca=<CPF da Ana como está na ficha, com pontos e hífen>",
    "GET /api/pacientes?busca=<CPF da Ana só com os 11 dígitos>",
    "PUT /api/pacientes/{ficha QA} com telefone (83) 98888-7777",
  ],
  esperado: "As três buscas trazem Ana Beatriz Souza; a edição responde 200 com o telefone novo.",
}, async ev => {
  const joana = await ev.como("joana");
  const ana = await fichaDe("Ana Beatriz");
  const porNome = await joana.get("/pacientes?busca=souza");
  const porCpf = await joana.get(`/pacientes?busca=${encodeURIComponent(ana.cpf)}`);
  const porDigitos = await joana.get(`/pacientes?busca=${ana.cpf.replace(/\D/g, "")}`);
  const qa = await novaFicha();
  const edicao = await joana.put(`/pacientes/${qa._id}`, { telefone: "(83) 98888-7777" });
  const achou = l => (l.dados.some(p => p._id === ana._id) ? "encontrou a Ana" : `não encontrou a Ana (${l.dados.length} resultados)`);
  ev.obtido(`Busca "souza": ${achou(porNome)}. Busca "${ana.cpf}": ${achou(porCpf)}. Busca "${ana.cpf.replace(/\D/g, "")}": ${achou(porDigitos)}. Edição: ${edicao.status}, telefone ${edicao.dados.telefone}.`);
  assert.equal(edicao.status, 200);
  assert.equal(edicao.dados.telefone, "(83) 98888-7777");
  assert.ok(porNome.dados.some(p => p._id === ana._id), "busca por nome");
  assert.ok(porCpf.dados.some(p => p._id === ana._id), "busca por CPF formatado");
  assert.ok(porDigitos.dados.some(p => p._id === ana._id), "busca por CPF só com dígitos");
});

caso({
  id: "CT-024", requisitos: "RF04, RN07",
  titulo: "Lista de médicos ativos e horários livres de uma data",
  tecnica: "Partição de equivalência (data com horários ocupados)",
  precondicoes: "Logado como ana.souza; Ana tem consulta futura com a Dra. Helena Costa.",
  passos: [
    "GET /api/medicos",
    "Pegar a data da próxima consulta da Ana com a Dra. Helena",
    "GET /api/medicos/{Helena}/horarios?data=<essa data>",
    "Comparar com os blocos 08:00–12:00 e 14:00–18:00 de 30 minutos, menos as consultas ativas do dia",
  ],
  esperado: "200; lista com Dra. Helena Costa, Dr. Ricardo Alves e Dra. Marina Duarte, sem senha; horários de 30 em 30 minutos dentro dos blocos, sem o horário já ocupado pela Ana.",
}, async ev => {
  const ana = await ev.como("ana");
  const medicos = await ana.get("/medicos");
  const nomes = medicos.dados.map(m => m.nome);
  const helenaId = await idDe("helena");
  const minhas = await ana.get("/consultas");
  const comHelena = minhas.dados.find(c => c.medico._id === helenaId && new Date(c.inicio) > new Date() && ["AGENDADA", "CONFIRMADA"].includes(c.status));
  const dia = new Date(comHelena.inicio);
  const r = await ana.get(`/medicos/${helenaId}/horarios?data=${isoData(dia)}`);
  const ativas = (await consultasDoDia(helenaId, dia)).filter(c => ["AGENDADA", "CONFIRMADA", "EM_ATENDIMENTO"].includes(c.status));
  const esperados = [];
  for (const [ini, fim] of [["08:00", "12:00"], ["14:00", "18:00"]]) {
    for (let t = emHorario(dia, ini).getTime(); t + 30 * 60000 <= emHorario(dia, fim).getTime(); t += 30 * 60000) {
      const ocupado = ativas.some(c => new Date(c.inicio).getTime() < t + 30 * 60000 && new Date(c.fim).getTime() > t);
      if (!ocupado && t > Date.now()) esperados.push(new Date(t).toISOString());
    }
  }
  ev.obtido(`Médicos: ${nomes.join(", ")}. Horários livres em ${isoData(dia)}: ${r.dados.horarios.length} (esperados ${esperados.length}); o horário da Ana (${new Date(comHelena.inicio).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}) ${r.dados.horarios.includes(new Date(comHelena.inicio).toISOString()) ? "aparece" : "não aparece"} como livre.`);
  for (const n of ["Dra. Helena Costa", "Dr. Ricardo Alves", "Dra. Marina Duarte"]) assert.ok(nomes.includes(n), n);
  assert.ok(medicos.dados.every(m => !("senhaHash" in m)));
  assert.equal(r.status, 200);
  assert.deepEqual(r.dados.horarios, esperados);
});

caso({
  id: "CT-025", requisitos: "RF04, RNF01",
  titulo: "Horários livres com data em formato errado ou médico inexistente",
  tecnica: "Suposição de erro (parâmetros malformados)",
  precondicoes: "Logado como ana.souza.",
  passos: [
    "GET /api/medicos/{Helena}/horarios?data=14-12-2026",
    "GET /api/medicos/abc/horarios?data=<amanhã>",
    "GET /api/medicos/000000000000000000000000/horarios?data=<amanhã>",
  ],
  esperado: "Data errada: 400 \"Informe data=AAAA-MM-DD\". Identificador malformado e médico inexistente: 404 \"Médico não encontrado\".",
}, async ev => {
  const ana = await ev.como("ana");
  const helenaId = await idDe("helena");
  const amanha = isoData(new Date(Date.now() + DIA));
  const a = await ana.get(`/medicos/${helenaId}/horarios?data=14-12-2026`);
  const b = await ana.get(`/medicos/abc/horarios?data=${amanha}`);
  const c = await ana.get(`/medicos/000000000000000000000000/horarios?data=${amanha}`);
  ev.obtido(`Data errada: ${a.status} "${a.dados.erro}". Id malformado: ${b.status}. Id inexistente: ${c.status}.`);
  assert.equal(a.status, 400);
  assert.equal(b.status, 404);
  assert.equal(c.status, 404);
});

caso({
  id: "CT-026", requisitos: "RN06, RF02",
  titulo: "Cadastro de médico valida duração, CRM e valor da consulta",
  tecnica: "Partição de equivalência (duração fora da lista, CRM fora do formato, valor ≤ 0) com valor limite em 0,01",
  precondicoes: "Logado como admin.",
  passos: [
    "POST /api/usuarios (médico) com duracaoConsulta 25",
    "POST /api/usuarios (médico) com CRM \"CRM 12345\"",
    "POST /api/usuarios (médico) com valorConsulta 0",
    "POST /api/usuarios (médico) com valorConsulta 0,01 e os demais dados válidos",
  ],
  esperado: "400 nos três primeiros, cada um com a mensagem do campo; 201 no último.",
}, async ev => {
  const admin = await ev.como("admin");
  const base = n => ({
    nome: `Dr. QA Validação ${n}`, email: `qa.medico.valida.${RODADA}${n}@teste.dev`, senha: "QaTeste@2026", perfil: "MEDICO",
    crm: "CRM/PB 12345", especialidade: "Ortopedia", valorConsulta: 150, duracaoConsulta: 30,
    agenda: [{ diaSemana: 3, inicio: "08:00", fim: "12:00" }],
  });
  const d = await admin.post("/usuarios", { ...base(1), duracaoConsulta: 25 });
  const c = await admin.post("/usuarios", { ...base(2), crm: "CRM 12345" });
  const v0 = await admin.post("/usuarios", { ...base(3), valorConsulta: 0 });
  const v1 = await admin.post("/usuarios", { ...base(4), valorConsulta: 0.01 });
  const det = r => (r.dados.detalhes || [r.dados.erro]).join("; ");
  ev.obtido(`Duração 25: ${d.status} (${det(d)}). CRM inválido: ${c.status} (${det(c)}). Valor 0: ${v0.status} (${det(v0)}). Valor 0,01: ${v1.status}.`);
  assert.equal(d.status, 400);
  assert.equal(c.status, 400);
  assert.equal(v0.status, 400);
  assert.equal(v1.status, 201);
});
