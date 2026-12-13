// Massa de teste: datas calculadas no momento da execução e cadastros com prefixo QA.
import crypto from "node:crypto";
import { CONTAS, requisicao, sessao } from "./api.mjs";

export const MINUTO = 60 * 1000;
export const HORA = 60 * MINUTO;
export const DIA = 24 * HORA;

// Identificador da rodada, para que os cadastros QA não se repitam entre execuções.
export const RODADA = new Date().toISOString().replace(/\D/g, "").slice(4, 14);

export const isoData = d =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Data local (fuso da máquina, America/Sao_Paulo) com hora e minuto.
export function emHorario(dia, hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), h, m, 0, 0);
}

export function hojeZero() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// Próximo dia (a partir de hoje + deslocamento) cujo dia da semana está na lista (0 = domingo).
export function proximoDia(diasSemana, aPartirDe = 1) {
  let d = new Date(hojeZero().getTime() + aPartirDe * DIA);
  for (let i = 0; i < 14 && !diasSemana.includes(d.getDay()); i++) d = new Date(d.getTime() + DIA);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// Último dia (antes de hoje) cujo dia da semana está na lista.
export function diaAnterior(diasSemana) {
  let d = new Date(hojeZero().getTime() - DIA);
  for (let i = 0; i < 14 && !diasSemana.includes(d.getDay()); i++) d = new Date(d.getTime() - DIA);
  return d;
}

// Arredonda para o início do próximo minuto (consultas marcadas em minutos cheios).
export const minutoCheio = ms => Math.ceil(ms / MINUTO) * MINUTO;

export function gerarCpf() {
  const d = Array.from({ length: 9 }, () => crypto.randomInt(0, 10));
  const dv = n => {
    const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  d.push(dv(9));
  d.push(dv(10));
  const s = d.join("");
  return `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}`;
}

let contador = 0;
const sufixo = () => `${RODADA}${String(++contador).padStart(2, "0")}`;

async function como(conta) {
  return (await sessao(conta)).token;
}

async function exigir(r, esperado, contexto) {
  if (r.status !== esperado) throw new Error(`${contexto}: esperado ${esperado}, recebido ${r.status} ${JSON.stringify(r.dados)}`);
  return r.dados;
}

// Ficha de paciente QA criada pela recepção.
export async function novaFicha(extra = {}) {
  const r = await requisicao("POST", "/pacientes", {
    token: await como("joana"),
    corpo: {
      nome: `QA Paciente ${sufixo()}`, cpf: gerarCpf(), dataNascimento: "1992-04-15",
      telefone: "(83) 99876-5432", sexo: "F", ...extra,
    },
  });
  return exigir(r, 201, "Criar ficha QA");
}

// Ficha + conta de acesso de paciente (criada pelo administrador). Devolve { ficha, conta, usuario }.
export async function novoPacienteComConta(extra = {}) {
  const ficha = await novaFicha(extra);
  const email = `qa.paciente.${sufixo()}@teste.dev`;
  const senha = "QaTeste@2026";
  const r = await requisicao("POST", "/usuarios", {
    token: await como("admin"),
    corpo: { nome: ficha.nome, email, senha, perfil: "PACIENTE", pacienteId: ficha._id },
  });
  const usuario = await exigir(r, 201, "Criar conta QA de paciente");
  return { ficha, conta: [email, senha, "PACIENTE"], usuario };
}

// Médico de teste com agenda em todos os dias (00:00 às 23:59), para os casos que dependem
// do horário em que a suíte é executada (antecedência, cancelamento, faltas, atendimento no dia).
export const MEDICO_QA = {
  email: "qa.medico.agenda@teste.dev",
  senha: "QaTeste@2026",
  nome: "Dra. QA Agenda Ampla",
  crm: "CRM/PB 99001",
  especialidade: "Clínica Geral",
  valorConsulta: 180,
  duracaoConsulta: 15,
};

export async function medicoQA() {
  const admin = await como("admin");
  const lista = await requisicao("GET", "/usuarios?perfil=MEDICO", { token: admin });
  let medico = (lista.dados || []).find(u => u.email === MEDICO_QA.email);
  if (!medico) {
    const r = await requisicao("POST", "/usuarios", {
      token: admin,
      corpo: {
        ...MEDICO_QA, perfil: "MEDICO",
        agenda: [0, 1, 2, 3, 4, 5, 6].map(d => ({ diaSemana: d, inicio: "00:00", fim: "23:59" })),
      },
    });
    medico = await exigir(r, 201, "Criar médico QA");
  }
  return { medico, conta: [MEDICO_QA.email, MEDICO_QA.senha, "MEDICO"] };
}

// Agenda pela recepção e devolve a consulta criada (exige 201).
export async function agendarPelaRecepcao(pacienteId, medicoId, inicio, extra = {}) {
  const r = await requisicao("POST", "/consultas", {
    token: await como("joana"),
    corpo: { pacienteId, medicoId, inicio: new Date(inicio).toISOString(), ...extra },
  });
  return exigir(r, 201, "Agendar pela recepção");
}

export async function confirmar(consultaId) {
  return exigir(await requisicao("PATCH", `/consultas/${consultaId}/confirmar`, { token: await como("joana"), corpo: {} }), 200, "Confirmar");
}

export async function iniciar(consultaId, contaMedico) {
  return exigir(await requisicao("PATCH", `/consultas/${consultaId}/iniciar`, { token: await como(contaMedico), corpo: {} }), 200, "Iniciar");
}

export async function registrarProntuario(consultaId, contaMedico, dados) {
  return exigir(await requisicao("PUT", `/consultas/${consultaId}/prontuario`, { token: await como(contaMedico), corpo: dados }), 200, "Prontuário");
}

export async function finalizar(consultaId, contaMedico) {
  return exigir(await requisicao("PATCH", `/consultas/${consultaId}/finalizar`, { token: await como(contaMedico), corpo: {} }), 200, "Finalizar");
}

export const PRONTUARIO_PADRAO = {
  queixa: "Dor de garganta há dois dias",
  anamnese: "Sem febre. Nega alergias além das registradas.",
  diagnostico: "Faringite viral",
  conduta: "Hidratação e repouso",
  prescricao: [{ medicamento: "Paracetamol 500 mg", posologia: "1 comprimido de 6/6 h se dor, por até 3 dias" }],
  atestadoDias: 2,
};

// Primeiro minuto cheio, a partir do instante informado, sem consulta ativa do médico QA
// (a API recusa duas consultas ativas do mesmo médico com o mesmo início).
export async function horarioLivreQA(instante) {
  const { medico } = await medicoQA();
  let t = minutoCheio(new Date(instante).getTime());
  const ativas = ["AGENDADA", "CONFIRMADA", "EM_ATENDIMENTO"];
  const ocupados = new Set((await consultasDoDia(medico._id, new Date(t)))
    .filter(c => ativas.includes(c.status)).map(c => new Date(c.inicio).getTime()));
  while (ocupados.has(t)) t += MINUTO;
  return new Date(t);
}

// Consulta de hoje com o médico QA que passa por todo o ciclo até Realizada.
export async function consultaRealizadaHoje(pacienteId, minutosAFrente = 1, prontuario = PRONTUARIO_PADRAO) {
  const { medico, conta } = await medicoQA();
  const inicio = await horarioLivreQA(Date.now() + minutosAFrente * MINUTO);
  const c = await agendarPelaRecepcao(pacienteId, medico._id, inicio);
  await confirmar(c._id);
  await iniciar(c._id, conta);
  await registrarProntuario(c._id, conta, prontuario);
  return finalizar(c._id, conta);
}

// Espera até um instante (usado para registrar falta depois do horário da consulta).
export async function esperarAte(instante) {
  const falta = instante - Date.now();
  if (falta > 0) await new Promise(r => setTimeout(r, falta));
}

// Consultas de um médico em uma data (visão do administrador).
export async function consultasDoDia(medicoId, dia) {
  const r = await requisicao("GET", `/consultas?data=${isoData(dia)}&medicoId=${medicoId}`, { token: await como("admin") });
  return r.dados || [];
}

export async function idDe(conta) {
  return (await sessao(conta)).usuario._id;
}

export async function fichaDe(nomeParcial) {
  const r = await requisicao("GET", `/pacientes?busca=${encodeURIComponent(nomeParcial)}`, { token: await como("joana") });
  const p = (r.dados || [])[0];
  if (!p) throw new Error(`Ficha não encontrada: ${nomeParcial}`);
  return p;
}

export { CONTAS };
