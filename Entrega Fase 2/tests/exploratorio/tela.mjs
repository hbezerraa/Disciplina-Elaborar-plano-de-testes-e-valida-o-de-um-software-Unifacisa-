// Apoio às sessões exploratórias: abre uma tela da interface com um perfil, envia mensagens
// (quando a tela é o assistente), tira uma foto e registra o que apareceu no log da sessão.
// Uso:
//   node tela.mjs SE-01 <conta> <rota> <nome-da-foto> [mensagem ...]
// Ex.: node tela.mjs SE-01 ana /assistente assistente-html "Qual é a minha próxima consulta?"
import fs from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import { Navegador, espera } from "../ui/navegador.mjs";
import { CONTAS } from "../api/apoio/api.mjs";
import { nomesAcessiveis, contraste, ordemDeFoco, tirarFoco } from "../ui/inspecao.mjs";

const WEB = process.env.MEDAGENDA_WEB || "http://localhost:8080";
const LIMITE_TELA = Number(process.env.LIMITE_TELA || 1500);
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PASTA = path.resolve(import.meta.dirname, "../../evidencias/sessoes");
fs.mkdirSync(PASTA, { recursive: true });

const [, , idSessao, conta, rota, nomeFoto, ...mensagens] = process.argv;
const doisDigitos = n => String(n).padStart(2, "0");
const agora = () => {
  const d = new Date();
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())} ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}:${doisDigitos(d.getSeconds())}`;
};

const nav = await Navegador.abrir(CHROME, 9336);
const alertas = [];
const acessibilidade = [];
const intermediarias = [];
nav.ouvir(m => {
  if (m.method === "Page.javascriptDialogOpening") {
    alertas.push(m.params.message);
    nav.cdp("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
  }
});
try {
  const [largura, altura] = (process.env.TAMANHO || "1280x800").split("x").map(Number);
  await nav.tamanho(largura, altura);
  await nav.ir(`${WEB}/login`);
  await nav.esperar("document.querySelector('#email')", 15000);
  await nav.preencher("#email", CONTAS[conta][0]);
  await nav.preencher("#senha", CONTAS[conta][1]);
  await nav.clicar(".login-form button");
  await nav.esperar("location.pathname === '/' && document.querySelector('main.conteudo h1')", 15000);
  await nav.ir(WEB + rota);
  await nav.esperar("document.querySelector('main.conteudo h1') && !document.querySelector('.carregando')", 15000);
  await espera(600);

  // Mensagens especiais: "@vazio" (Enviar com o campo vazio), "@longo:N" (N letras "a"),
  // "@duplo:texto" (digita e dá duplo clique em Enviar), "@limpar" (aciona Limpar conversa),
// "@token-vencido" (troca o token do navegador por um inválido), "@sugestao:texto" (clica na sugestão),
// "@parar-api" e "@iniciar-api" (param e sobem o contêiner da API), "@esperar:N" (espera N segundos),
// "@acessibilidade" (nomes acessíveis, contraste e foco da tela), "@ir:/rota" (abre outra rota)
// "@foto:nome" (foto e leitura da tela no meio da sequência), "@campo:#id=valor" (preenche um campo)
// "@clicar:Texto" (clica no botão, aba ou link com esse texto) e "@js:código" (inspeção na página). LIMITE_TELA muda o tamanho do texto lido. TAMANHO=390x844 muda a tela. As demais são digitadas e enviadas com Enter.
  const baloes = "document.querySelectorAll('.balao').length";
  const semDigitando = "![...document.querySelectorAll('.balao')].some(b => b.innerText.startsWith('Digitando'))";
  for (const texto of mensagens) {
    const antes = await nav.avaliar(baloes);
    // O campo só existe na tela do assistente; nas ações "@" feitas em outra tela não há o que focar.
    if (await nav.avaliar("!!document.querySelector('.chat-entrada input')")) await nav.clicar(".chat-entrada input");
    if (texto === "@vazio") {
      await nav.clicar(".chat-entrada button");
      await espera(1500);
      continue;
    }
    if (texto.startsWith("@longo:")) {
      await nav.digitar("a".repeat(Number(texto.slice(7))));
      await nav.tecla("Enter");
      await espera(2000);
      continue;
    }
    if (texto === "@token-vencido") {
      // Simula a sessão vencida: troca o token guardado no navegador por um token inválido.
      await nav.avaliar("localStorage.setItem('medagenda.token', 'token-vencido-sessao-exploratoria')");
      continue;
    }
    if (texto === "@acessibilidade") {
      // Nomes acessíveis, contraste e paradas de foco da tela atual (mesmas funções da bateria de interface).
      const controles = await nomesAcessiveis(nav);
      const k = await contraste(nav);
      await tirarFoco(nav);
      const ordem = await ordemDeFoco(nav, 25);
      acessibilidade.push({
        controlesSemNome: controles.filter(c => !c.nome).map(c => `${c.papel} ${c.seletor || ""}`.trim()),
        totalDeControles: controles.length,
        contrasteAbaixo: k.problemas.map(p => `"${String(p.texto).slice(0, 40)}" ${p.razao.toFixed(2)}:1`),
        textosMedidos: k.verificados,
        paradasDeFoco: ordem.length,
        semIndicador: ordem.filter(o => o.indicador === false).map(o => o.nome || o.texto || o.tag).slice(0, 8),
      });
      continue;
    }
    if (texto.startsWith("@esperar:")) {
      await espera(Number(texto.slice(9)) * 1000);
      continue;
    }
    if (texto.startsWith("@campo:")) {
      // "@campo:#r-ini=2026-11-01" preenche um campo (input ou select) como o React espera.
      const [seletor, ...resto] = texto.slice(7).split("=");
      await nav.avaliar(`(() => {
        const el = document.querySelector(${JSON.stringify(seletor)});
        const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(resto.join("="))});
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      })()`);
      await espera(300);
      continue;
    }
    if (texto.startsWith("@clicar:")) {
      // "@clicar:Aplicar" clica no botão, aba ou link com esse texto.
      const alvo = texto.slice(8);
      await nav.avaliar(`(() => {
        const el = [...document.querySelectorAll("button, a, [role=tab]")].find(e => e.innerText.trim() === ${JSON.stringify(alvo)});
        if (!el) throw new Error("não encontrei " + ${JSON.stringify(alvo)});
        el.click();
      })()`);
      await espera(1500);
      continue;
    }
    if (texto.startsWith("@js:")) {
      // Executa um trecho de inspeção na página e guarda o resultado (ex.: espiar as requisições feitas pela tela).
      const resultado = await nav.avaliar(texto.slice(4));
      intermediarias.push({ hora: agora(), inspecao: texto.slice(4, 80), resultado, textoDaTela: "", avisos: [] });
      continue;
    }
    if (texto.startsWith("@ir:")) {
      // Abre outra rota digitando o endereço (recarrega a aplicação, como o usuário faria).
      await nav.ir(WEB + texto.slice(4));
      await nav.esperar("document.querySelector('main.conteudo h1, .login-form')", 8000).catch(() => {});
      await espera(500);
      continue;
    }
    if (texto.startsWith("@foto:")) {
      // Foto e leitura da tela no meio da sequência, com a hora.
      const nome = texto.slice(6);
      await nav.foto(path.join(PASTA, `${idSessao}-${nome}.png`));
      intermediarias.push({ hora: agora(), foto: `${idSessao}-${nome}.png`, ...(await nav.avaliar(`({
        endereco: location.pathname,
        textoDaTela: (document.querySelector('main.conteudo') || document.body).innerText.slice(0, 600),
        avisos: [...document.querySelectorAll('[role=alert], .erro, .alerta, .mensagem-erro, .toast')].map(e => e.innerText.trim()).filter(Boolean),
      })`)) });
      continue;
    }
    if (texto === "@parar-api" || texto === "@iniciar-api") {
      // Derruba ou sobe o contêiner da API para ver como a tela reage à falha do servidor.
      execSync(`docker ${texto === "@parar-api" ? "stop" : "start"} medagenda-api-1`, { stdio: "ignore" });
      if (texto === "@iniciar-api") {
        for (let i = 0; i < 40; i++) { try { if ((await fetch("http://localhost:3000/api/saude")).ok) break; } catch { /* subindo */ } await espera(500); }
      }
      continue;
    }
    if (texto.startsWith("@sugestao:")) {
      // Clica no botão de sugestão com o texto indicado, como o usuário faz.
      await nav.avaliar(`[...document.querySelectorAll('button')].find(b => b.innerText.trim() === ${JSON.stringify(texto.slice(10))}).click()`);
      await nav.esperar(`${baloes} >= ${antes + 2} && ${semDigitando}`, 10000).catch(() => {});
      await espera(500);
      continue;
    }
    if (texto === "@limpar") {
      await nav.avaliar("[...document.querySelectorAll('button')].find(b => /Limpar conversa/.test(b.innerText)).click()");
      await espera(1500);
      continue;
    }
    if (texto.startsWith("@duplo:")) {
      await nav.digitar(texto.slice(7));
      await nav.clicar(".chat-entrada button", 2);
      await espera(2500);
      continue;
    }
    await nav.digitar(texto);
    await nav.tecla("Enter");
    await nav.esperar(`location.pathname !== '/assistente' || (${baloes} >= ${antes + 2} && ${semDigitando})`, 10000).catch(() => {});
    await espera(800);
  }
  await espera(500);
  const observado = await nav.avaliar(`(() => {
    const area = document.querySelector('.chat-mensagens') || document.querySelector('main.conteudo');
    return {
      endereco: location.pathname,
      titulo: (document.querySelector('main h1, .login-form h1') || {}).innerText || "",
      larguraDaPagina: document.documentElement.scrollWidth + " px de conteúdo em " + innerWidth + " px de tela",
      imagensNaConversa: area ? area.querySelectorAll('img').length : 0,
      negritoNaConversa: area ? area.querySelectorAll('.balao b, .balao strong').length : 0,
      ultimosBaloes: [...document.querySelectorAll('.balao')].slice(-6).map(b => b.innerText.trim().slice(0, 220)),
      textoDaTela: (area ? area.innerText : document.body.innerText).slice(0, ${LIMITE_TELA}),
      totalDeBaloes: document.querySelectorAll('.balao').length,
      campo: (() => { const c = document.querySelector('.chat-entrada input'); return c ? { valor: c.value.length + " caracteres", maxlength: c.getAttribute('maxlength'), botaoDesabilitado: !!(document.querySelector('.chat-entrada button') || {}).disabled } : null; })(),
      avisos: [...document.querySelectorAll('[role=alert], .erro, .alerta, .mensagem-erro, .toast')].map(e => e.innerText.trim()).filter(Boolean),
    };
  })()`);
  const foto = path.join(PASTA, `${idSessao}-${nomeFoto}.png`);
  await nav.foto(foto);
  if (acessibilidade.length) observado.acessibilidade = acessibilidade;
  if (intermediarias.length) observado.intermediarias = intermediarias;
  const registro = { hora: agora(), tipo: "tela", conta, rota, mensagens, foto: path.basename(foto), alertas, observado };
  fs.appendFileSync(path.join(PASTA, `${idSessao}.log`), JSON.stringify(registro) + "\n", "utf8");
  console.log(`[${registro.hora}] ${conta} ${rota} -> foto ${path.basename(foto)}; alertas: ${alertas.length}`);
  console.log(JSON.stringify(observado, null, 1).slice(0, Number(process.env.LIMITE || 1500)));
} finally {
  await nav.fechar();
}
