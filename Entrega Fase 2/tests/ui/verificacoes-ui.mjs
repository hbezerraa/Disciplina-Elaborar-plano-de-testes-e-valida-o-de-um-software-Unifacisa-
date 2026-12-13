// Casos de teste da interface do MedAgenda (CT-118 a CT-128): acessibilidade (RNF04),
// navegadores e larguras de tela (RNF05), duplo clique e recarga (RNF06), mensagens de erro (RNF07),
// contador do sino (RN15), datas e valores (RN19) e o que cada perfil vê na tela (matriz de permissões).
// Uso: node ui/verificacoes-ui.mjs   (MedAgenda no ar em http://localhost:8080 e dados iniciais restaurados)
import fs from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import crypto from "node:crypto";
import { Navegador, espera } from "./navegador.mjs";
import { nomesAcessiveis, nomeDe, contraste, ordemDeFoco, tabAte, focoAtual, tirarFoco } from "./inspecao.mjs";
import { CONTAS, requisicao, sessao } from "../api/apoio/api.mjs";

const WEB = process.env.MEDAGENDA_WEB || "http://localhost:8080";
// PASTA_EVIDENCIAS_UI permite gravar uma rodada à parte sem sobrescrever a rodada oficial.
const PASTA = process.env.PASTA_EVIDENCIAS_UI ? path.resolve(process.env.PASTA_EVIDENCIAS_UI) : path.resolve(import.meta.dirname, "../../evidencias/ui");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const FIREFOX = ["C:/Program Files/Mozilla Firefox/firefox.exe", "C:/Program Files (x86)/Mozilla Firefox/firefox.exe"];
const SEGREDO_JWT = process.env.JWT_SECRET || "troque-este-segredo"; // chave do docker-compose.yml do ambiente de teste
const TZ = "America/Sao_Paulo";
fs.mkdirSync(path.join(PASTA, "telas"), { recursive: true });

// ---------- apoio ----------
const d2 = n => String(n).padStart(2, "0");
const dataLocal = (d = new Date()) => `${d.getFullYear()}-${d2(d.getMonth() + 1)}-${d2(d.getDate())}`;
const horaLocal = (d = new Date()) => `${d2(d.getHours())}:${d2(d.getMinutes())}:${d2(d.getSeconds())}`;
const partes = d => Object.fromEntries(new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  .formatToParts(new Date(d)).map(p => [p.type, p.value]));
const dataHoraBR = d => { const p = partes(d); return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`; };
const dataBR = d => dataHoraBR(d).slice(0, 10);
const dinheiro = v => `R$ ${Number(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
const normal = s => String(s ?? "").replace(/[\u00a0\u202f]/g, " ").replace(/\s+/g, " ").trim();
const FORMATO_RN19 = /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/;

function proximoDia(diasDaSemana, minimoDeDias) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + minimoDeDias);
  while (!diasDaSemana.includes(d.getDay())) d.setDate(d.getDate() + 1);
  return d;
}

async function api(conta, metodo, caminho, corpo) {
  const { token } = await sessao(conta);
  return requisicao(metodo, caminho, { token, corpo });
}

function tokenAssinado(payload, segredo) {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}`;
  return `${corpo}.${crypto.createHmac("sha256", segredo).update(corpo).digest("base64url")}`;
}

// ---------- registro dos casos ----------
class Bloqueado extends Error {}
const resumo = [];
let ambiente = "";

// CASOS=CT-133,CT-134 executa só os casos indicados (usado para os casos novos das sessões exploratórias).
const FILTRO = process.env.CASOS ? process.env.CASOS.split(",").map(c => c.trim()) : null;

async function caso(meta, corpo) {
  if (FILTRO && !FILTRO.includes(meta.id)) return;
  const inicio = new Date();
  const reg = { obtidos: [], observacoes: [], telas: [], falhas: [] };
  const ev = {
    obtido: t => reg.obtidos.push(t),
    observar: t => reg.observacoes.push(t),
    verificar: (ok, msg) => { if (!ok) reg.falhas.push(msg); return ok; },
    foto: async (nav, nome) => {
      const arq = `telas/${meta.id}_${nome}.png`;
      await nav.foto(path.join(PASTA, arq));
      reg.telas.push(arq);
    },
  };
  let situacao = "Passou", falha = null;
  try {
    await corpo(ev);
    if (reg.falhas.length) { situacao = "Falhou"; falha = reg.falhas.join(" | "); }
  } catch (e) {
    situacao = e instanceof Bloqueado ? "Bloqueado" : "Falhou";
    falha = [...reg.falhas, e.message].join(" | ");
  }
  const fim = new Date();
  for (const f of fs.readdirSync(PASTA)) {
    if (f.startsWith(meta.id + "_") && f.endsWith(".json")) fs.unlinkSync(path.join(PASTA, f));
  }
  const registro = {
    ...meta, ambiente: meta.ambiente || ambiente,
    executadoEm: `${dataLocal(inicio)} ${horaLocal(inicio)}`, duracaoMs: fim - inicio,
    situacao, obtido: reg.obtidos.join(" "), falha, observacoes: reg.observacoes, telas: reg.telas,
  };
  fs.writeFileSync(path.join(PASTA, `${meta.id}_${dataLocal(inicio)}_${situacao.toLowerCase()}.json`), JSON.stringify(registro, null, 2), "utf8");
  resumo.push({ id: meta.id, titulo: meta.titulo, situacao, executadoEm: registro.executadoEm });
  console.log(`${situacao === "Passou" ? "✔" : situacao === "Bloqueado" ? "■" : "✖"} ${meta.id} · ${meta.titulo} (${((fim - inicio) / 1000).toFixed(1)} s)`);
  if (falha) console.log(`    ${falha}`);
}

// ---------- navegação ----------
async function pronta(nav, ms = 15000) {
  await nav.esperar("(document.querySelector('main.conteudo h1') || document.querySelector('.login-form h1')) && !document.querySelector('.carregando')", ms);
  await espera(300);
}

async function abrir(nav, rota) {
  await nav.ir(WEB + rota);
  await pronta(nav);
}

async function sair(nav) {
  if (!String(await nav.avaliar("location.href")).startsWith(WEB)) await nav.ir(`${WEB}/login`);
  await nav.avaliar("localStorage.clear()");
}

// Login pelo formulário da tela, como o usuário faz.
async function entrar(nav, conta) {
  await sair(nav);
  await abrir(nav, "/login");
  await nav.preencher("#email", CONTAS[conta][0]);
  await nav.preencher("#senha", CONTAS[conta][1]);
  await nav.clicar(".login-form button");
  await nav.esperar("location.pathname === '/' && document.querySelector('main.conteudo h1')", 15000);
  await pronta(nav);
}

// ---------- formatação do que foi obtido ----------
function listaControles(controles) {
  const cont = new Map();
  for (const c of controles) {
    const k = /^\d{2}:\d{2}$/.test(c.nome) ? `button "hh:mm" (horário livre)` : `${c.papel} "${c.nome || "(sem nome)"}"${c.origem === "placeholder" ? " [nome vindo só do placeholder]" : ""}`;
    cont.set(k, (cont.get(k) || 0) + 1);
  }
  return [...cont].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join(", ");
}
const fmtContraste = ps => (ps.length ? ps.map(p => `"${p.texto}" (${p.elemento}, ${p.fonte} px): ${p.cor} sobre ${p.fundo} = ${p.razao.toFixed(2)}:1, mínimo ${p.minimo}:1`).join("; ") : "nenhum");
const fmtOrdem = o => o.map(f => f.texto || f.id || f.tag).join(" → ");
const semIndicador = o => o.filter(f => !f.indicador || !f.visivel);

async function inspecaoBasica(nav, ev, tela) {
  const controles = await nomesAcessiveis(nav);
  const k = await contraste(nav);
  const vazios = controles.filter(c => !c.nome);
  ev.obtido(`${tela} — controles e nomes acessíveis: ${listaControles(controles)}.`);
  ev.obtido(`Contraste: ${k.verificados} textos medidos; abaixo do mínimo: ${fmtContraste(k.problemas)}.`);
  ev.verificar(vazios.length === 0, `${tela}: ${vazios.length} controle(s) sem nome acessível (${listaControles(vazios)})`);
  ev.verificar(k.problemas.length === 0, `${tela}: ${k.problemas.length} texto(s) abaixo do contraste mínimo (${k.problemas.map(p => `"${p.texto}" ${p.razao.toFixed(2)}:1`).join(", ")})`);
  return { controles, k };
}

const SCRIPT_POSICAO_ALERTA = String.raw`(() => {
  const a = document.querySelector("[role=alert]");
  if (!a) return null;
  const r = a.getBoundingClientRect();
  const alvo = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  const b = alvo ? alvo.getBoundingClientRect() : null;
  return {
    texto: a.innerText.trim().replace(/\s+/g, " "),
    visivel: r.bottom > 0 && r.top < innerHeight,
    topo: Math.round(r.top), alturaTela: innerHeight,
    acao: alvo ? (alvo.innerText || alvo.id || alvo.tagName).trim().slice(0, 30) : null,
    distancia: b ? Math.round(Math.abs(b.top - r.bottom)) : null,
  };
})()`;

const SCRIPT_LAYOUT = String.raw`(() => {
  const L = window.innerWidth;
  const cortados = [];
  for (const e of document.querySelectorAll(".principal *, .login-form *")) {
    if (e.parentElement && e.parentElement.closest(".tabela-rolagem, .chat-mensagens")) continue;
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(e).visibility === "hidden") continue;
    if (r.right > L + 1 || r.left < -1) cortados.push(e.tagName.toLowerCase() + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/)[0] : "") + " (" + Math.round(r.left) + " a " + Math.round(r.right) + " px)");
  }
  const erro = document.querySelector("[role=alert]");
  const titulo = document.querySelector("main h1, .login-form h1");
  return { largura: L, rolagem: document.documentElement.scrollWidth - L, cortados: [...new Set(cortados)].slice(0, 8), erro: erro ? erro.innerText.trim() : null, titulo: titulo ? titulo.innerText.trim() : null };
})()`;

// ---------- início ----------
const saude = await requisicao("GET", "/saude").catch(e => ({ status: 0, dados: e.message }));
if (saude.status !== 200) {
  console.error(`A API não respondeu em /api/saude (${saude.status}). Suba o MedAgenda com docker compose antes de rodar.`);
  process.exit(2);
}
const inicioBateria = new Date();
console.log(`Bateria de interface iniciada em ${dataLocal(inicioBateria)} ${horaLocal(inicioBateria)} contra ${WEB}`);
const chrome = await Navegador.abrir(CHROME, 9333);
ambiente = `${chrome.versao} sem janela (headless), Windows 11, 1280 × 800 salvo indicação no caso`;
await chrome.tamanho(1280, 800);

// ======================= RNF04 — login =======================
await caso({
  id: "CT-118", requisitos: "RNF04, RNF07",
  titulo: "Login acessível: nomes, contraste, ordem de foco e uso só pelo teclado",
  tecnica: "Verificação WCAG 2.1 AA (critérios 1.4.3, 2.1.1, 2.4.3, 2.4.7, 4.1.2 e 4.1.3) pela árvore de acessibilidade do navegador",
  precondicoes: "Nenhuma sessão aberta; Chrome 1280 × 800.",
  passos: [
    "Abrir /login e listar os controles com o nome acessível calculado pelo navegador",
    "Medir o contraste de todos os textos visíveis",
    "A partir do topo, percorrer a tela com Tab, registrando a ordem e o indicador de foco",
    "Só pelo teclado: digitar o e-mail de ana.souza com senha errada e enviar com Enter",
    "Só pelo teclado: apagar a senha, digitar a correta e enviar com Enter",
  ],
  esperado: "E-mail, Senha e Entrar com nome acessível; todo texto com contraste mínimo de 4,5:1 (3:1 se grande); ordem de foco E-mail → Senha → Entrar, sempre com indicador visível; a senha errada mostra \"E-mail ou senha inválidos\" em região de alerta (role=alert) e o foco continua no formulário; com a senha certa abre a tela inicial.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  await sair(nav);
  await abrir(nav, "/login");
  const { controles } = await inspecaoBasica(nav, ev, "Tela de login");
  ev.verificar(["E-mail", "Senha", "Entrar"].every(n => controles.some(c => c.nome === n)), "E-mail, Senha ou Entrar sem o nome esperado");
  const ordem = await ordemDeFoco(nav, 8);
  ev.obtido(`Ordem de foco: ${fmtOrdem(ordem)}; paradas sem indicador visível: ${semIndicador(ordem).length}.`);
  const tres = ordem.slice(0, 3).map(f => f.id || f.texto);
  ev.verificar(tres.join(",") === "email,senha,Entrar", `ordem de foco ${tres.join(" → ")}`);
  ev.verificar(semIndicador(ordem).length === 0, `foco sem indicador em ${fmtOrdem(semIndicador(ordem))}`);
  await ev.foto(nav, "login-1280");

  await tirarFoco(nav);
  await tabAte(nav, /^email$/);
  await nav.digitar(CONTAS.ana[0]);
  await nav.tecla("Tab");
  const errada = "Errada@2026";
  await nav.digitar(errada);
  await nav.tecla("Enter");
  await nav.esperar("document.querySelector('[role=alert]')");
  const alerta = await nav.avaliar("document.querySelector('[role=alert]').innerText.trim()");
  const foco = await focoAtual(nav);
  await ev.foto(nav, "login-senha-errada");
  ev.obtido(`Senha errada enviada com Enter: alerta "${alerta}" em role=alert; foco ficou em ${foco ? foco.id || foco.texto : "nenhum elemento"}.`);
  ev.verificar(alerta === "E-mail ou senha inválidos", `mensagem de senha errada: "${alerta}"`);
  if (!foco || foco.id !== "senha") { await tirarFoco(nav); await tabAte(nav, /^senha$/); }
  for (let i = 0; i < errada.length; i++) await nav.tecla("Backspace");
  await nav.digitar(CONTAS.ana[1]);
  await nav.tecla("Enter");
  await nav.esperar("location.pathname === '/' && document.querySelector('main.conteudo h1')", 15000);
  await pronta(nav);
  const titulo = await nav.avaliar("document.querySelector('main.conteudo h1').innerText.trim()");
  ev.obtido(`Senha correta enviada com Enter: tela inicial aberta ("${titulo}").`);
});

// ======================= RNF04 — agendar consulta =======================
{
  const dia = proximoDia([1, 2, 3, 4, 5], 4);
  const diaISO = dataLocal(dia);
  const digitos = `${d2(dia.getDate())}${d2(dia.getMonth() + 1)}${dia.getFullYear()}`;
  await caso({
    id: "CT-119", requisitos: "RNF04, RN07",
    titulo: "Agendar consulta só pelo teclado, com nomes acessíveis, contraste e foco visível",
    tecnica: "Verificação WCAG 2.1 AA (1.4.3, 2.1.1, 2.4.3, 2.4.7, 4.1.2) num fluxo completo de agendamento",
    precondicoes: "Dados iniciais; paciente carlos.lima (uma consulta futura); Chrome 1280 × 800.",
    passos: [
      "Entrar como carlos.lima e abrir Agendar consulta",
      `Só pelo teclado: Tab até Médico e escolher Dra. Helena Costa com a seta para baixo; Tab até Data e digitar ${dataBR(dia)}`,
      "Com os horários livres na tela, listar os nomes acessíveis e medir o contraste",
      "Tab até o primeiro horário livre e acionar com Enter; conferir se o horário escolhido é informado como selecionado à tecnologia assistiva",
      "Tab até Confirmar agendamento e acionar com Enter",
      "Conferir o indicador de foco de cada parada e, pela API, a consulta criada",
    ],
    esperado: "Todos os campos e botões com nome acessível; contraste mínimo atendido; o agendamento é concluído só com o teclado, com foco sempre visível; o horário escolhido é exposto como selecionado (por exemplo aria-pressed=\"true\"), não só pela cor; a consulta é criada para o dia e horário escolhidos e aparece a mensagem de sucesso.",
  }, async ev => {
    const nav = chrome;
    await nav.tamanho(1280, 800);
    await entrar(nav, "carlos");
    await abrir(nav, "/consultas/nova");
    const caminho = [];
    await tirarFoco(nav);
    let r = await tabAte(nav, /^medico$/);
    caminho.push(...r.caminho);
    let medico = "";
    for (let i = 0; i < 12 && !/Helena/.test(medico); i++) {
      await nav.tecla("ArrowDown");
      medico = await nav.avaliar("document.querySelector('#medico').selectedOptions[0].text");
    }
    ev.verificar(/Helena/.test(medico), `seta para baixo não chegou à Dra. Helena (ficou "${medico}")`);
    r = await tabAte(nav, /^data$/);
    caminho.push(...r.caminho);
    await nav.teclarTexto(digitos);
    const valorData = await nav.avaliar("document.querySelector('#data').value");
    ev.verificar(valorData === diaISO, `data digitada ficou "${valorData}" (esperado ${diaISO})`);
    await nav.esperar("document.querySelector('.horarios .horario') || document.querySelector('.cartao .vazio:not(:first-child)')", 10000);
    await espera(400);
    await inspecaoBasica(nav, ev, "Tela Agendar consulta (com horários)");
    await ev.foto(nav, "agendar-horarios");
    r = await tabAte(nav, /^\d{2}:\d{2}$/);
    caminho.push(...r.caminho);
    const horario = r.alvo.texto;
    await nav.tecla("Enter");
    const classe = await nav.avaliar("document.activeElement.className");
    const ax = await nomeDe(nav, ".horario.escolhido");
    const estado = ax ? Object.entries(ax.estados).filter(([k]) => ["pressed", "checked", "selected"].includes(k)) : [];
    const anunciado = estado.some(([, v]) => v === true || v === "true");
    ev.obtido(`Horário ${horario} escolhido com Enter: classe "${classe}"; na árvore de acessibilidade o botão é ${ax ? `${ax.papel} "${ax.nome}"` : "(não encontrado)"} com estados ${estado.length ? estado.map(([k, v]) => `${k}=${v}`).join(", ") : "nenhum (sem pressed, checked ou selected)"}.`);
    ev.verificar(anunciado, `horário escolhido indicado só pela cor: nenhum estado selecionado exposto (aria-pressed/aria-checked ausentes)`);
    r = await tabAte(nav, /Confirmar agendamento/);
    caminho.push(...r.caminho);
    await ev.foto(nav, "agendar-foco-confirmar");
    await nav.tecla("Enter");
    await nav.esperar(String.raw`/^\/consultas\/[0-9a-f]{24}$/.test(location.pathname)`, 15000);
    await pronta(nav);
    const msg = await nav.avaliar("(document.querySelector('[role=status]') || {}).innerText || ''");
    const id = await nav.avaliar("location.pathname.split('/').pop()");
    await ev.foto(nav, "agendar-sucesso");
    const c = (await api("carlos", "GET", `/consultas/${id}`)).dados;
    const sem = semIndicador(caminho);
    ev.obtido(`Paradas de foco no fluxo: ${fmtOrdem(caminho)}; sem indicador visível: ${sem.length}.`);
    ev.obtido(`Consulta criada só com o teclado: ${dataHoraBR(c.inicio)} com ${c.medico?.nome}, situação ${c.status}; mensagem "${normal(msg)}".`);
    ev.verificar(sem.length === 0, `foco sem indicador visível em ${fmtOrdem(sem)}`);
    ev.verificar(dataHoraBR(c.inicio) === `${dataBR(dia)} ${horario}`, `consulta criada em ${dataHoraBR(c.inicio)}, escolhido ${dataBR(dia)} ${horario}`);
    ev.verificar(/agendada com sucesso/i.test(msg), "sem mensagem de sucesso");
  });
}

// ======================= RNF04 — notificações =======================
await caso({
  id: "CT-120", requisitos: "RNF04",
  titulo: "Notificações acessíveis: nome do sino, contraste e marcação só pelo teclado",
  tecnica: "Verificação WCAG 2.1 AA (1.4.3, 2.1.1, 2.4.7, 4.1.2)",
  precondicoes: "Dados iniciais; ana.souza com notificações não lidas; Chrome 1280 × 800.",
  passos: [
    "Entrar como ana.souza e abrir Notificações",
    "Listar os nomes acessíveis (inclusive o botão do sino no topo) e medir o contraste",
    "Percorrer a tela com Tab registrando o indicador de foco",
    "Só pelo teclado: Tab até o primeiro \"Marcar como lida\" e acionar com Enter",
    "Só pelo teclado: Tab até \"Somente não lidas\", marcar e desmarcar com a barra de espaço",
  ],
  esperado: "Todos os botões com nome que diga a ação — o sino, por exemplo, \"Notificações, 14 não lidas\", e não só um número; contraste mínimo atendido; notificação marcada e filtro alternado só pelo teclado; foco sempre visível.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  await entrar(nav, "ana");
  await abrir(nav, "/notificacoes");
  await inspecaoBasica(nav, ev, "Tela Notificações");
  const sino = await nomeDe(nav, ".sino");
  ev.obtido(`Botão do sino: papel ${sino.papel}, nome acessível "${sino.nome}".`);
  ev.verificar(/notifica/i.test(sino.nome), `o botão do sino tem nome acessível "${sino.nome}", que não diz a função`);
  const ordem = await ordemDeFoco(nav, 80);
  ev.obtido(`Tab percorreu ${ordem.length} paradas; sem indicador visível: ${semIndicador(ordem).length}.`);
  ev.verificar(semIndicador(ordem).length === 0, `foco sem indicador em ${fmtOrdem(semIndicador(ordem))}`);
  const antes = await nav.avaliar("document.querySelectorAll('.notificacao.nao-lida').length");
  await tirarFoco(nav);
  await tabAte(nav, /^Marcar como lida$/, 80);
  await nav.tecla("Enter");
  await nav.esperar(`document.querySelectorAll('.notificacao.nao-lida').length === ${antes - 1}`, 8000).catch(() => {});
  const depois = await nav.avaliar("document.querySelectorAll('.notificacao.nao-lida').length");
  ev.obtido(`"Marcar como lida" acionado com Enter: não lidas na lista ${antes} → ${depois}.`);
  ev.verificar(depois === antes - 1, "marcar como lida pelo teclado não funcionou");
  await tirarFoco(nav);
  await tabAte(nav, /Somente não lidas/, 80);
  await nav.tecla(" ");
  await espera(800);
  const marcado = await nav.avaliar("document.querySelector('.cabecalho-pagina input[type=checkbox]').checked");
  await ev.foto(nav, "notificacoes-filtro");
  await nav.tecla(" ");
  await espera(800);
  const desmarcado = !(await nav.avaliar("document.querySelector('.cabecalho-pagina input[type=checkbox]').checked"));
  ev.obtido(`"Somente não lidas" com a barra de espaço: marcou ${marcado ? "sim" : "não"}, desmarcou ${desmarcado ? "sim" : "não"}.`);
  ev.verificar(marcado && desmarcado, "filtro não alternou pelo teclado");
});

// ======================= RNF04 — assistente virtual =======================
await caso({
  id: "CT-121", requisitos: "RNF04",
  titulo: "Assistente virtual acessível: nomes, contraste, região viva e uso só pelo teclado",
  tecnica: "Verificação WCAG 2.1 AA (1.4.3, 2.1.1, 2.4.7, 4.1.2, 4.1.3)",
  precondicoes: "Dados iniciais; ana.souza; Chrome 1280 × 800.",
  passos: [
    "Entrar como ana.souza e abrir Assistente virtual",
    "Só pelo teclado: Tab até a sugestão \"Quais médicos atendem aqui?\" e acionar com Enter",
    "Só pelo teclado: Tab até o campo de mensagem, digitar \"Qual o horário de funcionamento?\" e enviar com Enter",
    "Com as respostas na tela, listar os nomes acessíveis, medir o contraste e conferir se a área de mensagens é uma região viva (aria-live)",
    "Registrar o indicador de foco das paradas",
  ],
  esperado: "As duas perguntas enviadas e respondidas só com o teclado; campo de mensagem e botões com nome acessível; contraste mínimo atendido (inclusive nos balões); respostas anunciadas por região viva; foco sempre visível.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  await entrar(nav, "ana");
  await abrir(nav, "/assistente");
  const contar = "document.querySelectorAll('.balao').length";
  const pronto = n => `document.querySelectorAll('.balao').length >= ${n} && ![...document.querySelectorAll('.balao')].some(b => b.innerText.startsWith('Digitando'))`;
  const caminho = [];
  const n0 = await nav.avaliar(contar);
  await tirarFoco(nav);
  let r = await tabAte(nav, /Quais médicos atendem aqui\?/, 80);
  caminho.push(...r.caminho);
  await nav.tecla("Enter");
  await nav.esperar(pronto(n0 + 2), 10000);
  const resposta1 = await nav.avaliar("[...document.querySelectorAll('.balao-ASSISTENTE')].at(-1).innerText.trim()");
  r = await tabAte(nav, /Escreva sua pergunta/, 20);
  caminho.push(...r.caminho);
  await nav.digitar("Qual o horário de funcionamento?");
  await nav.tecla("Enter");
  await nav.esperar(pronto(n0 + 4), 10000);
  const resposta2 = await nav.avaliar("[...document.querySelectorAll('.balao-ASSISTENTE')].at(-1).innerText.trim()");
  ev.obtido(`Sugestão acionada com Enter → resposta: "${normal(resposta1).slice(0, 90)}…". Pergunta digitada e enviada com Enter → resposta: "${normal(resposta2).slice(0, 90)}…".`);
  await inspecaoBasica(nav, ev, "Tela Assistente virtual (com conversa)");
  const vivo = await nav.avaliar("document.querySelector('.chat-mensagens').getAttribute('aria-live')");
  const campo = await nomeDe(nav, ".chat-entrada input");
  ev.obtido(`Área de mensagens com aria-live="${vivo}". Campo de mensagem: ${campo.papel} "${campo.nome}".`);
  ev.verificar(vivo === "polite" || vivo === "assertive", "área de mensagens sem região viva");
  const sem = semIndicador(caminho);
  ev.obtido(`Paradas de foco no fluxo: ${caminho.length}; sem indicador visível: ${sem.length}.`);
  ev.verificar(sem.length === 0, `foco sem indicador em ${fmtOrdem(sem)}`);
  const rotuloVisivel = await nav.avaliar("!!document.querySelector('label[for]') && [...document.querySelectorAll('label')].some(l => l.control === document.querySelector('.chat-entrada input'))");
  if (!rotuloVisivel) ev.observar("O campo de mensagem não tem rótulo visível: o nome acessível vem do placeholder, que some quando o usuário começa a digitar. Atende ao requisito de nome acessível, mas é recomendável um rótulo (WCAG 3.3.2).");
  await ev.foto(nav, "assistente-conversa");
});

// ======================= RNF05 — navegadores e larguras =======================
const TELAS_PACIENTE = [["/", "inicio"], ["/consultas", "minhas-consultas"], ["/consultas/nova", "agendar"], ["/notificacoes", "notificacoes"], ["/assistente", "assistente"], ["/perfil", "perfil"]];
const TELAS_EQUIPE = [["/", "inicio"], ["/consultas", "agenda"], ["/pacientes", "pacientes"], ["/pacientes/novo", "nova-ficha"], ["/relatorios", "relatorios"]];

async function bateriaTelas(nav, ev, prefixo, completo) {
  const achados = [];
  const menu = {};
  let telas = 0;
  for (const [larg, alt] of [[1280, 800], [390, 844]]) {
    await nav.tamanho(larg, alt);
    const registrar = async (quem, rota, nome) => {
      const r = await nav.avaliar(SCRIPT_LAYOUT);
      await ev.foto(nav, `${prefixo}-${larg}-${quem}-${nome}`);
      telas++;
      const p = [];
      if (r.rolagem > 1) p.push(`rolagem horizontal de ${r.rolagem} px`);
      if (r.cortados.length) p.push(`elementos fora da tela: ${r.cortados.join(", ")}`);
      if (r.erro) p.push(`mensagem de erro "${r.erro}"`);
      if (!r.titulo) p.push("tela sem título");
      if (p.length) achados.push(`${prefixo} ${larg} px, ${quem} ${rota}: ${p.join("; ")}`);
    };
    await sair(nav);
    await abrir(nav, "/login");
    await registrar("anonimo", "/login", "login");
    await entrar(nav, "ana");
    for (const [rota, nome] of completo ? TELAS_PACIENTE : TELAS_PACIENTE.slice(0, 4)) {
      await abrir(nav, rota);
      await registrar("paciente", rota, nome);
    }
    if (larg === 390) {
      const fechado = await nav.avaliar("({ botao: getComputedStyle(document.querySelector('.botao-menu')).display !== 'none', lateral: Math.round(document.querySelector('.lateral').getBoundingClientRect().right) })");
      await nav.clicar(".botao-menu");
      await espera(500);
      const aberto = await nav.avaliar("Math.round(document.querySelector('.lateral').getBoundingClientRect().left)");
      await ev.foto(nav, `${prefixo}-390-paciente-menu-aberto`);
      await nav.clicar(".lateral nav a[href='/consultas']");
      await espera(600);
      const depois = await nav.avaliar("({ rota: location.pathname, lateral: Math.round(document.querySelector('.lateral').getBoundingClientRect().right) })");
      Object.assign(menu, { botaoVisivel: fechado.botao, fechadoForaDaTela: fechado.lateral <= 0, abriu: aberto >= 0, navegou: depois.rota === "/consultas", fechouAposEscolha: depois.lateral <= 0 });
      if (!(menu.botaoVisivel && menu.fechadoForaDaTela && menu.abriu && menu.navegou && menu.fechouAposEscolha)) achados.push(`${prefixo} 390 px: menu lateral ${JSON.stringify(menu)}`);
    }
    await entrar(nav, "joana");
    for (const [rota, nome] of completo ? TELAS_EQUIPE : TELAS_EQUIPE.slice(0, 2)) {
      await abrir(nav, rota);
      await registrar("secretaria", rota, nome);
    }
  }
  await nav.tamanho(1280, 800);
  return { achados, menu, telas };
}

await caso({
  id: "CT-122", requisitos: "RNF05",
  titulo: "Interface no Chrome em 1280 px e 390 px de largura",
  tecnica: "Teste de compatibilidade por partição (navegador × largura de tela)",
  precondicoes: "Dados iniciais; contas ana.souza e joana.lima; Chrome atual; Edge atual como verificação complementar (mesmo motor do Chrome).",
  passos: [
    "Em 1280 × 800 e em 390 × 844: abrir login; como paciente, Início, Minhas consultas, Agendar, Notificações, Assistente e Perfil; como secretária, Início, Agenda, Pacientes, Nova ficha e Relatórios",
    "Em cada tela: verificar rolagem horizontal da página, elementos fora da área visível, título e ausência de erro; registrar a tela",
    "Em 390 px: abrir o menu pelo botão ☰, escolher Minhas consultas e conferir se o menu fecha",
    "Repetir login, Início, Minhas consultas, Agendar, Notificações, Início e Agenda da secretária no Edge",
  ],
  esperado: "Todas as telas carregam sem erro, sem rolagem horizontal da página e sem conteúdo cortado nas duas larguras; em 390 px o menu lateral fica escondido, abre pelo botão e fecha depois da escolha.",
}, async ev => {
  const r = await bateriaTelas(chrome, ev, "chrome", true);
  ev.obtido(`Chrome (${chrome.versao}): ${r.telas} telas verificadas; problemas: ${r.achados.length ? r.achados.join(" | ") : "nenhum"}. Menu em 390 px: botão visível ${r.menu.botaoVisivel ? "sim" : "não"}, abre ${r.menu.abriu ? "sim" : "não"}, fecha após a escolha ${r.menu.fechouAposEscolha ? "sim" : "não"}.`);
  ev.verificar(r.achados.length === 0, r.achados.join(" | "));
  if (fs.existsSync(EDGE)) {
    const edge = await Navegador.abrir(EDGE, 9334);
    try {
      const e = await bateriaTelas(edge, ev, "edge", false);
      ev.obtido(`Edge (${edge.versao}), verificação complementar: ${e.telas} telas; problemas: ${e.achados.length ? e.achados.join(" | ") : "nenhum"}.`);
      ev.verificar(e.achados.length === 0, e.achados.join(" | "));
    } finally {
      await edge.fechar();
    }
  } else {
    ev.observar("Edge não encontrado; verificação complementar não feita.");
  }
});

await caso({
  id: "CT-123", requisitos: "RNF05",
  titulo: "Interface no Firefox em 1280 px e 390 px de largura",
  tecnica: "Teste de compatibilidade por partição (navegador × largura de tela)",
  precondicoes: "Firefox atual instalado; dados iniciais; contas ana.souza e joana.lima.",
  passos: [
    "No Firefox, com a janela em 1280 px de largura, repetir as telas do CT-122 (paciente e secretária)",
    "Ativar o modo de design responsivo (Ctrl+Shift+M) em 390 × 844 e repetir as mesmas telas",
    "Em 390 px, abrir o menu pelo botão ☰, escolher Minhas consultas e conferir se o menu fecha",
    "Registrar uma captura por tela e anotar qualquer diferença em relação ao Chrome",
  ],
  esperado: "Mesmo comportamento do CT-122: telas sem erro, sem rolagem horizontal e sem conteúdo cortado; menu funcionando em 390 px.",
  ambiente: "Firefox (não disponível no computador de testes)",
}, async () => {
  const ff = FIREFOX.find(p => fs.existsSync(p));
  if (!ff) throw new Bloqueado("Firefox não está instalado no computador de testes. O caso deve ser executado manualmente, pelos passos acima, num computador com a versão atual do Firefox.");
  throw new Bloqueado(`Firefox encontrado em ${ff}, mas esta automação usa o protocolo do Chrome; executar os passos manualmente e registrar o resultado.`);
});

// ======================= RNF07 — mensagens de erro =======================
{
  const dia = proximoDia([1, 3, 5], 3);
  await caso({
    id: "CT-124", requisitos: "RNF07, RN10",
    titulo: "Mensagens de erro claras e visíveis perto da ação ou do campo",
    tecnica: "Suposição de erro (ações inválidas comuns) com verificação de posição da mensagem",
    precondicoes: "Dados iniciais; luiza.costa sem consultas com a Dra. Marina; joana.lima; token da ana.souza vencido, assinado com a chave do ambiente de teste.",
    passos: [
      `Celular (390 × 844), como luiza.costa: Agendar consulta com Dra. Marina Duarte em ${dataBR(dia)}, tipo Retorno, e clicar em Confirmar agendamento sem escolher horário`,
      "Escolher o primeiro horário e confirmar (retorno sem consulta anterior com a médica)",
      "Computador (1280 × 800), como joana.lima: Novo paciente com nome \"Jo\", CPF \"123\" e telefone \"12\"; salvar",
      "Abrir /consultas com a sessão vencida",
      "Em cada caso, registrar o texto da mensagem, se aparece na área visível sem rolar e se o campo com problema fica identificado",
    ],
    esperado: "Mensagens em português que dizem o que corrigir, exibidas na área visível junto do botão ou do campo que causou o erro; campos inválidos identificados (por exemplo aria-invalid e texto ao lado do campo); sessão vencida explicada na tela de login (\"Sessão expirada. Faça login novamente\").",
  }, async ev => {
    const nav = chrome;
    const medicos = (await api("luiza", "GET", "/medicos")).dados;
    const marina = medicos.find(m => /Marina/.test(m.nome));
    await nav.tamanho(390, 844);
    await entrar(nav, "luiza");
    await abrir(nav, "/consultas/nova");
    await nav.preencher("#medico", marina._id);
    await nav.preencher("#data", dataLocal(dia));
    await nav.preencher("#tipo", "RETORNO");
    await nav.esperar("document.querySelector('.horarios .horario')", 10000);
    await nav.clicar("form button.botao");
    await nav.esperar("document.querySelector('[role=alert]')");
    const m1 = await nav.avaliar(SCRIPT_POSICAO_ALERTA);
    await ev.foto(nav, "390-sem-horario");
    await nav.clicar(".horarios .horario");
    await nav.clicar("form button.botao");
    await nav.esperar(`document.querySelector('[role=alert]') && document.querySelector('[role=alert]').innerText.trim().replace(/\\s+/g, ' ') !== ${JSON.stringify(m1.texto)}`, 10000);
    const m2 = await nav.avaliar(SCRIPT_POSICAO_ALERTA);
    await ev.foto(nav, "390-retorno-recusado");
    await nav.avaliar("window.scrollTo(0, 0)");
    await ev.foto(nav, "390-mensagem-no-topo");
    ev.obtido(`Celular, sem horário: "${m1.texto}" — ${m1.visivel ? "visível" : "fora da área visível"} após o clique (mensagem a ${m1.topo} px do topo; tela de ${m1.alturaTela} px; ${m1.distancia} px do botão).`);
    ev.obtido(`Celular, retorno sem consulta anterior: "${m2.texto}" — ${m2.visivel ? "visível" : "fora da área visível"} após o clique (${m2.topo} px; ${m2.distancia} px do botão).`);
    ev.verificar(m1.visivel, `mensagem "${m1.texto}" fica fora da área visível no celular`);
    ev.verificar(m2.visivel, `mensagem "${m2.texto}" fica fora da área visível no celular`);

    await nav.tamanho(1280, 800);
    await entrar(nav, "joana");
    await abrir(nav, "/pacientes/novo");
    await nav.preencher("#nome", "Jo");
    await nav.preencher("#cpf", "123");
    await nav.preencher("#nasc", "1990-05-20");
    await nav.preencher("#tel", "12");
    await nav.clicar("form button.botao");
    await nav.esperar("document.querySelector('[role=alert]')", 10000);
    const m3 = await nav.avaliar(SCRIPT_POSICAO_ALERTA);
    const campos = await nav.avaliar(String.raw`["nome", "cpf", "tel"].map(id => { const e = document.getElementById(id); const d = e.getAttribute("aria-describedby"); const vizinho = e.parentElement.querySelector("small, .erro-campo"); return { id, invalido: e.getAttribute("aria-invalid") === "true", descricao: d ? (document.getElementById(d.split(" ")[0]) || {}).innerText || null : null, textoAoLado: vizinho ? vizinho.innerText.trim() : null }; })`);
    await ev.foto(nav, "1280-ficha-invalida");
    await nav.avaliar("window.scrollTo(0, 0)");
    await ev.foto(nav, "1280-ficha-mensagem-no-topo");
    ev.obtido(`Ficha inválida: "${m3.texto}" — ${m3.visivel ? "visível" : "fora da área visível"} após o clique em Salvar (${m3.topo} px; ${m3.distancia} px do botão). Campos: ${campos.map(c => `${c.id} ${c.invalido ? "marcado como inválido" : "sem marcação de erro"}${c.textoAoLado ? ` (texto ao lado: "${c.textoAoLado}")` : ""}`).join("; ")}.`);
    ev.verificar(m3.visivel, "mensagem da ficha fica fora da área visível ao salvar");
    ev.verificar(campos.every(c => c.invalido), `campos com erro não identificados (${campos.filter(c => !c.invalido).map(c => c.id).join(", ")})`);

    const s = await sessao("ana");
    const payload = JSON.parse(Buffer.from(s.token.split(".")[1], "base64url").toString());
    const agora = Math.floor(Date.now() / 1000);
    const vencido = tokenAssinado({ ...payload, iat: agora - 9 * 3600, exp: agora - 3600 }, SEGREDO_JWT);
    await sair(nav);
    await nav.avaliar(`localStorage.setItem("medagenda.token", ${JSON.stringify(vencido)}); localStorage.setItem("medagenda.usuario", ${JSON.stringify(JSON.stringify(s.usuario))})`);
    await nav.ir(`${WEB}/consultas`);
    await nav.esperar("location.pathname === '/login' && document.querySelector('.login-form h1')", 15000);
    await espera(500);
    const textoLogin = normal(await nav.avaliar("document.querySelector('.login-form').innerText"));
    const avisou = /sess[aã]o (expirada|encerrada)|fa[cç]a login novamente/i.test(textoLogin);
    await ev.foto(nav, "sessao-vencida");
    ev.obtido(`Sessão vencida: o sistema voltou para /login ${avisou ? "com" : "sem"} aviso de sessão expirada (texto da tela: "${textoLogin.slice(0, 120)}…").`);
    ev.verificar(avisou, "sessão vencida leva ao login sem nenhuma explicação");
  });
}

// ======================= RN19 — datas e valores na interface =======================
await caso({
  id: "CT-125", requisitos: "RN19",
  titulo: "Datas, horas e valores exibidos na interface no formato e fuso corretos",
  tecnica: "Particionamento por tela (lista, detalhe, início, notificações) comparado à hora de Brasília calculada da API",
  precondicoes: "Dados iniciais; ana.souza com consultas futuras.",
  passos: [
    "Pela API, pegar a próxima consulta ativa da ana.souza e calcular data e hora de Brasília",
    "Na interface, como ana.souza: conferir a tela Início, a lista Minhas consultas, o detalhe da consulta e a lista de Notificações",
    "Comparar data, hora e valor exibidos com o esperado",
  ],
  esperado: "Em todas as telas, data e hora de Brasília no formato dd/mm/aaaa hh:mm (sem vírgula, sem hora UTC) e valor no formato R$ 200,00.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  const minhas = (await api("ana", "GET", "/consultas")).dados;
  const alvo = minhas.filter(c => ["AGENDADA", "CONFIRMADA"].includes(c.status) && new Date(c.inicio) > Date.now())
    .sort((a, b) => new Date(a.inicio) - new Date(b.inicio))[0];
  const esperadoDH = dataHoraBR(alvo.inicio), esperadoValor = dinheiro(alvo.valor);
  ev.obtido(`Consulta de referência: ${alvo.medico?.nome}, ${esperadoDH} (Brasília), ${esperadoValor}.`);
  await entrar(nav, "ana");
  const noInicio = await nav.avaliar(String.raw`[...document.querySelectorAll("main strong, main td")].map(e => e.innerText.trim()).filter(t => /\d{2}\/\d{2}\/\d{4}/.test(t))`);
  await ev.foto(nav, "inicio");
  await abrir(nav, "/consultas");
  const linhas = await nav.avaliar(`[...document.querySelectorAll("tbody tr")].map(tr => { const a = tr.querySelector("a[href^='/consultas/']"); return { link: a ? a.getAttribute("href") : null, celulas: [...tr.querySelectorAll("td")].map(td => td.innerText.trim()) }; })`);
  await ev.foto(nav, "minhas-consultas");
  const linha = linhas.find(l => l.link === `/consultas/${alvo._id}`) || linhas.find(l => l.celulas.some(c => c.startsWith(esperadoDH.slice(0, 10))) && l.celulas.some(c => c.includes((alvo.medico?.nome || "").split(" ").slice(-1)[0])));
  const naLista = linha ? normal(linha.celulas[0]) : "(linha não encontrada)";
  const valorLista = linha ? normal(linha.celulas.find(c => c.includes("R$"))) : "";
  await abrir(nav, `/consultas/${alvo._id}`);
  const noDetalhe = normal(await nav.avaliar("document.querySelector('main h1').innerText")).replace(/^Consulta de /, "");
  await ev.foto(nav, "detalhe");
  await abrir(nav, "/notificacoes");
  const naNotificacao = normal(await nav.avaliar("(document.querySelector('.notificacao-corpo .suave') || {}).innerText || ''"));
  await ev.foto(nav, "notificacoes");
  const casos = [
    ["Minhas consultas (lista)", naLista, esperadoDH],
    ["Detalhe da consulta (título)", noDetalhe, esperadoDH],
    ["Início (próximas consultas)", normal(noInicio.find(t => t.startsWith(esperadoDH.slice(0, 10))) || noInicio[0] || "(sem data na tela)"), esperadoDH],
  ];
  for (const [tela, obtido, esperado] of casos) {
    ev.obtido(`${tela}: "${obtido}" (esperado "${esperado}").`);
    ev.verificar(obtido === esperado, `${tela} mostra "${obtido}" em vez de "${esperado}"`);
  }
  ev.obtido(`Notificações (data de envio): "${naNotificacao}".`);
  ev.verificar(FORMATO_RN19.test(naNotificacao), `Notificações mostram "${naNotificacao}", fora do formato dd/mm/aaaa hh:mm`);
  ev.obtido(`Valor na lista: "${valorLista}" (esperado "${esperadoValor}").`);
  ev.verificar(valorLista === esperadoValor, `valor "${valorLista}"`);
});

// ======================= RN15 — contador do sino =======================
await caso({
  id: "CT-126", requisitos: "RN15",
  titulo: "Contador do sino acompanha na hora as notificações marcadas como lidas",
  tecnica: "Transição de estado (não lidas → lida → todas lidas) comparando tela e API",
  precondicoes: "Dados iniciais; ana.souza com notificações não lidas.",
  passos: [
    "Pela API, contar as não lidas da ana.souza",
    "Entrar como ana.souza, abrir Notificações e anotar o número no sino",
    "Clicar em \"Marcar como lida\" na primeira notificação e anotar o sino e a API",
    "Clicar em \"Marcar todas como lidas\" e anotar o sino e a API",
    "Recarregar a página e anotar o sino",
  ],
  esperado: "O número do sino é sempre igual ao de não lidas: cai 1 logo depois de marcar uma e some (zero) logo depois de marcar todas, sem precisar recarregar.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  const contagem = async () => (await api("ana", "GET", "/notificacoes/contagem")).dados.naoLidas;
  const sino = () => nav.avaliar("Number((document.querySelector('.sino-contador') || {}).innerText || 0)");
  const n0 = await contagem();
  await entrar(nav, "ana");
  await abrir(nav, "/notificacoes");
  const s0 = await sino();
  const sub0 = await nav.avaliar("document.querySelector('.cabecalho-pagina .sub').innerText");
  await nav.clicar(".notificacao.nao-lida button");
  await nav.esperar(`document.querySelector('.cabecalho-pagina .sub').innerText !== ${JSON.stringify(sub0)}`, 8000);
  await espera(800);
  const s1 = await sino(), n1 = await contagem();
  await ev.foto(nav, "apos-marcar-uma");
  await nav.clicar(".cabecalho-pagina .acoes .botao");
  await nav.esperar("document.querySelector('[role=status]')", 8000);
  await espera(800);
  const s2 = await sino(), n2 = await contagem();
  const msg = await nav.avaliar("document.querySelector('[role=status]').innerText.trim()");
  await ev.foto(nav, "apos-marcar-todas");
  await nav.recarregar();
  await pronta(nav);
  const s3 = await sino();
  await ev.foto(nav, "apos-recarregar");
  ev.obtido(`Início: API ${n0} não lidas, sino ${s0}. Após marcar uma: API ${n1}, sino ${s1}. Após "Marcar todas como lidas" (mensagem "${msg}"): API ${n2}, sino ${s2}. Após recarregar: sino ${s3}.`);
  ev.verificar(s0 === n0, `sino inicial ${s0}, API ${n0}`);
  ev.verificar(s1 === n1, `após marcar uma, o sino continuou em ${s1} (API ${n1})`);
  ev.verificar(s2 === n2, `após marcar todas, o sino continuou em ${s2} (API ${n2})`);
  if (n2 > 0) ev.observar(`Depois de "Marcar todas como lidas" ainda restaram ${n2} não lidas na API (mesmo defeito do CT-080).`);
});

// ======================= RNF06 — duplo clique e recarga =======================
{
  const dia = proximoDia([2, 4], 7);
  const diaISO = dataLocal(dia);
  await caso({
    id: "CT-127", requisitos: "RNF06",
    titulo: "Duplo clique em Confirmar agendamento e recarga da página não duplicam a consulta",
    tecnica: "Suposição de erro (ação repetida pelo usuário)",
    precondicoes: `Dados iniciais; joana.lima; paciente Roberto com uma consulta futura; Dr. Ricardo Alves com horário livre em ${dataBR(dia)}.`,
    passos: [
      `Como joana.lima, em Agendar consulta, escolher Roberto, Dr. Ricardo Alves, ${dataBR(dia)} e o primeiro horário livre`,
      "Dar duplo clique em Confirmar agendamento, contando as requisições POST /api/consultas enviadas pela página",
      "Na tela de detalhe aberta, recarregar a página (F5)",
      "Pela API, listar as consultas do Roberto com o Dr. Ricardo nesse dia",
    ],
    esperado: "Uma única requisição de agendamento e uma única consulta criada; a recarga não reenvia nada.",
  }, async ev => {
    const nav = chrome;
    await nav.tamanho(1280, 800);
    const roberto = (await api("joana", "GET", "/pacientes?busca=Roberto")).dados[0];
    const ricardo = (await api("joana", "GET", "/medicos")).dados.find(m => /Ricardo/.test(m.nome));
    await entrar(nav, "joana");
    await abrir(nav, "/consultas/nova");
    await nav.preencher("#busca", "Roberto");
    await nav.esperar(`[...document.querySelectorAll('#paciente option')].some(o => o.value === ${JSON.stringify(roberto._id)})`, 10000);
    await nav.preencher("#paciente", roberto._id);
    await nav.preencher("#medico", ricardo._id);
    await nav.preencher("#data", diaISO);
    await nav.esperar("document.querySelector('.horarios .horario')", 10000);
    await nav.clicar(".horarios .horario");
    const horario = await nav.avaliar("document.querySelector('.horario.escolhido').innerText.trim()");
    await nav.cdp("Network.enable");
    const posts = [];
    const parar = nav.ouvir((m, p) => {
      if (m === "Network.requestWillBeSent" && p.request.method === "POST" && /\/api\/consultas$/.test(p.request.url)) posts.push(horaLocal());
    });
    await nav.clicar("form button.botao", 2);
    await nav.esperar(String.raw`/^\/consultas\/[0-9a-f]{24}$/.test(location.pathname)`, 15000);
    await pronta(nav);
    await espera(1000);
    const aposDuplo = posts.length;
    await ev.foto(nav, "apos-duplo-clique");
    await nav.recarregar();
    await pronta(nav);
    await espera(800);
    const aposRecarga = posts.length;
    parar();
    await nav.cdp("Network.disable");
    const doDia = (await api("joana", "GET", `/consultas?data=${diaISO}&medicoId=${ricardo._id}`)).dados
      .filter(c => (c.paciente?._id || c.paciente) === roberto._id && c.status !== "CANCELADA");
    ev.obtido(`Horário escolhido ${horario}. POST /api/consultas enviados: ${aposDuplo} após o duplo clique, ${aposRecarga} no total após recarregar. Consultas do Roberto com o Dr. Ricardo em ${dataBR(dia)}: ${doDia.length} (${doDia.map(c => dataHoraBR(c.inicio)).join(", ")}).`);
    ev.verificar(aposDuplo === 1, `${aposDuplo} requisições de agendamento no duplo clique`);
    ev.verificar(aposRecarga === 1, "a recarga reenviou o agendamento");
    ev.verificar(doDia.length === 1, `${doDia.length} consultas criadas`);
  });
}

// ======================= Matriz de permissões na interface =======================
await caso({
  id: "CT-128", requisitos: "Matriz de permissões (linhas 1, 5, 6, 7, 9, 12, 13, 15), RNF07",
  titulo: "Cada perfil vê na tela só o menu, as rotas e os botões que a matriz permite",
  tecnica: "Tabela de decisão (perfil × tela/ação), pela interface",
  precondicoes: "Dados iniciais; contas admin, joana.lima, helena.costa e ana.souza.",
  passos: [
    "Entrar com cada perfil e anotar os itens do menu lateral",
    "Digitar na barra de endereço rotas que o perfil não pode usar (ex.: /usuarios, /usuarios/novo, /relatorios, /consultas/nova)",
    "Secretária e médico: abrir Relatórios e conferir se a aba Financeiro é oferecida",
    "Secretária: abrir a ficha da Ana e conferir o botão \"Criar acesso ao portal\"",
    "Médico: abrir Meu perfil e conferir se o valor da consulta é editável",
    "Paciente: abrir uma consulta própria (botões oferecidos) e uma consulta de outro paciente pela URL",
  ],
  esperado: "Menu e rotas conforme a matriz (rota proibida volta para o Início); aba Financeiro só para o administrador; criação de conta só para o administrador; valor da consulta não editável pelo médico; paciente vê só Cancelar na própria consulta e não vê dados de outro paciente.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  const MENUS = {
    admin: ["Início", "Agenda", "Agendar consulta", "Pacientes", "Usuários", "Relatórios", "Assistente virtual"],
    joana: ["Início", "Agenda", "Agendar consulta", "Pacientes", "Relatórios", "Assistente virtual"],
    helena: ["Início", "Agenda", "Pacientes", "Relatórios", "Assistente virtual"],
    ana: ["Início", "Minhas consultas", "Agendar consulta", "Assistente virtual"],
  };
  const PROIBIDAS = {
    joana: ["/usuarios", "/usuarios/novo"],
    helena: ["/consultas/nova", "/pacientes/novo", "/usuarios", "/usuarios/novo"],
    ana: ["/pacientes", "/pacientes/novo", "/usuarios", "/usuarios/novo", "/relatorios"],
  };
  const fichaAna = (await api("joana", "GET", "/pacientes?busca=Souza")).dados.find(p => p.email === CONTAS.ana[0]);
  const futuraAna = (await api("ana", "GET", "/consultas")).dados.filter(c => ["AGENDADA", "CONFIRMADA"].includes(c.status) && new Date(c.inicio) > Date.now())[0];
  const doCarlos = (await api("carlos", "GET", "/consultas")).dados[0];
  const nomeCarlos = doCarlos?.paciente?.nome;

  async function abaFinanceiro(conta) {
    await abrir(nav, "/relatorios");
    const abas = await nav.avaliar("[...document.querySelectorAll('[role=tab]')].map(t => t.innerText.trim())");
    if (!abas.includes("Financeiro")) return { oferecida: false };
    await nav.clicar("[role=tab]:nth-child(2)");
    await espera(1200);
    const erro = await nav.avaliar("(document.querySelector('[role=alert]') || {}).innerText || null");
    const dados = await nav.avaliar("document.querySelectorAll('.indicador').length");
    await ev.foto(nav, `${conta}-relatorio-financeiro`);
    return { oferecida: true, erro: erro && normal(erro), dados };
  }

  for (const conta of ["admin", "joana", "helena", "ana"]) {
    await entrar(nav, conta);
    const menu = await nav.avaliar("[...document.querySelectorAll('.lateral nav a')].map(a => [...a.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim())");
    await ev.foto(nav, `${conta}-menu`);
    const sobrando = menu.filter(m => !MENUS[conta].includes(m)), faltando = MENUS[conta].filter(m => !menu.includes(m));
    ev.obtido(`${conta} — menu: ${menu.join(", ")}.`);
    ev.verificar(!sobrando.length && !faltando.length, `${conta}: menu com ${sobrando.length ? `itens a mais (${sobrando.join(", ")})` : ""}${faltando.length ? ` itens faltando (${faltando.join(", ")})` : ""}`);
    const abertas = [];
    for (const rota of PROIBIDAS[conta] || []) {
      await abrir(nav, rota);
      const onde = await nav.avaliar("location.pathname");
      if (onde !== "/") { abertas.push(rota); await ev.foto(nav, `${conta}-rota${rota.replace(/\//g, "-")}`); }
    }
    if (PROIBIDAS[conta]) {
      ev.obtido(`${conta} — rotas proibidas digitadas: ${PROIBIDAS[conta].join(", ")}; abriram: ${abertas.length ? abertas.join(", ") : "nenhuma (todas voltaram ao Início)"}.`);
      ev.verificar(!abertas.length, `${conta} abriu ${abertas.join(", ")}`);
    }
    if (conta === "admin") {
      const f = await abaFinanceiro(conta);
      ev.obtido(`admin — aba Financeiro: ${f.oferecida ? `oferecida, ${f.erro ? `erro "${f.erro}"` : `${f.dados} indicadores exibidos`}` : "não oferecida"}.`);
      ev.verificar(f.oferecida && !f.erro, "administrador sem acesso ao relatório financeiro na tela");
    }
    if (conta === "joana" || conta === "helena") {
      const f = await abaFinanceiro(conta);
      ev.obtido(`${conta} — aba Financeiro: ${f.oferecida ? `oferecida; ao clicar, ${f.erro ? `mensagem "${f.erro}"` : "dados exibidos"}` : "não oferecida"}.`);
      ev.verificar(!f.oferecida, `${conta}: a tela oferece a aba Financeiro, que a matriz não permite (linha 13)`);
    }
    if (conta === "joana" && fichaAna) {
      await abrir(nav, `/pacientes/${fichaAna._id}`);
      const botao = await nav.avaliar("[...document.querySelectorAll('a, button')].some(e => /Criar acesso ao portal/.test(e.innerText))");
      if (botao) await ev.foto(nav, "joana-ficha-criar-acesso");
      ev.obtido(`joana — ficha da Ana: botão "Criar acesso ao portal" ${botao ? "oferecido" : "ausente"}.`);
      ev.verificar(!botao, "secretária vê \"Criar acesso ao portal\", mas a matriz reserva a criação de contas ao administrador (linha 1)");
    }
    if (conta === "helena") {
      await abrir(nav, "/perfil");
      const valor = await nav.avaliar("(() => { const e = document.querySelector('#p-valor'); return e ? { editavel: !e.disabled && !e.readOnly, valor: e.value } : null; })()");
      if (valor) await ev.foto(nav, "helena-perfil-valor");
      ev.obtido(`helena — Meu perfil: campo Valor da consulta ${valor ? (valor.editavel ? `editável (R$ ${valor.valor})` : "somente leitura") : "ausente"}.`);
      ev.verificar(!valor || !valor.editavel, "médico pode editar o próprio valor de consulta na tela (linha 15)");
    }
    if (conta === "ana") {
      if (futuraAna) {
        await abrir(nav, `/consultas/${futuraAna._id}`);
        const botoes = await nav.avaliar("[...document.querySelectorAll('main button')].map(b => b.innerText.trim()).filter(Boolean)");
        ev.obtido(`ana — botões na própria consulta ${futuraAna.status}: ${botoes.join(", ")}.`);
        const indevidos = botoes.filter(b => /^(Confirmar|Registrar falta|Iniciar atendimento|Finalizar atendimento)$/.test(b));
        ev.verificar(!indevidos.length, `paciente vê ${indevidos.join(", ")}`);
      }
      if (doCarlos) {
        await abrir(nav, `/consultas/${doCarlos._id}`).catch(() => {});
        await espera(800);
        const texto = normal(await nav.avaliar("document.querySelector('main').innerText"));
        const vazou = nomeCarlos && texto.includes(nomeCarlos);
        await ev.foto(nav, "ana-consulta-de-outro");
        ev.obtido(`ana — consulta do Carlos pela URL: ${vazou ? "dados exibidos" : `bloqueada ("${texto.slice(0, 80)}")`}.`);
        ev.verificar(!vazou, "paciente vê consulta de outro paciente pela URL");
      }
    }
  }
});

// ======================= Casos novos das sessões exploratórias =======================
await caso({
  id: "CT-134", requisitos: "RN19, RF13",
  titulo: "Mensagem antiga do assistente mostra data e hora (dd/mm/aaaa hh:mm), não só a hora",
  tecnica: "Partição de equivalência (classe: mensagem de outro dia no histórico)",
  precondicoes: "Caso criado na sessão SE-01. Dados iniciais recém-restaurados (o seed cria para ana.souza uma conversa de dois dias antes); Chrome 1280 × 800.",
  passos: [
    "GET /api/chat como ana.souza e anotar a data de criação da primeira mensagem (\"Oi\")",
    "Entrar como ana.souza e abrir Assistente virtual",
    "Ler o horário exibido no balão da mensagem \"Oi\"",
  ],
  esperado: "O balão mostra a data e a hora da mensagem no horário de Brasília, no formato dd/mm/aaaa hh:mm (por exemplo, 08/12/2026 14:52), como pede a RN19.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  const historico = (await api("ana", "GET", "/chat")).dados;
  const antiga = historico.find(m => new Date(m.createdAt).toDateString() !== new Date().toDateString());
  if (!antiga) throw new Bloqueado("o histórico da ana.souza não tem mensagem de outro dia; restaure os dados iniciais (seed) antes deste caso");
  const p = Object.fromEntries(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(antiga.createdAt)).map(x => [x.type, x.value]));
  const esperado = `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
  await entrar(nav, "ana");
  await abrir(nav, "/assistente");
  const balao = await nav.avaliar(`(() => { const b = [...document.querySelectorAll('.balao')].find(b => b.innerText.trim().startsWith(${JSON.stringify(antiga.texto)})); return b ? b.innerText.trim() : null; })()`);
  await ev.foto(nav, "assistente-mensagem-antiga");
  const exibido = balao ? balao.split("\n").at(-1).trim() : "(balão não encontrado)";
  ev.obtido(`Mensagem "${antiga.texto}" criada em ${esperado} (API). Horário exibido no balão: "${exibido}".`);
  ev.verificar(exibido === esperado, `balão mostra "${exibido}" em vez de "${esperado}": sem a data, a mensagem de outro dia parece de hoje`);
});

await caso({
  id: "CT-133", requisitos: "RNF07, RF13",
  titulo: "Mensagem acima de 500 caracteres no assistente: a tela avisa o motivo perto do campo",
  tecnica: "Análise de valor limite (501 caracteres, um acima do máximo) e verificação de usabilidade",
  precondicoes: "Caso criado na sessão SE-01. Dados iniciais; ana.souza com a conversa limpa; Chrome 1280 × 800.",
  passos: [
    "Entrar como ana.souza e abrir Assistente virtual",
    "Digitar no campo de mensagem uma palavra de 501 letras, sem espaço, e enviar com Enter",
    "Observar o campo, os balões e as mensagens de erro na tela; conferir na API (GET /api/chat) o que foi gravado",
  ],
  esperado: "O campo não aceita mais de 500 caracteres ou, ao enviar, aparece perto do campo a mensagem \"Mensagem com no máximo 500 caracteres\"; nenhum balão fica na tela como enviado sem ter sido aceito; o texto longo não ultrapassa a largura do balão.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  await api("ana", "DELETE", "/chat");
  await entrar(nav, "ana");
  await abrir(nav, "/assistente");
  const maxlength = await nav.avaliar("document.querySelector('.chat-entrada input').getAttribute('maxlength')");
  await nav.clicar(".chat-entrada input");
  await nav.digitar("a".repeat(501));
  const noCampo = await nav.avaliar("document.querySelector('.chat-entrada input').value.length");
  await nav.tecla("Enter");
  await espera(2500);
  const tela = await nav.avaliar(`(() => {
    const baloes = [...document.querySelectorAll('.balao')];
    const area = document.querySelector('.chat-mensagens');
    const avisos = [...document.querySelectorAll('[role=alert], .erro, .alerta, .mensagem-erro, .toast')].map(e => e.innerText.trim()).filter(Boolean);
    const textoTela = document.querySelector('main').innerText;
    const aviso = [...document.querySelectorAll('main *')].filter(e => e.children.length === 0 && /500 caracteres/.test(e.innerText)).at(-1);
    const campo = document.querySelector('.chat-entrada input').getBoundingClientRect();
    let distancia = null;
    if (aviso) { const r = aviso.getBoundingClientRect(); distancia = Math.round(Math.max(0, campo.top - r.bottom, r.top - campo.bottom)); }
    return { baloes: baloes.length, avisos, temAvisoDoLimite: /500 caracteres/.test(textoTela), distancia, campoVazio: document.querySelector('.chat-entrada input').value.length === 0,
      rolagemHorizontal: area ? area.scrollWidth > area.clientWidth + 2 : false };
  })()`);
  const gravadas = (await api("ana", "GET", "/chat")).dados.filter(m => m.autor === "USUARIO").length;
  await ev.foto(nav, "assistente-501-caracteres");
  ev.obtido(`Campo com maxlength=${maxlength}; aceitou ${noCampo} caracteres. Depois do Enter: ${tela.baloes} balão(ões) na tela; aviso do limite ${tela.temAvisoDoLimite ? `exibido (${tela.avisos.join(" / ")}), a ${tela.distancia} px do campo de mensagem` : "não exibido"}; campo ${tela.campoVazio ? "esvaziado (o texto digitado se perde)" : "com o texto mantido"}; mensagens gravadas na API: ${gravadas}; rolagem horizontal na conversa: ${tela.rolagemHorizontal ? "sim" : "não"}.`);
  ev.verificar(noCampo <= 500 || tela.temAvisoDoLimite, "mensagem de 501 caracteres recusada pela API sem nenhum aviso na tela");
  ev.verificar(noCampo <= 500 || (tela.distancia !== null && tela.distancia <= 120), `aviso do limite longe do campo de mensagem (${tela.distancia} px, no alto da página)`);
  ev.verificar(!(tela.baloes > 0 && gravadas === 0), "balão da mensagem recusada fica na tela como se tivesse sido enviada");
  ev.verificar(!tela.rolagemHorizontal, "palavra longa estoura a largura do balão (rolagem horizontal)");
  if (Number(maxlength) !== 500) ev.observar(`O campo aceita até ${maxlength} caracteres, mas a API recusa acima de 500.`);
});

await caso({
  id: "CT-136", requisitos: "RNF07, RF13",
  titulo: "Com o servidor fora do ar, o assistente avisa em português claro e libera o envio",
  tecnica: "Suposição de erro (falha do servidor durante o uso)",
  precondicoes: "Caso criado na sessão SE-01. Dados iniciais; Chrome 1280 × 800; permissão para parar e subir o contêiner medagenda-api-1 (ambiente local de teste).",
  passos: [
    "Entrar como ana.souza e abrir Assistente virtual",
    "Parar o contêiner da API (docker stop medagenda-api-1)",
    "Enviar \"Quais médicos atendem aqui?\" e observar a tela por até 75 segundos",
    "Subir o contêiner da API de novo (docker start medagenda-api-1)",
  ],
  esperado: "A tela mostra, perto do campo de mensagem, um aviso em português que explique o problema (por exemplo, \"Não foi possível falar com o servidor. Tente de novo em instantes.\"), sem código técnico como \"Erro 504\", e o botão Enviar volta a ficar disponível.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  await entrar(nav, "ana");
  await abrir(nav, "/assistente");
  const inicio = Date.now();
  let resultado;
  try {
    execSync("docker stop medagenda-api-1", { stdio: "ignore" });
    await nav.clicar(".chat-entrada input");
    await nav.digitar("Quais médicos atendem aqui?");
    await nav.tecla("Enter");
    const enviadoEm = Date.now();
    await nav.esperar("![...document.querySelectorAll('.balao')].some(b => b.innerText.startsWith('Digitando'))", 75000).catch(() => {});
    const espera_s = Math.round((Date.now() - enviadoEm) / 1000);
    resultado = await nav.avaliar(`(() => {
      const avisos = [...document.querySelectorAll('[role=alert], .erro, .alerta, .mensagem-erro, .toast')].map(e => e.innerText.trim()).filter(Boolean);
      const digitando = [...document.querySelectorAll('.balao')].some(b => b.innerText.startsWith('Digitando'));
      const botao = document.querySelector('.chat-entrada button');
      return { avisos, digitando, botaoDesabilitado: !!(botao && botao.disabled) };
    })()`);
    resultado.espera_s = espera_s;
    await ev.foto(nav, "assistente-servidor-fora");
  } finally {
    execSync("docker start medagenda-api-1", { stdio: "ignore" });
    for (let i = 0; i < 40; i++) { try { if ((await fetch("http://localhost:3000/api/saude")).ok) break; } catch { /* subindo */ } await espera(500); }
  }
  ev.obtido(`Depois de enviar com a API parada: "Digitando…" por ${resultado.espera_s} s${resultado.digitando ? " (ainda na tela ao fim da observação)" : ""}; aviso exibido: ${resultado.avisos.length ? resultado.avisos.map(a => `"${a}"`).join(", ") : "nenhum"}; botão Enviar ${resultado.botaoDesabilitado ? "desabilitado" : "disponível"}. API de volta ${Math.round((Date.now() - inicio) / 1000)} s depois do início do caso.`);
  const claro = resultado.avisos.some(a => /servidor|conex|tente de novo|tente novamente|indispon/i.test(a) && !/^Erro \d{3}$/.test(a));
  ev.verificar(resultado.avisos.length > 0, "nenhum aviso quando o servidor está fora do ar");
  ev.verificar(claro, `aviso sem explicação em português (${resultado.avisos.join(" / ") || "nenhum"})`);
  ev.verificar(!resultado.botaoDesabilitado && !resultado.digitando, "conversa presa em \"Digitando…\" com o Enviar desabilitado");
  if (resultado.espera_s > 15) ev.observar(`O usuário espera ${resultado.espera_s} s sem nenhuma informação até o aviso aparecer.`);
});

await caso({
  id: "CT-137", requisitos: "RNF04, RNF05",
  titulo: "No celular (390 px), o foco do teclado não passa por itens escondidos do menu",
  tecnica: "Verificação WCAG 2.1 AA (2.4.3 ordem do foco e 2.4.7 foco visível) na largura de 390 px",
  precondicoes: "Caso criado na sessão SE-01. Dados iniciais; ana.souza; Chrome 390 × 844.",
  passos: [
    "Entrar como ana.souza com a tela em 390 × 844",
    "Em Assistente virtual, Agendar consulta e Notificações: tirar o foco, voltar ao topo e pressionar Tab seis vezes",
    "Registrar a posição horizontal de cada elemento que recebe o foco",
  ],
  esperado: "Todo elemento que recebe o foco está dentro da tela e com indicador visível; o menu lateral recolhido não recebe foco enquanto está escondido.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(390, 844);
  await entrar(nav, "ana");
  const escondidos = [];
  for (const [rota, nome] of [["/assistente", "Assistente virtual"], ["/consultas/nova", "Agendar consulta"], ["/notificacoes", "Notificações"]]) {
    await abrir(nav, rota);
    await nav.avaliar("document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0)");
    const paradas = [];
    for (let i = 0; i < 6; i++) {
      await nav.tecla("Tab");
      await espera(120);
      paradas.push(await nav.avaliar(`(() => { const e = document.activeElement; const r = e.getBoundingClientRect();
        return { nome: (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.tagName).trim().replace(/\\s+/g, ' ').slice(0, 30), esquerda: Math.round(r.left), direita: Math.round(r.right), naTela: r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight }; })()`));
      if (rota === "/assistente" && i === 1) await ev.foto(nav, "celular-foco-em-item-escondido");
    }
    const fora = paradas.filter(p => !p.naTela);
    escondidos.push(...fora.map(p => `${nome}: "${p.nome}"`));
    ev.obtido(`${nome} — paradas: ${paradas.map(p => `"${p.nome}" (${p.esquerda}..${p.direita} px${p.naTela ? "" : ", fora da tela"})`).join(" → ")}.`);
  }
  await nav.tamanho(1280, 800);
  ev.verificar(escondidos.length === 0, `${escondidos.length} parada(s) de foco fora da tela, em itens do menu recolhido (${escondidos.slice(0, 4).join("; ")}…)`);
});

await caso({
  id: "CT-138", requisitos: "RNF07, RF13",
  titulo: "Ao abrir o assistente com o servidor fora do ar, a tela avisa a falha em vez de mostrar a conversa vazia",
  tecnica: "Suposição de erro (falha do servidor ao carregar a tela)",
  precondicoes: "Caso criado na sessão SE-01. Dados iniciais (Ana tem conversa gravada); Chrome 1280 × 800; permissão para parar e subir o contêiner medagenda-api-1 (ambiente local de teste).",
  passos: [
    "Entrar como ana.souza e conferir pela API que a conversa dela tem mensagens",
    "Parar o contêiner da API (docker stop medagenda-api-1)",
    "Abrir o endereço /assistente e observar a tela por 25 segundos",
    "Subir o contêiner da API de novo (docker start medagenda-api-1)",
  ],
  esperado: "A tela informa, em português, que não foi possível carregar a conversa (por exemplo, \"Não foi possível carregar a conversa. Tente de novo em instantes.\") e não mostra o convite de conversa vazia (\"Comece com uma das sugestões abaixo.\") para quem já tem histórico.",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  const { token } = await sessao("ana");
  const historico = await requisicao("GET", "/chat", { token });
  const mensagens = Array.isArray(historico.dados) ? historico.dados.length : 0;
  await entrar(nav, "ana");
  const inicio = Date.now();
  let resultado;
  try {
    execSync("docker stop medagenda-api-1", { stdio: "ignore" });
    await nav.ir(`${WEB}/assistente`);
    await nav.esperar("document.querySelector('main.conteudo h1')", 15000).catch(() => {});
    await espera(25000);
    resultado = await nav.avaliar(`(() => {
      const area = document.querySelector('.chat-mensagens');
      return {
        avisos: [...document.querySelectorAll('[role=alert], .erro, .alerta, .mensagem-erro, .toast')].map(e => e.innerText.trim()).filter(Boolean),
        conviteVazio: !!area && /Comece com uma das sugest/.test(area.innerText),
        baloes: document.querySelectorAll('.balao').length,
      };
    })()`);
    await ev.foto(nav, "assistente-aberto-com-servidor-fora");
  } finally {
    execSync("docker start medagenda-api-1", { stdio: "ignore" });
    for (let i = 0; i < 40; i++) { try { if ((await fetch("http://localhost:3000/api/saude")).ok) break; } catch { /* subindo */ } await espera(500); }
  }
  ev.obtido(`Conversa da Ana na API antes do caso: ${mensagens} mensagens. Com a API parada, 25 s depois de abrir /assistente: aviso exibido ${resultado.avisos.length ? resultado.avisos.map(a => `"${a}"`).join(", ") : "nenhum"}; ${resultado.baloes} balões na tela; convite de conversa vazia ${resultado.conviteVazio ? "exibido (\"Comece com uma das sugestões abaixo.\")" : "não exibido"}. API de volta ${Math.round((Date.now() - inicio) / 1000)} s depois do início do caso.`);
  ev.verificar(resultado.avisos.length > 0, "nenhum aviso de falha ao carregar a conversa");
  ev.verificar(!(resultado.conviteVazio && mensagens > 0), `tela mostra a conversa como vazia ("Comece com uma das sugestões abaixo.") para quem tem ${mensagens} mensagens`);
});

await caso({
  id: "CT-139", requisitos: "RNF02, Permissões (linha 10)",
  titulo: "Secretária não vê o prontuário na tela de detalhe da consulta",
  tecnica: "Tabela de decisão (perfil × dado sensível na tela), a partir da matriz de permissões",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; consulta realizada com prontuário registrado; joana.lima (secretária); Chrome 1280 × 800.",
  passos: [
    "Pela API, como administrador, escolher uma consulta realizada com diagnóstico registrado no prontuário",
    "Entrar como joana.lima e abrir a tela de detalhe dessa consulta",
    "Procurar na tela a seção Prontuário e o texto do diagnóstico",
  ],
  esperado: "A secretária vê os dados da consulta e do paciente, mas não vê a seção Prontuário nem o diagnóstico (matriz de permissões, linha 10: \"Ver prontuário\" — secretária: Não; RNF02).",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  const { token } = await sessao("admin");
  const lista = await requisicao("GET", "/consultas", { token });
  let alvo = null;
  for (const c of lista.dados.filter(c => c.status === "REALIZADA").slice(0, 20)) {
    const d = await requisicao("GET", `/consultas/${c._id}`, { token });
    if (d.dados.prontuario && d.dados.prontuario.diagnostico) { alvo = d.dados; break; }
  }
  ev.verificar(!!alvo, "nenhuma consulta realizada com diagnóstico encontrada na massa");
  if (!alvo) return;
  await entrar(nav, "joana");
  await abrir(nav, `/consultas/${alvo._id}`);
  const tela = await nav.avaliar(`(() => {
    const t = document.querySelector('main.conteudo').innerText;
    return { prontuario: /Prontuário/.test(t), diagnostico: t.includes(${JSON.stringify(alvo.prontuario.diagnostico)}), anamnese: /Anamnese/.test(t), titulo: (document.querySelector('main h1') || {}).innerText || "" };
  })()`);
  await ev.foto(nav, "secretaria-ve-prontuario");
  ev.obtido(`Consulta de ${alvo.paciente.nome} com ${alvo.medico.nome} (diagnóstico registrado: "${alvo.prontuario.diagnostico}"). Na tela da secretária: seção Prontuário ${tela.prontuario ? "exibida" : "não exibida"}; anamnese ${tela.anamnese ? "exibida" : "não exibida"}; diagnóstico ${tela.diagnostico ? "exibido" : "não exibido"}.`);
  ev.verificar(!tela.prontuario && !tela.diagnostico, `secretária vê o prontuário na tela (diagnóstico "${alvo.prontuario.diagnostico}")`);
});

await caso({
  id: "CT-145", requisitos: "RF15, RNF07",
  titulo: "Período recusado na tela de Relatórios não deixa à mostra os números de outro período",
  tecnica: "Transição de estados da tela (período aplicado → período recusado), com valor-limite inválido (data final antes da inicial)",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; logado como administrador; Chrome 1280 × 800.",
  passos: [
    "Abrir Relatórios, informar 01/11/2026 a 30/11/2026 e clicar em Aplicar; anotar o total de consultas",
    "Trocar para 30/11/2026 a 01/11/2026 (data final antes da inicial) e clicar em Aplicar",
    "Ler o aviso e os indicadores exibidos abaixo dele",
  ],
  esperado: "Aparece o aviso de período inválido e a tela não exibe, junto dos campos com o período recusado, os indicadores do período anterior (os números somem ou ficam marcados como do período anterior).",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  await entrar(nav, "admin");
  await abrir(nav, "/relatorios");
  const aplicar = async (ini, fim) => {
    await nav.preencher("#r-ini", ini);
    await nav.preencher("#r-fim", fim);
    await nav.avaliar(`[...document.querySelectorAll("button")].find(b => b.innerText.trim() === "Aplicar").click()`);
    await espera(1500);
    return nav.avaliar(`(() => {
      const t = document.querySelector("main.conteudo").innerText;
      const m = t.match(/CONSULTAS\\s+(\\d+)/);
      return { total: m ? Number(m[1]) : null, aviso: (t.match(/A data final[^\\n]*/) || [""])[0], campos: [document.querySelector("#r-ini").value, document.querySelector("#r-fim").value] };
    })()`);
  };
  const nov = await aplicar("2026-11-01", "2026-11-30");
  const inv = await aplicar("2026-11-30", "2026-11-01");
  await ev.foto(nav, "relatorios-periodo-recusado-com-numeros-antigos");
  ev.obtido(`Com 01/11/2026 a 30/11/2026 aplicado: ${nov.total} consultas. Depois de 30/11/2026 a 01/11/2026: aviso "${inv.aviso || "(nenhum)"}"; campos ${inv.campos.join(" a ")}; indicador Consultas mostrando ${inv.total ?? "nada"}.`);
  ev.verificar(!!inv.aviso, "nenhum aviso de período inválido");
  ev.verificar(inv.total === null, `a tela mantém ${inv.total} consultas (números de 01/11 a 30/11) sob os campos de 30/11 a 01/11, sem indicar que são de outro período`);
});

await caso({
  id: "CT-149", requisitos: "RF15",
  titulo: "Filtro de médico da tela de Relatórios oferece médico desativado que tem consultas no período",
  tecnica: "Suposição de erro (cadastro desativado depois das consultas)",
  precondicoes: "Caso criado na sessão SE-02. Dados iniciais; logado como administrador; o caso desativa o Dr. Ricardo Alves e o reativa no fim; Chrome 1280 × 800.",
  passos: [
    "Pela API, desativar o Dr. Ricardo Alves (PATCH /api/usuarios/{id}/ativo)",
    "Abrir Relatórios, aplicar 01/11/2026 a 30/11/2026, ler as opções do filtro Médico e a tabela Por médico",
    "Reativar o Dr. Ricardo Alves",
  ],
  esperado: "O Dr. Ricardo, que atendeu em novembro, continua disponível no filtro Médico, para o relatório daquele período só com as consultas dele (RF15: relatório por período e por médico).",
}, async ev => {
  const nav = chrome;
  await nav.tamanho(1280, 800);
  const { token } = await sessao("admin");
  const medicos = await requisicao("GET", "/usuarios?perfil=MEDICO", { token });
  const ricardo = medicos.dados.find(u => u.nome === "Dr. Ricardo Alves");
  let tela;
  try {
    await requisicao("PATCH", `/usuarios/${ricardo._id}/ativo`, { token, corpo: { ativo: false } });
    await entrar(nav, "admin");
    await abrir(nav, "/relatorios");
    await nav.preencher("#r-ini", "2026-11-01");
    await nav.preencher("#r-fim", "2026-11-30");
    await nav.avaliar(`[...document.querySelectorAll("button")].find(b => b.innerText.trim() === "Aplicar").click()`);
    await espera(1500);
    tela = await nav.avaliar(`(() => ({
      opcoes: [...document.querySelectorAll("select option")].map(o => o.textContent.trim()),
      naTabela: [...document.querySelectorAll("table")].some(t => t.innerText.includes("Dr. Ricardo Alves")),
    }))()`);
    await ev.foto(nav, "relatorios-filtro-sem-medico-desativado");
  } finally {
    await requisicao("PATCH", `/usuarios/${ricardo._id}/ativo`, { token, corpo: { ativo: true } });
  }
  ev.obtido(`Com o Dr. Ricardo desativado: opções do filtro Médico: ${tela.opcoes.join(", ")}. Tabela Por médico de novembro ${tela.naTabela ? "com" : "sem"} o Dr. Ricardo. Médico reativado no fim do caso.`);
  ev.verificar(tela.opcoes.includes("Dr. Ricardo Alves"), "o filtro não oferece o Dr. Ricardo Alves, que tem consultas no período");
});

await chrome.fechar();
const fimBateria = new Date();
const totais = resumo.reduce((t, r) => ({ ...t, [r.situacao]: (t[r.situacao] || 0) + 1 }), {});
fs.writeFileSync(path.join(PASTA, FILTRO ? `resumo-ui-${FILTRO.join("-")}.json` : "resumo-ui.json"), JSON.stringify({
  inicio: `${dataLocal(inicioBateria)} ${horaLocal(inicioBateria)}`, fim: `${dataLocal(fimBateria)} ${horaLocal(fimBateria)}`,
  navegador: ambiente, totais, casos: resumo,
}, null, 2), "utf8");
console.log(`\nFim: ${horaLocal(fimBateria)}. ${Object.entries(totais).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(", ")}.`);
