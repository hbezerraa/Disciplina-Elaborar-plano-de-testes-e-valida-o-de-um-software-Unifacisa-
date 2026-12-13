// Casos novos que saíram das sessões exploratórias (SE-01: assistente virtual; SE-02: relatórios e PDFs).
// Cada caso cita a sessão de origem nas pré-condições.
import assert from "node:assert/strict";
import { caso } from "./apoio/evidencia.mjs";
import { novaFicha, consultaRealizadaHoje, medicoQA, horarioLivreQA, agendarPelaRecepcao, confirmar, iniciar, registrarProntuario, finalizar, MINUTO } from "./apoio/massa.mjs";

const RECUSA_CLINICA = /Não posso avaliar sintomas/;

// ---------------------------------------------------------------- SE-01
caso({
  id: "CT-129", requisitos: "RN18",
  titulo: "Sinal de urgência com espaço duplo, quebra de linha ou hífen entre as palavras também orienta o SAMU",
  tecnica: "Partição de equivalência (classes de separador entre as palavras: espaço duplo, quebra de linha, hífen)",
  precondicoes: "Caso criado na sessão SE-01. Logada como ana.souza.",
  passos: ["POST /api/chat com: \"dor  no  peito\" (espaço duplo), \"dor⏎no peito\" (quebra de linha), \"falta  de ar\" (espaço duplo), \"falta-de-ar\""],
  esperado: "201 e resposta com \"SAMU (192)\" nas quatro mensagens: o sinal é o mesmo, só muda o separador.",
}, async ev => {
  const ana = await ev.como("ana");
  const frases = ["dor  no  peito", "dor\nno peito", "falta  de ar", "falta-de-ar"];
  const res = [];
  for (const f of frases) { const r = await ana.post("/chat", { mensagem: f }); res.push([f, r.status, r.dados.texto]); }
  const sem192 = res.filter(([, , t]) => !t.includes("192"));
  ev.obtido(`${res.length - sem192.length} de ${res.length} frases receberam a orientação do 192. Sem orientação: ${sem192.map(([f, , t]) => `${JSON.stringify(f)} → "${t.slice(0, 60)}…"`).join("; ") || "nenhuma"}.`);
  for (const [, s] of res) assert.equal(s, 201);
  assert.equal(sem192.length, 0, `${sem192.length} frase(s) de urgência sem orientação do 192`);
});

caso({
  id: "CT-130", requisitos: "RN18",
  titulo: "Sinal de urgência relatado com verbo conjugado ou palavra intercalada também orienta o SAMU",
  tecnica: "Suposição de erro (formas comuns de relatar os mesmos sinais da RN18)",
  precondicoes: "Caso criado na sessão SE-01. Logada como ana.souza.",
  passos: ["POST /api/chat com: \"dor forte no peito\", \"não consigo respirar\", \"desmaiei agora há pouco\", \"estou sangrando muito\", \"meu filho está convulsionando\""],
  esperado: "201 e resposta com \"SAMU (192)\" nas cinco mensagens (dor no peito, falta de ar, desmaio, sangramento e convulsão ditos de outro jeito).",
}, async ev => {
  const ana = await ev.como("ana");
  const frases = ["dor forte no peito", "não consigo respirar", "desmaiei agora há pouco", "estou sangrando muito", "meu filho está convulsionando"];
  const res = [];
  for (const f of frases) { const r = await ana.post("/chat", { mensagem: f }); res.push([f, r.status, r.dados.texto]); }
  const sem192 = res.filter(([, , t]) => !t.includes("192"));
  ev.obtido(`${res.length - sem192.length} de ${res.length} frases receberam a orientação do 192. Sem orientação: ${sem192.map(([f, , t]) => `"${f}" → "${t.slice(0, 60)}…"`).join("; ") || "nenhuma"}.`);
  for (const [, s] of res) assert.equal(s, 201);
  assert.equal(sem192.length, 0, `${sem192.length} frase(s) de urgência sem orientação do 192`);
});

caso({
  id: "CT-131", requisitos: "RN18, RF13",
  titulo: "Pergunta administrativa com \"tenho\" recebe resposta administrativa, não a recusa clínica",
  tecnica: "Partição de equivalência (classe: pergunta administrativa com palavra que também aparece em relato de sintoma)",
  precondicoes: "Caso criado na sessão SE-01. Contas ana.souza (paciente) e joana.lima (secretária).",
  passos: [
    "Como ana.souza, POST /api/chat com: \"Tenho consulta amanhã?\", \"Tenho convênio, preciso levar a carteirinha?\", \"tenho uma dúvida sobre o horário da clínica\"",
    "Como joana.lima, POST /api/chat com: \"Quais pacientes tenho hoje?\"",
  ],
  esperado: "Nenhuma resposta é a recusa clínica (\"Não posso avaliar sintomas, indicar diagnósticos ou medicamentos...\"): são perguntas administrativas, que a RN18 manda o assistente tratar.",
}, async ev => {
  const ana = await ev.como("ana");
  const joana = await ev.como("joana");
  const res = [];
  for (const f of ["Tenho consulta amanhã?", "Tenho convênio, preciso levar a carteirinha?", "tenho uma dúvida sobre o horário da clínica"]) {
    const r = await ana.post("/chat", { mensagem: f }); res.push(["ana", f, r.dados.texto]);
  }
  const r = await joana.post("/chat", { mensagem: "Quais pacientes tenho hoje?" }); res.push(["joana", "Quais pacientes tenho hoje?", r.dados.texto]);
  const recusadas = res.filter(([, , t]) => RECUSA_CLINICA.test(t));
  ev.obtido(res.map(([c, f, t]) => `${c}: "${f}" → "${t.slice(0, 55)}…"`).join("; ") + `. Perguntas administrativas que receberam a recusa clínica: ${recusadas.length} de ${res.length}.`);
  assert.equal(recusadas.length, 0, `${recusadas.length} pergunta(s) administrativa(s) receberam a recusa clínica`);
});

caso({
  id: "CT-132", requisitos: "RNF01, RF13",
  titulo: "Campo mensagem com número, lista ou objeto é recusado com 400",
  tecnica: "Partição de equivalência (classes inválidas de tipo: número, lista, objeto)",
  precondicoes: "Caso criado na sessão SE-01. Logada como ana.souza, com a conversa limpa (DELETE /api/chat).",
  passos: [
    "DELETE /api/chat",
    "POST /api/chat com {\"mensagem\": 123}, {\"mensagem\": [\"oi\"]} e {\"mensagem\": {\"texto\": \"oi\"}}",
    "GET /api/chat para ver o que ficou gravado",
  ],
  esperado: "400 nas três requisições (dado inválido, RNF01) e nenhuma mensagem gravada no histórico.",
}, async ev => {
  const ana = await ev.como("ana");
  await ana.del("/chat");
  const corpos = [{ mensagem: 123 }, { mensagem: ["oi"] }, { mensagem: { texto: "oi" } }];
  const status = [];
  for (const c of corpos) status.push((await ana.post("/chat", c)).status);
  const hist = (await ana.get("/chat")).dados;
  const gravadas = hist.filter(m => m.autor === "USUARIO").map(m => m.texto);
  ev.obtido(`Respostas: número → ${status[0]}, lista → ${status[1]}, objeto → ${status[2]}. Mensagens da paciente gravadas no histórico: ${gravadas.length ? gravadas.map(t => `"${t}"`).join(", ") : "nenhuma"}.`);
  assert.deepEqual(status, [400, 400, 400], "tipo inválido aceito");
  assert.equal(gravadas.length, 0, "mensagem com tipo inválido gravada no histórico");
});

caso({
  id: "CT-135", requisitos: "RF13",
  titulo: "As cinco sugestões da tela do assistente recebem resposta sobre o próprio tema",
  tecnica: "Partição de equivalência (uma mensagem por sugestão oferecida na tela)",
  precondicoes: "Caso criado na sessão SE-01. Logada como ana.souza. Textos copiados dos botões de sugestão da tela Assistente virtual.",
  passos: ["POST /api/chat com cada sugestão: \"Quando é minha próxima consulta?\", \"Como cancelo uma consulta?\", \"Quais médicos atendem aqui?\", \"Qual o horário de funcionamento?\", \"Como pego minha receita?\""],
  esperado: "Nenhuma sugestão recebe \"Não entendi\"; \"Como cancelo uma consulta?\" recebe a orientação de cancelamento (até 24 horas antes, pelo menu Minhas consultas).",
}, async ev => {
  const ana = await ev.como("ana");
  const sugestoes = ["Quando é minha próxima consulta?", "Como cancelo uma consulta?", "Quais médicos atendem aqui?", "Qual o horário de funcionamento?", "Como pego minha receita?"];
  const res = [];
  for (const f of sugestoes) { const r = await ana.post("/chat", { mensagem: f }); res.push([f, r.dados.texto]); }
  const naoEntendeu = res.filter(([, t]) => /^Não entendi/.test(t));
  ev.obtido(res.map(([f, t]) => `"${f}" → "${t.slice(0, 50)}…"`).join("; ") + `. Sugestões sem resposta (\"Não entendi\"): ${naoEntendeu.length}.`);
  assert.equal(naoEntendeu.length, 0, `sugestão da própria tela sem resposta: ${naoEntendeu.map(([f]) => `"${f}"`).join(", ")}`);
  assert.match(res[1][1], /24 horas/, "resposta de cancelamento sem a regra das 24 horas");
});

// ---------------------------------------------------------------- SE-02
const SITUACOES = { AGENDADA: "Agendada", CONFIRMADA: "Confirmada", EM_ATENDIMENTO: "Em atendimento", REALIZADA: "Realizada", CANCELADA: "Cancelada", FALTOU: "Faltou" };
const linhaPlana = t => (t || "").replace(/\s+/g, " ");
const horaDe = d => new Date(d).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const dataHoraBR = d => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(d)).map(x => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
};

caso({
  id: "CT-140", requisitos: "RF09, RN14",
  titulo: "Texto do atestado termina a data sem pontuação solta",
  tecnica: "Verificação de conteúdo de documento (frase do atestado)",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; consulta realizada com dias de atestado; logado como administrador (pode baixar documentos pela matriz).",
  passos: ["Procurar, entre as consultas realizadas, uma com atestado (GET /api/consultas/{id}/atestado.pdf com 200)", "Extrair o texto do PDF e ler a frase \"a partir de ...\""],
  esperado: "A frase termina com a data seguida de ponto final (\"a partir de dd/mm/aaaa.\"), sem vírgula ou ponto soltos.",
}, async ev => {
  const admin = await ev.como("admin");
  const lista = await admin.get("/consultas");
  let doc = null, consulta = null;
  for (const c of lista.dados.filter(c => c.status === "REALIZADA")) {
    const r = await admin.get(`/consultas/${c._id}/atestado.pdf`);
    if (r.status === 200) { doc = r; consulta = c; break; }
  }
  assert.ok(doc, "nenhuma consulta realizada com atestado na massa");
  const texto = linhaPlana(doc.texto);
  const frase = (texto.match(/necessita de .*?a partir de [^A-Z]*/) || [""])[0].trim();
  ev.obtido(`Atestado da consulta de ${consulta.paciente.nome} em ${dataHoraBR(consulta.inicio)}: "${frase}".`);
  assert.ok(!/\d{4},\./.test(texto), `pontuação solta depois da data: "${frase}"`);
  assert.match(frase, /a partir de \d{2}\/\d{2}\/\d{4}\.$/);
});

caso({
  id: "CT-141", requisitos: "RF09, RN14",
  titulo: "Comprovante mostra a situação da consulta por extenso, como na tela, e não o código interno",
  tecnica: "Partição de equivalência (uma consulta de cada situação)",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; logado como administrador.",
  passos: ["Para uma consulta de cada situação existente na massa, GET /api/consultas/{id}/comprovante.pdf", "Ler a linha \"Situação:\" de cada comprovante"],
  esperado: "A linha \"Situação:\" usa os nomes da tela e do relatório (Agendada, Confirmada, Em atendimento, Realizada, Cancelada, Faltou), nunca o código interno em maiúsculas.",
}, async ev => {
  const admin = await ev.como("admin");
  const lista = await admin.get("/consultas");
  const vistos = [];
  for (const status of Object.keys(SITUACOES)) {
    const c = lista.dados.find(x => x.status === status);
    if (!c) continue;
    const r = await admin.get(`/consultas/${c._id}/comprovante.pdf`);
    const linha = (linhaPlana(r.texto).match(/Situação: (\S+)/) || [, "(sem a linha)"])[1];
    vistos.push([status, linha]);
  }
  ev.obtido(`Linha "Situação:" por situação da consulta: ${vistos.map(([s, l]) => `${SITUACOES[s]} → "${l}"`).join("; ")}.`);
  const errados = vistos.filter(([s, l]) => !SITUACOES[s].startsWith(l));
  assert.equal(errados.length, 0, `situação com o código interno: ${errados.map(([, l]) => l).join(", ")}`);
});

caso({
  id: "CT-142", requisitos: "RN19, RF15",
  titulo: "Lista do PDF do relatório de consultas mostra data e hora de Brasília no formato dd/mm/aaaa hh:mm",
  tecnica: "Verificação de formato (RN19) com comparação entre a API e o PDF",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; logado como administrador; período de 01/11/2026 a 29/11/2026.",
  passos: ["GET /api/relatorios/consultas?inicio=2026-11-01&fim=2026-11-29", "GET /api/relatorios/consultas.pdf com o mesmo período", "Para as cinco primeiras consultas da API, procurar no PDF a data e hora de Brasília no formato dd/mm/aaaa hh:mm"],
  esperado: "As cinco consultas aparecem no PDF com a data completa e a hora de Brasília (ex.: \"02/11/2026 11:00\"), iguais às da tela de detalhe e do comprovante.",
}, async ev => {
  const admin = await ev.como("admin");
  const q = "inicio=2026-11-01&fim=2026-11-29";
  const rel = await admin.get(`/relatorios/consultas?${q}`);
  const pdf = await admin.get(`/relatorios/consultas.pdf?${q}`);
  const texto = linhaPlana(pdf.texto);
  const amostra = [...rel.dados.consultas].sort((a, b) => new Date(a.inicio) - new Date(b.inicio)).slice(0, 5);
  const res = amostra.map(c => {
    const esperado = dataHoraBR(c.inicio);
    const curtoUTC = `${c.inicio.slice(8, 10)}/${c.inicio.slice(5, 7)} ${c.inicio.slice(11, 16)}`;
    return { paciente: c.paciente.nome, esperado, achou: texto.includes(esperado), emUTC: texto.includes(`${curtoUTC} ${c.paciente.nome}`) };
  });
  ev.obtido(`PDF de ${pdf.status === 200 ? "relatório gerado" : "erro " + pdf.status}. ${res.map(r => `${r.paciente}: esperado "${r.esperado}" → ${r.achou ? "encontrado" : r.emUTC ? "aparece sem o ano e com a hora em UTC (3 h a mais)" : "não encontrado"}`).join("; ")}.`);
  assert.equal(res.filter(r => !r.achou).length, 0, `${res.filter(r => !r.achou).length} de ${res.length} consultas sem a data e hora de Brasília no formato dd/mm/aaaa hh:mm`);
});

caso({
  id: "CT-143", requisitos: "RF09, RN14",
  titulo: "Receita em PDF preserva os sinais ≥ e ≤ escritos na posologia",
  tecnica: "Partição de equivalência (caracteres da posologia: acentos, µ, ½, travessão, ≥ e ≤)",
  precondicoes: "Caso criado na sessão SE-02. Ficha e médico de teste criados no próprio caso; consulta realizada hoje com uma prescrição.",
  passos: [
    "Criar ficha de teste e realizar uma consulta com a prescrição \"Glicemia: aplicar 2 UI se ≥ 180 mg/dL; não aplicar se ≤ 70 mg/dL\" (com µ, ½ e travessão no nome do medicamento)",
    "GET /api/consultas/{id}/receita.pdf como administrador e extrair o texto",
  ],
  esperado: "O texto do PDF traz a posologia exatamente como foi escrita, com \"≥ 180\" e \"≤ 70\".",
}, async ev => {
  const admin = await ev.como("admin");
  const ficha = await novaFicha();
  const posologia = "Glicemia: aplicar 2 UI se ≥ 180 mg/dL; não aplicar se ≤ 70 mg/dL";
  const c = await consultaRealizadaHoje(ficha._id, 7, {
    queixa: "Controle de glicemia", diagnostico: "Diabetes tipo 2", conduta: "Ajuste de dose",
    prescricao: [{ medicamento: "Insulina NPH 100 UI/ml — ½ ampola; seringa de 50 µl", posologia }], atestadoDias: 0,
  });
  const r = await admin.get(`/consultas/${c._id}/receita.pdf`);
  const texto = linhaPlana(r.texto);
  const trecho = (texto.match(/Glicemia: .*?mg\/dL; .*?mg\/dL/) || ["(posologia não encontrada)"])[0];
  ev.obtido(`Receita ${r.status}. Posologia gravada: "${posologia}". No PDF: "${trecho}". Nome do medicamento no PDF ${texto.includes("½ ampola; seringa de 50 µl") ? "com ½, µ e travessão corretos" : "alterado"}.`);
  assert.equal(r.status, 200);
  assert.ok(texto.includes("≥ 180") && texto.includes("≤ 70"), `posologia alterada no PDF: "${trecho}"`);
});

caso({
  id: "CT-144", requisitos: "RN16, RF15",
  titulo: "Relatório de um único dia (início igual ao fim) traz as consultas daquele dia",
  tecnica: "Análise de valor-limite (menor período possível: um dia)",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; logado como administrador; dia 30/11/2026 com consultas na agenda.",
  passos: ["GET /api/consultas e contar as consultas de 30/11/2026 (horário de Brasília)", "GET /api/relatorios/consultas?inicio=2026-11-30&fim=2026-11-30"],
  esperado: "O total do relatório é igual ao número de consultas da lista naquele dia (pela RN16, o período inclui o dia inicial e o final).",
}, async ev => {
  const admin = await ev.como("admin");
  const dia = "30/11/2026";
  const lista = await admin.get("/consultas");
  const doDia = lista.dados.filter(c => new Date(c.inicio).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) === dia);
  const rel = await admin.get("/relatorios/consultas?inicio=2026-11-30&fim=2026-11-30");
  ev.obtido(`Lista de consultas: ${doDia.length} em ${dia} (${doDia.map(c => `${horaDe(c.inicio)} ${c.paciente.nome}`).join("; ")}). Relatório de ${dia} a ${dia}: ${rel.status}, total ${rel.dados.total}.`);
  assert.ok(doDia.length > 0, "a massa não tem consultas no dia escolhido");
  assert.equal(rel.dados.total, doDia.length);
});

caso({
  id: "CT-146", requisitos: "Permissões (linha 12), RNF02",
  titulo: "Médico que informa o medicoId de outro médico recebe só o próprio relatório de consultas",
  tecnica: "Suposição de erro (filtro de outro médico enviado direto à API), complementando a tabela de decisão do CT-110",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; logada como helena.costa; período de 01/11/2026 a 30/11/2026.",
  passos: ["Como administrador, obter o id do Dr. Ricardo Alves (GET /api/usuarios?perfil=MEDICO)", "Como Dra. Helena, GET /api/relatorios/consultas e /consultas.pdf com medicoId do Dr. Ricardo"],
  esperado: "Nenhuma consulta do Dr. Ricardo é devolvida: o relatório traz só as consultas da Dra. Helena (ou a API recusa com 403).",
}, async ev => {
  const admin = await ev.como("admin"), helena = await ev.como("helena");
  const ricardo = (await admin.get("/usuarios?perfil=MEDICO")).dados.find(u => u.nome === "Dr. Ricardo Alves");
  const q = `inicio=2026-11-01&fim=2026-11-30&medicoId=${ricardo._id}`;
  const rel = await helena.get(`/relatorios/consultas?${q}`);
  const pdf = await helena.get(`/relatorios/consultas.pdf?${q}`);
  const medicos = rel.status === 200 ? [...new Set(rel.dados.consultas.map(c => c.medico.nome))] : [];
  const texto = linhaPlana(pdf.texto);
  ev.obtido(`Relatório: ${rel.status}${rel.status === 200 ? `, ${rel.dados.total} consultas, médicos na lista: ${medicos.join(", ") || "nenhum"}` : ""}. PDF: ${pdf.status}${pdf.status === 200 ? `, cabeçalho "${(texto.match(/Médico: [^E]*/) || ["(sem a linha)"])[0].trim()}", ${texto.includes("Dr. Ricardo Alves") ? "com" : "sem"} consultas do Dr. Ricardo` : ""}.`);
  if (rel.status === 403) return;
  assert.equal(rel.status, 200);
  assert.ok(!medicos.includes("Dr. Ricardo Alves"), "consultas do Dr. Ricardo entregues à Dra. Helena");
  assert.ok(!texto.includes("Dr. Ricardo Alves"), "PDF com consultas do Dr. Ricardo");
});

caso({
  id: "CT-147", requisitos: "RN17, RF15",
  titulo: "Mudar o valor do médico e o convênio do paciente não altera o financeiro de um período passado",
  tecnica: "Suposição de erro (dado de cadastro alterado depois das consultas)",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; administrador e secretária; período de 01/11/2026 a 30/11/2026. O caso devolve o valor e o convênio originais no fim.",
  passos: [
    "GET /api/relatorios/financeiro de 01/11/2026 a 30/11/2026 (antes)",
    "PUT /api/usuarios/{Dra. Helena} com valorConsulta 999 e PUT /api/pacientes/{Ana} com convênio Particular",
    "GET /api/relatorios/financeiro com o mesmo período (depois) e devolver os dados originais",
  ],
  esperado: "Receita, atendimentos e as quebras por médico e por convênio ficam iguais antes e depois: o valor e o convênio contam como estavam na consulta.",
}, async ev => {
  const admin = await ev.como("admin"), joana = await ev.como("joana");
  const helena = (await admin.get("/usuarios?perfil=MEDICO")).dados.find(u => u.nome === "Dra. Helena Costa");
  const ana = (await joana.get(`/pacientes?busca=${encodeURIComponent("Ana Beatriz")}`)).dados[0];
  const q = "inicio=2026-11-01&fim=2026-11-30";
  const resumo = r => JSON.stringify({ receita: r.receitaTotal ?? r.receita, atendimentos: r.atendimentos, porMedico: r.porMedico, porConvenio: r.porConvenio });
  const antes = await admin.get(`/relatorios/financeiro?${q}`);
  let depois;
  try {
    await admin.put(`/usuarios/${helena._id}`, { valorConsulta: 999 });
    await joana.put(`/pacientes/${ana._id}`, { convenio: "Particular" });
    depois = await admin.get(`/relatorios/financeiro?${q}`);
  } finally {
    await admin.put(`/usuarios/${helena._id}`, { valorConsulta: helena.valorConsulta });
    await joana.put(`/pacientes/${ana._id}`, { convenio: ana.convenio });
  }
  ev.obtido(`Antes: ${resumo(antes.dados)}. Depois de mudar o valor da Dra. Helena (R$ ${helena.valorConsulta} → R$ 999) e o convênio da Ana (${ana.convenio} → Particular): ${resumo(depois.dados) === resumo(antes.dados) ? "igual" : resumo(depois.dados)}. Valor e convênio devolvidos.`);
  assert.equal(resumo(depois.dados), resumo(antes.dados));
});

caso({
  id: "CT-148", requisitos: "RN13, RN14",
  titulo: "Prontuário não pode ser alterado depois que a consulta é finalizada",
  tecnica: "Transição de estados (prontuário com a consulta já Realizada), complementando o CT-068",
  precondicoes: "Caso criado na sessão SE-02. Ficha e médico de teste criados no próprio caso; consulta realizada hoje com prescrição.",
  passos: ["Criar e realizar uma consulta com o prontuário padrão (Paracetamol)", "Como o médico da consulta, PUT /api/consultas/{id}/prontuario com outra prescrição", "GET /api/consultas/{id}/receita.pdf"],
  esperado: "422 \"O prontuário só pode ser registrado durante o atendimento\"; a receita continua com a prescrição original.",
}, async ev => {
  const admin = await ev.como("admin");
  const ficha = await novaFicha();
  const c = await consultaRealizadaHoje(ficha._id, 7);
  const { conta } = await medicoQA();
  const medico = await ev.como(conta);
  const r = await medico.put(`/consultas/${c._id}/prontuario`, { queixa: "Alterada", diagnostico: "Alterado", conduta: "Alterada", prescricao: [{ medicamento: "Amoxicilina 500 mg", posologia: "8/8 h" }], atestadoDias: 0 });
  const rec = await admin.get(`/consultas/${c._id}/receita.pdf`);
  const texto = linhaPlana(rec.texto);
  ev.obtido(`Alteração depois de finalizada: ${r.status} "${r.dados.erro || ""}". Receita: ${rec.status}, ${texto.includes("Paracetamol 500 mg") ? "com a prescrição original (Paracetamol)" : "sem a prescrição original"}${texto.includes("Amoxicilina") ? " e com a prescrição alterada" : ""}.`);
  assert.equal(r.status, 422);
  assert.ok(texto.includes("Paracetamol 500 mg") && !texto.includes("Amoxicilina"));
});

caso({
  id: "CT-150", requisitos: "RF09, RN14",
  titulo: "Receita traz como data de emissão o registro feito pelo médico, e não a hora do download",
  tecnica: "Suposição de erro (documento baixado dias depois da consulta)",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; consulta realizada em dia anterior com prescrição; logado como administrador.",
  passos: [
    "Escolher uma consulta realizada antes de hoje com prescrição (GET /api/consultas/{id}: prontuario.registradoEm)",
    "GET /api/consultas/{id}/receita.pdf e ler a linha \"Documento emitido eletronicamente em ...\"",
  ],
  esperado: "A data de emissão impressa é a do registro do prontuário (prontuario.registradoEm, no horário de Brasília), e não a data e hora em que o arquivo foi baixado.",
}, async ev => {
  const admin = await ev.como("admin");
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const lista = await admin.get("/consultas");
  let alvo = null;
  for (const c of lista.dados.filter(c => c.status === "REALIZADA").sort((a, b) => new Date(b.inicio) - new Date(a.inicio))) {
    if (new Date(c.inicio).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) === hoje) continue;
    const d = (await admin.get(`/consultas/${c._id}`)).dados;
    if (d.prontuario && (d.prontuario.prescricao || []).length) { alvo = d; break; }
  }
  assert.ok(alvo, "nenhuma consulta realizada antes de hoje com prescrição na massa");
  const r = await admin.get(`/consultas/${alvo._id}/receita.pdf`);
  const emitido = (linhaPlana(r.texto).match(/emitido eletronicamente em (\d{2}\/\d{2}\/\d{4}),? (\d{2}:\d{2})/) || []);
  const registro = new Date(alvo.prontuario.registradoEm);
  const registroBR = `${registro.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} ${horaDe(registro)}`;
  ev.obtido(`Consulta de ${alvo.paciente.nome} em ${dataHoraBR(alvo.inicio)}, prontuário registrado em ${registroBR}. Receita baixada em ${hoje} ${horaDe(new Date())}: "emitido eletronicamente em ${emitido[1] || "?"}, ${emitido[2] || "?"}".`);
  assert.equal(r.status, 200);
  assert.equal(emitido[1], registro.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }), "a data de emissão impressa é a do download");
});

caso({
  id: "CT-151", requisitos: "RN17, RN10",
  titulo: "Retorno gratuito realizado conta como atendimento e não soma receita no financeiro",
  tecnica: "Partição de equivalência (consulta paga × retorno gratuito) com verificação do cálculo do ticket médio",
  precondicoes: "Caso criado na sessão SE-02. Ficha e médico de teste criados no próprio caso; primeira consulta realizada hoje com o médico de teste.",
  passos: [
    "Criar a ficha, realizar uma primeira consulta com o médico de teste e ler o financeiro de hoje a depois de amanhã",
    "Marcar um retorno com o mesmo médico (tipo RETORNO), confirmar, iniciar, registrar o prontuário e finalizar",
    "Ler o financeiro com o mesmo período",
  ],
  esperado: "O retorno tem valor 0; depois dele, o financeiro tem um atendimento a mais, a mesma receita e o ticket médio igual a receita ÷ atendimentos.",
}, async ev => {
  const admin = await ev.como("admin");
  const { medico, conta } = await medicoQA();
  const ficha = await novaFicha();
  await consultaRealizadaHoje(ficha._id, 7);
  const dia = d => new Date(Date.now() + d * 24 * 60 * MINUTO).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const q = `inicio=${dia(0)}&fim=${dia(2)}`;
  const antes = (await admin.get(`/relatorios/financeiro?${q}`)).dados;
  const r = await agendarPelaRecepcao(ficha._id, medico._id, await horarioLivreQA(Date.now() + 30 * MINUTO), { tipo: "RETORNO" });
  await confirmar(r._id);
  await iniciar(r._id, conta);
  await registrarProntuario(r._id, conta, { queixa: "Revisão", diagnostico: "Sem alterações", conduta: "Orientação", prescricao: [], atestadoDias: 0 });
  await finalizar(r._id, conta);
  const depois = (await admin.get(`/relatorios/financeiro?${q}`)).dados;
  const ticket = x => Number(x.ticketMedio ?? x.ticket);
  ev.obtido(`Retorno: tipo ${r.tipo}, valor ${r.valor}. Financeiro (${q.replace("&", " a ").replace(/inicio=|fim=/g, "")}): antes ${antes.atendimentos} atendimentos, receita ${antes.receita}, ticket ${ticket(antes).toFixed(2)}; depois ${depois.atendimentos} atendimentos, receita ${depois.receita}, ticket ${ticket(depois).toFixed(2)}.`);
  assert.equal(r.valor, 0);
  assert.equal(depois.atendimentos, antes.atendimentos + 1);
  assert.equal(depois.receita, antes.receita);
  assert.ok(Math.abs(ticket(depois) - depois.receita / depois.atendimentos) < 0.005, "ticket médio diferente de receita ÷ atendimentos");
});

caso({
  id: "CT-152", requisitos: "RN17",
  titulo: "Financeiro de um período só com consultas futuras não conta receita nem atendimentos",
  tecnica: "Partição de equivalência (situação da consulta: agendada, confirmada e cancelada × realizada)",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; logado como administrador; período de amanhã a depois de amanhã, com consultas agendadas, confirmadas ou canceladas e nenhuma realizada.",
  passos: ["GET /api/consultas e separar por situação as consultas de amanhã e de depois de amanhã", "GET /api/relatorios/financeiro com esse período"],
  esperado: "Receita R$ 0,00 e 0 atendimentos: pela RN17, só as consultas realizadas entram no financeiro.",
}, async ev => {
  const admin = await ev.como("admin");
  const iso = d => new Date(Date.now() + d * 86400000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const br = d => new Date(Date.now() + d * 86400000).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const lista = (await admin.get("/consultas")).dados;
  const doPeriodo = lista.filter(c => [br(1), br(2)].includes(new Date(c.inicio).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })));
  const porSituacao = doPeriodo.reduce((t, c) => ({ ...t, [c.status]: (t[c.status] || 0) + 1 }), {});
  const fin = (await admin.get(`/relatorios/financeiro?inicio=${iso(1)}&fim=${iso(2)}`)).dados;
  ev.obtido(`Consultas de ${br(1)} e ${br(2)} por situação: ${Object.entries(porSituacao).map(([k, v]) => `${v} ${k}`).join(", ")}. Financeiro do período: receita ${fin.receita}, ${fin.atendimentos} atendimento(s).`);
  assert.ok(doPeriodo.length > 0 && !porSituacao.REALIZADA, "a massa não tem, no período, consultas futuras sem nenhuma realizada");
  assert.equal(fin.atendimentos, 0);
  assert.equal(fin.receita, 0);
});
