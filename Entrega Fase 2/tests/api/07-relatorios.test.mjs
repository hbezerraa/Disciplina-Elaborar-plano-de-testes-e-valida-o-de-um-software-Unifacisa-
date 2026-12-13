// RF15, RN16 e RN17: relatório de consultas e relatório financeiro.
import assert from "node:assert/strict";
import { caso } from "./apoio/evidencia.mjs";
import { DIA, hojeZero, isoData, idDe } from "./apoio/massa.mjs";

const plano = t => (t || "").replace(/\s+/g, " ");
const real = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ");
const pct = v => `${(v * 100).toFixed(1).replace(".", ",")}%`;

// Período de quatro semanas que termina no último domingo: nenhum médico atende aos domingos,
// então o último dia não tem consultas e o resultado não depende de o dia final entrar ou não.
function periodoAteDomingo() {
  let fim = new Date(hojeZero().getTime() - DIA);
  while (fim.getDay() !== 0) fim = new Date(fim.getTime() - DIA);
  const ini = new Date(fim.getTime() - 27 * DIA);
  return { ini, fim, q: `inicio=${isoData(ini)}&fim=${isoData(fim)}` };
}

// Consultas do período (00:00 do dia inicial até 23:59:59 do dia final), contadas a partir da listagem.
async function consultasDoPeriodo(cliente, ini, fim, medicoId) {
  const lista = (await cliente.get(`/consultas${medicoId ? `?medicoId=${medicoId}` : ""}`)).dados;
  const ate = fim.getTime() + DIA;
  return lista.filter(c => new Date(c.inicio) >= ini && new Date(c.inicio).getTime() < ate);
}

const contar = (lista, status) => lista.filter(c => c.status === status).length;

// Último dia útil antes de hoje em que a Dra. Helena teve consultas.
async function ultimoDiaComConsultas(admin, helenaId) {
  let d = new Date(hojeZero().getTime() - DIA);
  for (let i = 0; i < 10; i++, d = new Date(d.getTime() - DIA)) {
    const doDia = (await admin.get(`/consultas?data=${isoData(d)}&medicoId=${helenaId}`)).dados;
    if (doDia.length) return { dia: d, doDia };
  }
  throw new Error("Nenhum dia com consultas da Dra. Helena nos últimos 10 dias");
}

caso({
  id: "CT-084", requisitos: "RN16, RF15",
  titulo: "Relatório de consultas inclui o dia final do período",
  tecnica: "Análise de valor limite (período de um único dia; último dia de um período de dois dias)",
  precondicoes: "Dados iniciais; logado como admin; dia D = último dia útil antes de hoje com consultas da Dra. Helena Costa.",
  passos: [
    "Contar as consultas da Dra. Helena no dia D pela listagem de consultas",
    "GET /api/relatorios/consultas?inicio=D&fim=D&medicoId={Helena}",
    "GET /api/relatorios/consultas?inicio=D-1&fim=D&medicoId={Helena}",
  ],
  esperado: "Período D a D: total igual ao número de consultas do dia D. Período D-1 a D: total igual às consultas dos dois dias.",
}, async ev => {
  const admin = await ev.como("admin");
  const helenaId = await idDe("helena");
  const { dia, doDia } = await ultimoDiaComConsultas(admin, helenaId);
  const vespera = new Date(dia.getTime() - DIA);
  const daVespera = (await admin.get(`/consultas?data=${isoData(vespera)}&medicoId=${helenaId}`)).dados;
  const um = await admin.get(`/relatorios/consultas?inicio=${isoData(dia)}&fim=${isoData(dia)}&medicoId=${helenaId}`);
  const dois = await admin.get(`/relatorios/consultas?inicio=${isoData(vespera)}&fim=${isoData(dia)}&medicoId=${helenaId}`);
  ev.obtido(`Dia D = ${dia.toLocaleDateString("pt-BR")}, com ${doDia.length} consulta(s); véspera com ${daVespera.length}. Relatório D a D: total ${um.dados.total}. Relatório véspera a D: total ${dois.dados.total} (esperado ${daVespera.length + doDia.length}).`);
  assert.equal(um.dados.total, doDia.length, "período de um dia");
  assert.equal(dois.dados.total, daVespera.length + doDia.length, "período de dois dias");
});

caso({
  id: "CT-085", requisitos: "RN16, RF15",
  titulo: "Totais por situação, por médico e taxa de cancelamento conferem com as consultas do período",
  tecnica: "Partição de equivalência (período com consultas em todas as situações finais)",
  precondicoes: "Dados iniciais; logado como admin; período de 4 semanas terminando no último domingo.",
  passos: [
    "GET /api/relatorios/consultas?inicio=…&fim=…",
    "Contar à mão, pela listagem de consultas, o total, cada situação, cada médico e as canceladas",
  ],
  esperado: "Total, contagem por situação, contagem por médico e taxa de cancelamento (canceladas ÷ total) iguais às da contagem manual.",
}, async ev => {
  const admin = await ev.como("admin");
  const { ini, fim, q } = periodoAteDomingo();
  const r = await admin.get(`/relatorios/consultas?${q}`);
  const lista = await consultasDoPeriodo(admin, ini, fim);
  const porStatus = Object.fromEntries(Object.keys(r.dados.porStatus).map(s => [s, contar(lista, s)]));
  const porMedico = {};
  for (const c of lista) porMedico[c.medico.nome] = (porMedico[c.medico.nome] || 0) + 1;
  const doRelatorio = Object.fromEntries(r.dados.porMedico.map(m => [m.medico, m.total]));
  const taxaCanc = lista.length ? contar(lista, "CANCELADA") / lista.length : 0;
  ev.obtido(`Relatório: total ${r.dados.total}, por situação ${JSON.stringify(r.dados.porStatus)}, taxa de cancelamento ${pct(r.dados.taxaCancelamento)}. Contagem manual: total ${lista.length}, por situação ${JSON.stringify(porStatus)}, taxa ${pct(taxaCanc)}. Por médico (relatório × manual): ${Object.keys(porMedico).map(m => `${m} ${doRelatorio[m]}×${porMedico[m]}`).join("; ")}.`);
  assert.equal(r.dados.total, lista.length);
  assert.deepEqual(r.dados.porStatus, porStatus);
  assert.deepEqual(doRelatorio, porMedico);
  assert.ok(Math.abs(r.dados.taxaCancelamento - taxaCanc) < 1e-9);
});

caso({
  id: "CT-086", requisitos: "RN16",
  titulo: "Taxa de faltas é calculada sobre realizadas + faltas",
  tecnica: "Partição de equivalência (período com realizadas, faltas e canceladas)",
  precondicoes: "Dados iniciais; logado como admin; mesmo período do CT-085.",
  passos: ["GET /api/relatorios/consultas?inicio=…&fim=…", "Calcular faltas ÷ (realizadas + faltas) com as contagens do próprio relatório"],
  esperado: "taxaFaltas = faltas ÷ (realizadas + faltas).",
}, async ev => {
  const admin = await ev.como("admin");
  const { q } = periodoAteDomingo();
  const r = await admin.get(`/relatorios/consultas?${q}`);
  const { REALIZADA: real_, FALTOU: faltas } = r.dados.porStatus;
  const esperada = faltas / (real_ + faltas);
  ev.obtido(`Realizadas ${real_}, faltas ${faltas}, total ${r.dados.total}. Taxa do relatório: ${pct(r.dados.taxaFaltas)} (faltas ÷ total = ${pct(faltas / r.dados.total)}). Esperada: ${pct(esperada)}.`);
  assert.ok(Math.abs(r.dados.taxaFaltas - esperada) < 1e-9, `taxa ${pct(r.dados.taxaFaltas)} ≠ ${pct(esperada)}`);
});

caso({
  id: "CT-087", requisitos: "RN16",
  titulo: "Período sem consultas mostra total zero e taxas de 0,0%",
  tecnica: "Análise de valor limite (período vazio, sem divisão por zero)",
  precondicoes: "Logado como admin; janeiro de 2025 não tem consultas.",
  passos: ["GET /api/relatorios/consultas?inicio=2025-01-01&fim=2025-01-31"],
  esperado: "200 com total 0, taxa de faltas 0 e taxa de cancelamento 0.",
}, async ev => {
  const admin = await ev.como("admin");
  const r = await admin.get("/relatorios/consultas?inicio=2025-01-01&fim=2025-01-31");
  ev.obtido(`${r.status}; total ${r.dados.total}; taxa de faltas ${r.dados.taxaFaltas}; taxa de cancelamento ${r.dados.taxaCancelamento}.`);
  assert.equal(r.status, 200);
  assert.equal(r.dados.total, 0);
  assert.equal(r.dados.taxaFaltas, 0);
  assert.equal(r.dados.taxaCancelamento, 0);
});

caso({
  id: "CT-088", requisitos: "RN16, RF15, RNF01",
  titulo: "Médico vê só o próprio relatório; período invertido ou mal formatado é recusado",
  tecnica: "Tabela de decisão (perfil médico × médico pedido) e partição de equivalência (período inválido)",
  precondicoes: "Logada como helena.costa.",
  passos: [
    "GET /api/relatorios/consultas?inicio=…&fim=…&medicoId={Dr. Ricardo}",
    "GET /api/relatorios/consultas?inicio=2026-12-10&fim=2026-12-01",
    "GET /api/relatorios/consultas?inicio=10/12/2026&fim=2026-12-31",
  ],
  esperado: "1º: só consultas da Dra. Helena (o medicoId de outro médico é ignorado). 2º: 400 \"A data final deve ser igual ou posterior à inicial\". 3º: 400 \"Informe inicio e fim no formato AAAA-MM-DD\".",
}, async ev => {
  const helena = await ev.como("helena");
  const { q } = periodoAteDomingo();
  const r = await helena.get(`/relatorios/consultas?${q}&medicoId=${await idDe("ricardo")}`);
  const medicos = [...new Set(r.dados.consultas.map(c => c.medico.nome))];
  const inv = await helena.get("/relatorios/consultas?inicio=2026-12-10&fim=2026-12-01");
  const fmt = await helena.get("/relatorios/consultas?inicio=10/12/2026&fim=2026-12-31");
  ev.obtido(`Pedindo o Dr. Ricardo: ${r.status}, ${r.dados.total} consultas, médicos no resultado: ${medicos.join(", ")}. Período invertido: ${inv.status} "${inv.dados.erro}". Formato errado: ${fmt.status} "${fmt.dados.erro}".`);
  assert.deepEqual(medicos, ["Dra. Helena Costa"]);
  assert.equal(inv.status, 400);
  assert.equal(fmt.status, 400);
});

caso({
  id: "CT-089", requisitos: "RN17, RF15",
  titulo: "Receita, atendimentos e ticket médio consideram só consultas realizadas",
  tecnica: "Partição de equivalência (período com realizadas, canceladas e faltas)",
  precondicoes: "Dados iniciais; logado como admin; período de 4 semanas terminando no último domingo.",
  passos: [
    "GET /api/relatorios/financeiro?inicio=…&fim=…",
    "Somar à mão o valor das consultas realizadas do período e contar os atendimentos",
  ],
  esperado: "Receita = soma das realizadas; atendimentos = quantidade de realizadas; ticket médio = receita ÷ atendimentos.",
}, async ev => {
  const admin = await ev.como("admin");
  const { ini, fim, q } = periodoAteDomingo();
  const r = await admin.get(`/relatorios/financeiro?${q}`);
  const lista = await consultasDoPeriodo(admin, ini, fim);
  const realizadas = lista.filter(c => c.status === "REALIZADA");
  const receita = realizadas.reduce((s, c) => s + c.valor, 0);
  const canceladas = lista.filter(c => c.status === "CANCELADA");
  ev.obtido(`Relatório: receita ${real(r.dados.receita)}, ${r.dados.atendimentos} atendimentos, ticket ${real(r.dados.ticketMedio)}. Cálculo manual: receita ${real(receita)}, ${realizadas.length} atendimentos, ticket ${real(receita / realizadas.length)}. No período há ${canceladas.length} canceladas, que somam ${real(canceladas.reduce((s, c) => s + c.valor, 0))}.`);
  assert.equal(r.dados.receita, receita, "receita");
  assert.equal(r.dados.atendimentos, realizadas.length, "atendimentos");
  assert.ok(Math.abs(r.dados.ticketMedio - receita / realizadas.length) < 0.005, "ticket médio");
});

caso({
  id: "CT-090", requisitos: "RN17, RNF01",
  titulo: "Relatório financeiro aceita até 1 ano e recusa período maior",
  tecnica: "Análise de valor limite (1 ano; 1 ano + 1 dia; 1 ano + 2 dias)",
  precondicoes: "Logado como admin.",
  passos: [
    "GET /api/relatorios/financeiro?inicio=2025-12-10&fim=2026-12-10",
    "GET /api/relatorios/financeiro?inicio=2025-12-09&fim=2026-12-10",
    "GET /api/relatorios/financeiro?inicio=2025-12-08&fim=2026-12-10",
  ],
  esperado: "1 ano: 200. 1 ano + 1 dia: 400 \"Período máximo de 1 ano\". 1 ano + 2 dias: 400.",
}, async ev => {
  const admin = await ev.como("admin");
  const a = await admin.get("/relatorios/financeiro?inicio=2025-12-10&fim=2026-12-10");
  const b = await admin.get("/relatorios/financeiro?inicio=2025-12-09&fim=2026-12-10");
  const c = await admin.get("/relatorios/financeiro?inicio=2025-12-08&fim=2026-12-10");
  ev.obtido(`10/12/2025 a 10/12/2026: ${a.status}. 09/12/2025 a 10/12/2026: ${b.status}${b.status === 400 ? ` "${b.dados.erro}"` : ""}. 08/12/2025 a 10/12/2026: ${c.status}${c.status === 400 ? ` "${c.dados.erro}"` : ""}.`);
  assert.equal(a.status, 200);
  assert.equal(c.status, 400);
  assert.equal(b.status, 400, `1 ano + 1 dia: esperado 400, recebido ${b.status}`);
});

caso({
  id: "CT-091", requisitos: "RN17, RF15",
  titulo: "PDF do relatório financeiro apresenta os mesmos números da tela",
  tecnica: "Partição de equivalência (mesmo período na tela e no PDF)",
  precondicoes: "Logado como admin; período de 4 semanas terminando no último domingo.",
  passos: ["GET /api/relatorios/financeiro?… (dados da tela)", "GET /api/relatorios/financeiro.pdf?… e extrair o texto"],
  esperado: "O PDF traz a mesma receita total, os mesmos atendimentos, o mesmo ticket médio e as mesmas receitas por médico e por convênio, em reais com duas casas.",
}, async ev => {
  const admin = await ev.como("admin");
  const { q } = periodoAteDomingo();
  const tela = (await admin.get(`/relatorios/financeiro?${q}`)).dados;
  const pdf = await admin.get(`/relatorios/financeiro.pdf?${q}`);
  const t = plano(pdf.texto);
  const esperados = [
    `Receita total: ${real(tela.receita)}`, `Atendimentos: ${tela.atendimentos}`, `Ticket médio: ${real(tela.ticketMedio)}`,
    ...tela.porMedico.map(m => `${m.medico} ${m.atendimentos} ${real(m.receita)}`),
    ...tela.porConvenio.map(m => `${m.convenio} ${m.atendimentos} ${real(m.receita)}`),
  ];
  const faltando = esperados.filter(x => !t.includes(x));
  ev.obtido(`${pdf.status} ${pdf.tipo}. ${esperados.length - faltando.length} de ${esperados.length} valores da tela encontrados no PDF${faltando.length ? `; ausentes: ${faltando.join(" | ")}` : ""}.`);
  assert.equal(pdf.status, 200);
  assert.deepEqual(faltando, []);
});

caso({
  id: "CT-092", requisitos: "RN16, RF15",
  titulo: "PDF do relatório de consultas apresenta os mesmos totais da tela",
  tecnica: "Partição de equivalência (mesmo período na tela e no PDF)",
  precondicoes: "Logada como joana.lima (secretária); período de 4 semanas terminando no último domingo.",
  passos: ["GET /api/relatorios/consultas?…", "GET /api/relatorios/consultas.pdf?… e extrair o texto"],
  esperado: "O PDF traz o período, o total, as contagens por situação, as duas taxas e os totais por médico iguais aos da tela.",
}, async ev => {
  const joana = await ev.como("joana");
  const { ini, fim, q } = periodoAteDomingo();
  const tela = (await joana.get(`/relatorios/consultas?${q}`)).dados;
  const pdf = await joana.get(`/relatorios/consultas.pdf?${q}`);
  const t = plano(pdf.texto);
  const s = tela.porStatus;
  const esperados = [
    `Período: ${ini.toLocaleDateString("pt-BR")} a ${fim.toLocaleDateString("pt-BR")}`,
    [tela.total, s.AGENDADA, s.CONFIRMADA, s.EM_ATENDIMENTO, s.REALIZADA, s.CANCELADA, s.FALTOU, pct(tela.taxaFaltas), pct(tela.taxaCancelamento)].join(" "),
    ...tela.porMedico.map(m => `${m.medico} ${m.total} ${m.realizadas} ${m.faltas}`),
  ];
  const faltando = esperados.filter(x => !t.includes(x));
  ev.obtido(`${pdf.status} ${pdf.tipo}. ${esperados.length - faltando.length} de ${esperados.length} trechos da tela encontrados no PDF${faltando.length ? `; ausentes: ${faltando.join(" | ")}` : ""}.`);
  assert.equal(pdf.status, 200);
  assert.deepEqual(faltando, []);
});
