// Seção 1.3.1 (perfis e permissões) e RNF02: a matriz de permissões executada direto na API.
// Cada caso de teste é uma linha da matriz, verificada com o token dos quatro perfis.
import assert from "node:assert/strict";
import { caso } from "./apoio/evidencia.mjs";
import {
  DIA, MINUTO, RODADA, horarioLivreQA, medicoQA, novaFicha, novoPacienteComConta, agendarPelaRecepcao,
  confirmar, idDe, fichaDe, gerarCpf, hojeZero, isoData,
} from "./apoio/massa.mjs";

// Últimas 4 semanas encerradas no último domingo (mesmo período usado nos relatórios).
function periodo() {
  let fim = new Date(hojeZero().getTime() - DIA);
  while (fim.getDay() !== 0) fim = new Date(fim.getTime() - DIA);
  return `inicio=${isoData(new Date(fim.getTime() - 27 * DIA))}&fim=${isoData(fim)}`;
}

// Executa as verificações de uma linha e registra "perfil — ação: obtido (esperado)".
async function verificarLinha(ev, verificacoes) {
  const res = [];
  for (const [perfil, acao, fn, esperado, descricao] of verificacoes) {
    const r = await fn();
    const ok = typeof esperado === "function" ? esperado(r) : r.status === esperado;
    res.push({ perfil, acao, status: r.status, ok, esperado: descricao || String(esperado) });
  }
  ev.obtido(res.map(x => `${x.perfil} — ${x.acao}: ${x.status}${x.ok ? "" : ` (esperado ${x.esperado})`}`).join("; ") + ".");
  const erradas = res.filter(x => !x.ok);
  assert.equal(erradas.length, 0, `${erradas.length} combinação(ões) fora da matriz: ${erradas.map(x => `${x.perfil}/${x.acao}`).join(", ")}`);
}

const perfis = async ev => ({
  admin: await ev.como("admin"), sec: await ev.como("joana"), med: await ev.como("helena"), pac: await ev.como("ana"),
});

let seq = 0;
const emailQA = () => `qa.matriz.${RODADA}${++seq}@teste.dev`;
const novaSecretaria = () => ({ nome: "QA Secretária Matriz", email: emailQA(), senha: "QaTeste@2026", perfil: "SECRETARIA" });
const fichaQA = () => ({ nome: `QA Ficha Matriz ${RODADA}${++seq}`, cpf: gerarCpf(), dataNascimento: "1980-01-01", telefone: "(83) 99999-0002" });

async function consultaRealizadaDaAna(ana) {
  return (await ana.get("/consultas")).dados.find(c => c.motivo === "Dor de cabeça frequente" && c.status === "REALIZADA");
}
async function consultaDoRicardo(admin) {
  return (await admin.get(`/consultas?medicoId=${await idDe("ricardo")}&status=REALIZADA`)).dados[0];
}

caso({
  id: "CT-099", requisitos: "Permissões (linha 1), RN01",
  titulo: "Matriz, linha 1 — criar contas de acesso: só o administrador",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Tokens dos quatro perfis (admin, joana.lima, helena.costa, ana.souza); ficha QA sem conta.",
  passos: ["POST /api/usuarios com cada perfil (secretária QA; para a secretária, também uma conta de paciente vinculada a uma ficha QA)"],
  esperado: "Administrador: 201. Secretária, médico e paciente: 403 em todas as tentativas.",
}, async ev => {
  const { admin, sec, med, pac } = await perfis(ev);
  const ficha = await novaFicha();
  await verificarLinha(ev, [
    ["Administrador", "criar secretária", () => admin.post("/usuarios", novaSecretaria()), 201],
    ["Secretária", "criar secretária", () => sec.post("/usuarios", novaSecretaria()), 403],
    ["Secretária", "criar conta de paciente", () => sec.post("/usuarios", { nome: ficha.nome, email: emailQA(), senha: "QaTeste@2026", perfil: "PACIENTE", pacienteId: ficha._id }), 403],
    ["Médico", "criar secretária", () => med.post("/usuarios", novaSecretaria()), 403],
    ["Paciente", "criar secretária", () => pac.post("/usuarios", novaSecretaria()), 403],
  ]);
});

caso({
  id: "CT-100", requisitos: "Permissões (linha 2), RF02",
  titulo: "Matriz, linha 2 — editar, ativar/desativar contas e redefinir senha: só o administrador",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Tokens dos quatro perfis; secretária QA criada pelo administrador.",
  passos: ["PUT /api/usuarios/{id}, PATCH /api/usuarios/{id}/ativo e POST /api/usuarios/{id}/senha com cada perfil"],
  esperado: "Administrador: 200, 200 e 204. Demais perfis: 403 nas três ações.",
}, async ev => {
  const { admin, sec, med, pac } = await perfis(ev);
  const alvo = (await admin.post("/usuarios", novaSecretaria())).dados;
  const acoes = c => [
    ["editar", () => c.put(`/usuarios/${alvo._id}`, { telefone: "(83) 98888-0000" })],
    ["desativar", () => c.patch(`/usuarios/${alvo._id}/ativo`, { ativo: false })],
    ["redefinir senha", () => c.post(`/usuarios/${alvo._id}/senha`, { novaSenha: "Redefinida2026" })],
  ];
  const linhas = [];
  for (const [nome, c, esperados] of [["Secretária", sec, [403, 403, 403]], ["Médico", med, [403, 403, 403]], ["Paciente", pac, [403, 403, 403]], ["Administrador", admin, [200, 200, 204]]]) {
    acoes(c).forEach(([acao, fn], i) => linhas.push([nome, acao, fn, esperados[i]]));
  }
  await verificarLinha(ev, linhas);
});

caso({
  id: "CT-101", requisitos: "Permissões (linha 3), RF03",
  titulo: "Matriz, linha 3 — cadastrar e editar fichas: administrador e secretária",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Tokens dos quatro perfis.",
  passos: ["POST /api/pacientes e PUT /api/pacientes/{ficha QA} com cada perfil"],
  esperado: "Administrador e secretária: 201 e 200. Médico e paciente: 403.",
}, async ev => {
  const { admin, sec, med, pac } = await perfis(ev);
  const ficha = await novaFicha();
  const corpo = fichaQA;
  await verificarLinha(ev, [
    ["Administrador", "cadastrar", () => admin.post("/pacientes", corpo()), 201],
    ["Administrador", "editar", () => admin.put(`/pacientes/${ficha._id}`, { telefone: "(83) 97777-0001" }), 200],
    ["Secretária", "cadastrar", () => sec.post("/pacientes", corpo()), 201],
    ["Secretária", "editar", () => sec.put(`/pacientes/${ficha._id}`, { telefone: "(83) 97777-0002" }), 200],
    ["Médico", "cadastrar", () => med.post("/pacientes", corpo()), 403],
    ["Médico", "editar", () => med.put(`/pacientes/${ficha._id}`, { telefone: "(83) 97777-0003" }), 403],
    ["Paciente", "cadastrar", () => pac.post("/pacientes", corpo()), 403],
    ["Paciente", "editar", () => pac.put(`/pacientes/${ficha._id}`, { telefone: "(83) 97777-0004" }), 403],
  ]);
});

caso({
  id: "CT-102", requisitos: "Permissões (linha 4), RNF02",
  titulo: "Matriz, linha 4 — ver fichas: todas (admin e secretária), dos seus pacientes (médico), a própria (paciente)",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Tokens: admin, joana.lima, marina.duarte (pediatra, só atende crianças) e ana.souza.",
  passos: [
    "GET /api/pacientes com cada perfil",
    "Dra. Marina: GET /api/pacientes/{Ana} (nunca foi paciente dela)",
    "Ana: GET /api/pacientes/eu e GET /api/pacientes/{Carlos}",
  ],
  esperado: "Admin e secretária: lista completa. Dra. Marina: só pacientes com consulta com ela; ficha da Ana: 403. Ana: listagem 403, a própria ficha 200, ficha de outro 403.",
}, async ev => {
  const { admin, sec, pac } = await perfis(ev);
  const marina = await ev.como("marina");
  const ana = await fichaDe("Ana Beatriz"), carlos = await fichaDe("Carlos Eduardo");
  const total = (await admin.get("/pacientes")).dados.length;
  const daMarina = (await admin.get(`/consultas?medicoId=${await idDe("marina")}`)).dados.map(c => c.paciente._id);
  await verificarLinha(ev, [
    ["Administrador", "listar fichas", () => admin.get("/pacientes"), r => r.status === 200 && r.dados.length === total, `200 com ${total} fichas`],
    ["Secretária", "listar fichas", () => sec.get("/pacientes"), r => r.status === 200 && r.dados.length === total, `200 com ${total} fichas`],
    ["Médico", "listar fichas", () => marina.get("/pacientes"), r => r.status === 200 && r.dados.every(p => daMarina.includes(p._id)), "200 só com pacientes da médica"],
    ["Médico", "ver ficha de quem não é seu paciente", () => marina.get(`/pacientes/${ana._id}`), 403],
    ["Paciente", "listar fichas", () => pac.get("/pacientes"), 403],
    ["Paciente", "ver a própria ficha", () => pac.get("/pacientes/eu"), r => r.status === 200 && r.dados._id === ana._id, "200 com a própria ficha"],
    ["Paciente", "ver ficha de outro", () => pac.get(`/pacientes/${carlos._id}`), 403],
  ]);
});

caso({
  id: "CT-103", requisitos: "Permissões (linha 5), RNF02",
  titulo: "Matriz, linha 5 — ver consultas: todas (admin e secretária), só as próprias (médico e paciente)",
  tecnica: "Tabela de decisão (ação × perfil), com parâmetros de filtro manipulados",
  precondicoes: "Tokens dos quatro perfis; Carlos Eduardo Lima com consultas.",
  passos: [
    "GET /api/consultas com cada perfil",
    "Dra. Helena: GET /api/consultas?medicoId={Ricardo} e GET /api/consultas/{consulta do Ricardo}",
    "Ana: GET /api/consultas?pacienteId={Carlos}, GET /api/consultas?pacienteId[$ne]=000000000000000000000000 e GET /api/consultas/{consulta do Carlos}",
  ],
  esperado: "Médico e paciente só recebem as próprias consultas, mesmo trocando o filtro; detalhe de consulta alheia: 403.",
}, async ev => {
  const { admin, sec, med, pac } = await perfis(ev);
  const helenaId = await idDe("helena");
  const ana = await fichaDe("Ana Beatriz"), carlos = await fichaDe("Carlos Eduardo");
  const doRicardo = await consultaDoRicardo(admin);
  const doCarlos = (await admin.get(`/consultas?pacienteId=${carlos._id}`)).dados[0];
  const total = (await admin.get("/consultas")).dados.length;
  const ricardoId = await idDe("ricardo");
  await verificarLinha(ev, [
    ["Administrador", "listar todas", () => admin.get("/consultas"), r => r.status === 200 && r.dados.length === total, "200 com todas"],
    ["Secretária", "listar todas", () => sec.get("/consultas"), r => r.status === 200 && r.dados.length === total, "200 com todas"],
    ["Médico", "listar", () => med.get("/consultas"), r => r.status === 200 && r.dados.every(c => c.medico._id === helenaId), "só as próprias"],
    ["Médico", "listar com medicoId de outro", () => med.get(`/consultas?medicoId=${ricardoId}`), r => r.status === 200 && r.dados.every(c => c.medico._id === helenaId), "só as próprias"],
    ["Médico", "detalhe de consulta de outro médico", () => med.get(`/consultas/${doRicardo._id}`), 403],
    ["Paciente", "listar", () => pac.get("/consultas"), r => r.status === 200 && r.dados.every(c => c.paciente._id === ana._id), "só as próprias"],
    ["Paciente", "listar com pacienteId de outro", () => pac.get(`/consultas?pacienteId=${carlos._id}`), r => r.status === 403 || (r.status === 200 && r.dados.every(c => c.paciente._id === ana._id)), "403 ou só as próprias"],
    ["Paciente", "listar com filtro manipulado pacienteId[$ne]", () => pac.get("/consultas?pacienteId[$ne]=000000000000000000000000"),
      r => [400, 403].includes(r.status) || (r.status === 200 && r.dados.every(c => c.paciente._id === ana._id)), "400/403 ou só as próprias"],
    ["Paciente", "detalhe de consulta de outro paciente", () => pac.get(`/consultas/${doCarlos._id}`), 403],
  ]);
});

caso({
  id: "CT-104", requisitos: "Permissões (linha 6), RF05, RF06",
  titulo: "Matriz, linha 6 — agendar: admin e secretária para qualquer paciente, paciente só para si, médico não",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Médico de teste; fichas QA; paciente QA com conta.",
  passos: ["POST /api/consultas com cada perfil; o paciente envia no corpo o pacienteId de outra pessoa"],
  esperado: "Admin e secretária: 201. Médico: 403. Paciente: 201, mas a consulta fica no nome dele, nunca no do outro.",
}, async ev => {
  const { admin, sec, med } = await perfis(ev);
  const { medico } = await medicoQA();
  const [f1, f2] = [await novaFicha(), await novaFicha()];
  const { ficha: propria, conta } = await novoPacienteComConta();
  const pac = await ev.como(conta);
  const quando = async d => (await horarioLivreQA(Date.now() + d * DIA)).toISOString();
  await verificarLinha(ev, [
    ["Administrador", "agendar para ficha QA", async () => admin.post("/consultas", { pacienteId: f1._id, medicoId: medico._id, inicio: await quando(5) }), 201],
    ["Secretária", "agendar para ficha QA", async () => sec.post("/consultas", { pacienteId: f2._id, medicoId: medico._id, inicio: await quando(5.01) }), 201],
    ["Médico", "agendar", async () => med.post("/consultas", { pacienteId: f1._id, medicoId: medico._id, inicio: await quando(5.02) }), 403],
    ["Paciente", "agendar informando outro paciente", async () => pac.post("/consultas", { pacienteId: f2._id, medicoId: medico._id, inicio: await quando(5.03) }),
      r => r.status === 201 && r.dados.paciente._id === propria._id, "201 em nome do próprio paciente"],
  ]);
});

caso({
  id: "CT-105", requisitos: "Permissões (linha 7), RF07",
  titulo: "Matriz, linha 7 — confirmar consulta e registrar falta: admin e secretária",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Consultas agendadas no médico de teste para pacientes QA (um deles com conta).",
  passos: ["PATCH /api/consultas/{id}/confirmar e /falta com cada perfil"],
  esperado: "Administrador e secretária: 200 ao confirmar. Médico (inclusive o da consulta) e paciente (inclusive o dono): 403 ao confirmar e ao registrar falta.",
}, async ev => {
  const { admin, sec } = await perfis(ev);
  const { medico, conta: contaMedico } = await medicoQA();
  const med = await ev.como(contaMedico);
  const { ficha, conta } = await novoPacienteComConta();
  const pac = await ev.como(conta);
  const ag = async d => agendarPelaRecepcao(ficha._id, medico._id, await horarioLivreQA(Date.now() + d * DIA));
  const [a, b, c] = [await ag(6), await ag(6.01), await ag(6.02)];
  await verificarLinha(ev, [
    ["Médico da consulta", "confirmar", () => med.patch(`/consultas/${c._id}/confirmar`), 403],
    ["Médico da consulta", "registrar falta", () => med.patch(`/consultas/${c._id}/falta`), 403],
    ["Paciente dono", "confirmar", () => pac.patch(`/consultas/${c._id}/confirmar`), 403],
    ["Paciente dono", "registrar falta", () => pac.patch(`/consultas/${c._id}/falta`), 403],
    ["Administrador", "confirmar", () => admin.patch(`/consultas/${a._id}/confirmar`), 200],
    ["Secretária", "confirmar", () => sec.patch(`/consultas/${b._id}/confirmar`), 200],
  ]);
});

caso({
  id: "CT-106", requisitos: "Permissões (linha 8), RF07, RN12",
  titulo: "Matriz, linha 8 — cancelar: admin e secretária; paciente só as próprias; médico não",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Consultas no médico de teste daqui a 7 dias; dois pacientes QA com conta.",
  passos: ["PATCH /api/consultas/{id}/cancelar com cada perfil, com motivo"],
  esperado: "Administrador, secretária e paciente dono: 200. Médico da consulta: 403. Paciente que não é o dono: 403.",
}, async ev => {
  const { admin, sec } = await perfis(ev);
  const { medico, conta: contaMedico } = await medicoQA();
  const med = await ev.como(contaMedico);
  const p1 = await novoPacienteComConta(), p2 = await novoPacienteComConta();
  const dono = await ev.como(p1.conta), outro = await ev.como(p2.conta);
  const ag = async d => agendarPelaRecepcao(p1.ficha._id, medico._id, await horarioLivreQA(Date.now() + d * DIA));
  const [a, b, c] = [await ag(7), await ag(7.01), await ag(7.02)];
  const motivo = { motivo: "Teste da matriz de permissões" };
  await verificarLinha(ev, [
    ["Médico da consulta", "cancelar", () => med.patch(`/consultas/${c._id}/cancelar`, motivo), 403],
    ["Paciente que não é o dono", "cancelar", () => outro.patch(`/consultas/${c._id}/cancelar`, motivo), 403],
    ["Paciente dono", "cancelar", () => dono.patch(`/consultas/${c._id}/cancelar`, motivo), 200],
    ["Administrador", "cancelar", () => admin.patch(`/consultas/${a._id}/cancelar`, motivo), 200],
    ["Secretária", "cancelar", () => sec.patch(`/consultas/${b._id}/cancelar`, motivo), 200],
  ]);
});

caso({
  id: "CT-107", requisitos: "Permissões (linha 9), RN13, RF08",
  titulo: "Matriz, linha 9 — iniciar, registrar prontuário e finalizar: só o médico da consulta",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Consulta de hoje confirmada no médico de teste, de paciente QA com conta; Dra. Helena como outro médico.",
  passos: ["PATCH /iniciar, PUT /prontuario e PATCH /finalizar com admin, secretária, paciente dono, outro médico e o médico da consulta"],
  esperado: "Admin, secretária, paciente e outro médico: 403 em todas as ações. Médico da consulta: 200 nas três.",
}, async ev => {
  const { admin, sec, med: helena } = await perfis(ev);
  const { medico, conta: contaMedico } = await medicoQA();
  const proprio = await ev.como(contaMedico);
  const { ficha, conta } = await novoPacienteComConta();
  const pac = await ev.como(conta);
  const c = await agendarPelaRecepcao(ficha._id, medico._id, await horarioLivreQA(Date.now() + 9 * MINUTO));
  await confirmar(c._id);
  const pront = { diagnostico: "Registro de teste da matriz", atestadoDias: 0 };
  const tentar = (nome, cli) => [
    [nome, "iniciar", () => cli.patch(`/consultas/${c._id}/iniciar`), 403],
    [nome, "prontuário", () => cli.put(`/consultas/${c._id}/prontuario`, pront), 403],
    [nome, "finalizar", () => cli.patch(`/consultas/${c._id}/finalizar`), 403],
  ];
  await verificarLinha(ev, [
    ...tentar("Administrador", admin), ...tentar("Secretária", sec), ...tentar("Paciente dono", pac),
    ["Médico da consulta", "iniciar", () => proprio.patch(`/consultas/${c._id}/iniciar`), 200],
    ...tentar("Outro médico", helena),
    ["Médico da consulta", "prontuário", () => proprio.put(`/consultas/${c._id}/prontuario`, { ...pront, diagnostico: "Faringite viral" }), 200],
    ["Médico da consulta", "finalizar", () => proprio.patch(`/consultas/${c._id}/finalizar`), 200],
  ]);
});

caso({
  id: "CT-108", requisitos: "Permissões (linha 10), RNF02",
  titulo: "Matriz, linha 10 — ver prontuário: admin, médico e paciente da consulta; secretária não",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Consulta realizada da Ana com a Dra. Helena (com prontuário); consulta realizada de outro paciente com o Dr. Ricardo.",
  passos: ["GET /api/consultas/{id} com cada perfil e verificar se a resposta traz o prontuário"],
  esperado: "Administrador, Dra. Helena e Ana: 200 com prontuário. Secretária: sem acesso ao prontuário (403 ou resposta sem o campo). Dra. Helena na consulta do Ricardo e Carlos na consulta da Ana: 403.",
}, async ev => {
  const { admin, sec, med, pac } = await perfis(ev);
  const daAna = await consultaRealizadaDaAna(pac);
  const doRicardo = await consultaDoRicardo(admin);
  const carlos = await ev.como("carlos");
  const comPront = r => r.status === 200 && !!r.dados.prontuario?.diagnostico;
  await verificarLinha(ev, [
    ["Administrador", "ver prontuário", () => admin.get(`/consultas/${daAna._id}`), comPront, "200 com prontuário"],
    ["Médico da consulta", "ver prontuário", () => med.get(`/consultas/${daAna._id}`), comPront, "200 com prontuário"],
    ["Paciente dono", "ver prontuário", () => pac.get(`/consultas/${daAna._id}`), comPront, "200 com prontuário"],
    ["Secretária", "ver prontuário", () => sec.get(`/consultas/${daAna._id}`), r => r.status === 403 || !r.dados.prontuario, "sem prontuário (403 ou campo ausente)"],
    ["Outro médico", "ver prontuário", () => med.get(`/consultas/${doRicardo._id}`), 403],
    ["Outro paciente", "ver prontuário", () => carlos.get(`/consultas/${daAna._id}`), 403],
  ]);
});

caso({
  id: "CT-109", requisitos: "Permissões (linha 11), RN14",
  titulo: "Matriz, linha 11 — baixar comprovante, receita e atestado: admin, médico e paciente da consulta; secretária não",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Consulta realizada da Ana com a Dra. Helena, com receita e atestado.",
  passos: ["GET /comprovante.pdf, /receita.pdf e /atestado.pdf com cada perfil"],
  esperado: "Administrador, Dra. Helena e Ana: 200 nos três. Secretária: 403 nos três. Dr. Ricardo e Carlos: 403.",
}, async ev => {
  const { admin, sec, med, pac } = await perfis(ev);
  const c = await consultaRealizadaDaAna(pac);
  const ricardo = await ev.como("ricardo"), carlos = await ev.como("carlos");
  const docs = ["comprovante", "receita", "atestado"];
  const linhas = [];
  for (const [nome, cli, esp] of [["Administrador", admin, 200], ["Médico da consulta", med, 200], ["Paciente dono", pac, 200], ["Secretária", sec, 403], ["Outro médico", ricardo, 403], ["Outro paciente", carlos, 403]]) {
    for (const d of docs) linhas.push([nome, d, () => cli.get(`/consultas/${c._id}/${d}.pdf`), esp]);
  }
  await verificarLinha(ev, linhas);
});

caso({
  id: "CT-110", requisitos: "Permissões (linha 12), RN16",
  titulo: "Matriz, linha 12 — relatório de consultas: todos os médicos (admin e secretária), só o próprio (médico), paciente não",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Tokens dos quatro perfis; período de 4 semanas terminando no último domingo.",
  passos: ["GET /api/relatorios/consultas e /consultas.pdf com cada perfil"],
  esperado: "Admin e secretária: 200 com mais de um médico. Médico: 200 só com ele. Paciente: 403 na tela e no PDF.",
}, async ev => {
  const { admin, sec, med, pac } = await perfis(ev);
  const q = periodo();
  const varios = r => r.status === 200 && r.dados.porMedico.length > 1;
  await verificarLinha(ev, [
    ["Administrador", "relatório", () => admin.get(`/relatorios/consultas?${q}`), varios, "200 com vários médicos"],
    ["Secretária", "relatório", () => sec.get(`/relatorios/consultas?${q}`), varios, "200 com vários médicos"],
    ["Médico", "relatório", () => med.get(`/relatorios/consultas?${q}`), r => r.status === 200 && r.dados.porMedico.every(m => m.medico === "Dra. Helena Costa"), "200 só com o próprio"],
    ["Paciente", "relatório", () => pac.get(`/relatorios/consultas?${q}`), 403],
    ["Paciente", "relatório em PDF", () => pac.get(`/relatorios/consultas.pdf?${q}`), 403],
  ]);
});

caso({
  id: "CT-111", requisitos: "Permissões (linha 13), RN17",
  titulo: "Matriz, linha 13 — relatório financeiro: só o administrador",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Tokens dos quatro perfis.",
  passos: ["GET /api/relatorios/financeiro e /financeiro.pdf com cada perfil"],
  esperado: "Administrador: 200. Secretária, médico e paciente: 403 na tela e no PDF.",
}, async ev => {
  const { admin, sec, med, pac } = await perfis(ev);
  const q = periodo();
  const linhas = [["Administrador", "financeiro", () => admin.get(`/relatorios/financeiro?${q}`), 200]];
  for (const [nome, cli] of [["Secretária", sec], ["Médico", med], ["Paciente", pac]]) {
    linhas.push([nome, "financeiro", () => cli.get(`/relatorios/financeiro?${q}`), 403]);
    linhas.push([nome, "financeiro em PDF", () => cli.get(`/relatorios/financeiro.pdf?${q}`), 403]);
  }
  await verificarLinha(ev, linhas);
});

caso({
  id: "CT-112", requisitos: "Permissões (linha 14), RF14",
  titulo: "Matriz, linha 14 — alterar o próprio nome e telefone: todos os perfis",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Tokens dos quatro perfis.",
  passos: ["GET /api/perfil e PUT /api/perfil com o mesmo nome e um telefone novo, com cada perfil"],
  esperado: "200 para os quatro perfis, com o telefone novo na resposta e sem senha.",
}, async ev => {
  const { admin, sec, med, pac } = await perfis(ev);
  const linhas = [];
  for (const [nome, cli, tel] of [["Administrador", admin, "(83) 3333-0000"], ["Secretária", sec, "(83) 98822-3001"], ["Médico", med, "(83) 98811-2001"], ["Paciente", pac, "(83) 99901-1001"]]) {
    const eu = (await cli.get("/perfil")).dados;
    linhas.push([nome, "alterar telefone", () => cli.put("/perfil", { nome: eu.nome, telefone: tel }),
      r => r.status === 200 && r.dados.telefone === tel && !("senhaHash" in r.dados), "200 com o telefone novo"]);
  }
  await verificarLinha(ev, linhas);
});

caso({
  id: "CT-113", requisitos: "Permissões (linha 15), RN06",
  titulo: "Matriz, linha 15 — alterar valor, duração, agenda e CRM do médico: só o administrador",
  tecnica: "Tabela de decisão (ação × perfil e caminho usado)",
  precondicoes: "Médico de teste (valor R$ 180,00); tokens dos quatro perfis.",
  passos: [
    "PUT /api/usuarios/{médico de teste} com valorConsulta 190 por cada perfil",
    "O próprio médico: PUT /api/perfil com valorConsulta 1",
    "Conferir o valor em GET /api/medicos e devolver o valor original",
  ],
  esperado: "Administrador: 200. Secretária, paciente e o próprio médico: 403 em /usuarios. Pelo /perfil, o médico não consegue mudar o valor (o campo é recusado ou ignorado).",
}, async ev => {
  const { admin, sec, pac } = await perfis(ev);
  const { medico, conta } = await medicoQA();
  const proprio = await ev.como(conta);
  const valorAtual = async () => (await admin.get("/medicos")).dados.find(m => m._id === medico._id).valorConsulta;
  try {
    await verificarLinha(ev, [
      ["Secretária", "alterar valor", () => sec.put(`/usuarios/${medico._id}`, { valorConsulta: 190 }), 403],
      ["Paciente", "alterar valor", () => pac.put(`/usuarios/${medico._id}`, { valorConsulta: 190 }), 403],
      ["Próprio médico", "alterar valor em /usuarios", () => proprio.put(`/usuarios/${medico._id}`, { valorConsulta: 190 }), 403],
      ["Próprio médico", "alterar valor em /perfil", async () => { const r = await proprio.put("/perfil", { valorConsulta: 1 }); r.valorDepois = await valorAtual(); return r; },
        r => r.status === 403 || r.status === 400 || r.valorDepois === 180, "valor continua R$ 180,00"],
      ["Administrador", "alterar valor", () => admin.put(`/usuarios/${medico._id}`, { valorConsulta: 190 }), r => r.status === 200 && r.dados.valorConsulta === 190, "200 com valor 190"],
    ]);
  } finally {
    const r = await admin.put(`/usuarios/${medico._id}`, { valorConsulta: 180 });
    ev.observar(`Valor do médico de teste devolvido para R$ 180,00 pelo administrador (${r.status}).`);
  }
});

caso({
  id: "CT-114", requisitos: "Permissões (linha 16), RF11, RF13",
  titulo: "Matriz, linha 16 — usar notificações e assistente virtual: todos os perfis",
  tecnica: "Tabela de decisão (ação × perfil)",
  precondicoes: "Tokens dos quatro perfis.",
  passos: ["GET /api/notificacoes, GET /api/notificacoes/contagem e POST /api/chat com cada perfil"],
  esperado: "200, 200 e 201 para os quatro perfis.",
}, async ev => {
  const { admin, sec, med, pac } = await perfis(ev);
  const linhas = [];
  for (const [nome, cli] of [["Administrador", admin], ["Secretária", sec], ["Médico", med], ["Paciente", pac]]) {
    linhas.push([nome, "notificações", () => cli.get("/notificacoes"), 200]);
    linhas.push([nome, "contador", () => cli.get("/notificacoes/contagem"), 200]);
    linhas.push([nome, "assistente", () => cli.post("/chat", { mensagem: "Quais os horários da clínica?" }), 201]);
  }
  await verificarLinha(ev, linhas);
});
