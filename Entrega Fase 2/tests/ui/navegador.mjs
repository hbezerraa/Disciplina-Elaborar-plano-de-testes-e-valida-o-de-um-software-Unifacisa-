// Controle do Chrome (ou Edge) sem janela pelo protocolo de depuração (CDP), sem dependências externas.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

export const espera = ms => new Promise(r => setTimeout(r, ms));

const TECLAS = {
  Tab: [9, "Tab"], Enter: [13, "Enter", "\r"], " ": [32, "Space", " "], Backspace: [8, "Backspace"],
  ArrowDown: [40, "ArrowDown"], ArrowUp: [38, "ArrowUp"], Escape: [27, "Escape"],
};

export class Navegador {
  static async abrir(executavel, porta = 9333) {
    const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "medagenda-ui-"));
    const proc = spawn(executavel, [
      `--remote-debugging-port=${porta}`, "--headless=new", `--user-data-dir=${perfil}`, "--no-first-run",
      "--no-default-browser-check", "--disable-extensions", "--lang=pt-BR", "--window-size=1280,800", "about:blank",
    ], { stdio: "ignore" });
    let alvo = null;
    for (let i = 0; i < 100 && !alvo; i++) {
      await espera(150);
      try {
        const lista = await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json();
        alvo = lista.find(t => t.type === "page");
      } catch { /* o navegador ainda está abrindo */ }
    }
    if (!alvo) throw new Error(`Não foi possível abrir ${executavel}`);
    const versao = await (await fetch(`http://127.0.0.1:${porta}/json/version`)).json();
    const nav = new Navegador(proc, perfil, alvo.webSocketDebuggerUrl, versao.Browser.replace("HeadlessChrome", "Chrome"));
    await nav.conectar();
    await nav.cdp("Page.enable");
    await nav.cdp("Runtime.enable");
    await nav.cdp("Accessibility.enable");
    return nav;
  }

  constructor(proc, perfil, url, versao) {
    Object.assign(this, { proc, perfil, url, versao, id: 0, pendentes: new Map(), ouvintes: [] });
  }

  conectar() {
    return new Promise((ok, falha) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = () => ok();
      this.ws.onerror = e => falha(e);
      this.ws.onmessage = ev => {
        const m = JSON.parse(ev.data);
        if (m.id && this.pendentes.has(m.id)) {
          const { ok: resolver, falha: rejeitar } = this.pendentes.get(m.id);
          this.pendentes.delete(m.id);
          if (m.error) rejeitar(new Error(m.error.message)); else resolver(m.result);
        } else if (m.method) {
          for (const f of [...this.ouvintes]) f(m.method, m.params);
        }
      };
    });
  }

  cdp(metodo, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method: metodo, params }));
    return new Promise((ok, falha) => this.pendentes.set(id, { ok, falha }));
  }

  // Registra uma função chamada a cada evento do navegador; devolve a função que cancela o registro.
  ouvir(fn) {
    this.ouvintes.push(fn);
    return () => { this.ouvintes = this.ouvintes.filter(g => g !== fn); };
  }

  proximoEvento(metodo, ms = 15000) {
    return new Promise((ok, falha) => {
      const parar = this.ouvir((m, p) => { if (m === metodo) { clearTimeout(t); parar(); ok(p); } });
      const t = setTimeout(() => { parar(); falha(new Error(`Tempo esgotado esperando ${metodo}`)); }, ms);
    });
  }

  async avaliar(expressao) {
    const r = await this.cdp("Runtime.evaluate", { expression: expressao, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }

  async esperar(condicao, ms = 10000) {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      try { if (await this.avaliar(`!!(${condicao})`)) return; } catch { /* página trocando */ }
      await espera(100);
    }
    throw new Error(`Tempo esgotado esperando: ${condicao}`);
  }

  async ir(url) {
    const carregou = this.proximoEvento("Page.loadEventFired");
    await this.cdp("Page.navigate", { url });
    await carregou;
    await espera(300);
  }

  async recarregar() {
    const carregou = this.proximoEvento("Page.loadEventFired");
    await this.cdp("Page.reload");
    await carregou;
    await espera(300);
  }

  async tamanho(largura, altura) {
    await this.cdp("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 1, mobile: largura < 500 });
    await espera(300);
  }

  async foto(arquivo) {
    const r = await this.cdp("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, Buffer.from(r.data, "base64"));
  }

  async tecla(nome, shift = false) {
    const [vk, code, texto] = TECLAS[nome];
    const base = { key: nome, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: shift ? 8 : 0 };
    await this.cdp("Input.dispatchKeyEvent", { type: texto ? "keyDown" : "rawKeyDown", ...base, ...(texto ? { text: texto } : {}) });
    await this.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...base });
    await espera(80);
  }

  // Digita tecla a tecla (necessário em campos como data, que tratam cada tecla).
  async teclarTexto(texto) {
    for (const ch of texto) {
      const digito = /[0-9]/.test(ch);
      const vk = ch.toUpperCase().charCodeAt(0);
      const base = { key: ch, code: digito ? `Digit${ch}` : /[a-z]/i.test(ch) ? `Key${ch.toUpperCase()}` : "", windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
      await this.cdp("Input.dispatchKeyEvent", { type: "keyDown", ...base, text: ch, unmodifiedText: ch });
      await this.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...base });
      await espera(40);
    }
  }

  // Texto inserido no elemento com foco, como faz o teclado.
  async digitar(texto) {
    await this.cdp("Input.insertText", { text: texto });
    await espera(80);
  }

  // Clique de mouse no centro do elemento (cliques = 2 simula o duplo clique).
  async clicar(seletor, cliques = 1) {
    const c = await this.avaliar(`(() => { const e = document.querySelector(${JSON.stringify(seletor)}); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await espera(100);
    for (let i = 1; i <= cliques; i++) {
      await this.cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: c.x, y: c.y, button: "left", clickCount: i });
      await this.cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: c.x, y: c.y, button: "left", clickCount: i });
    }
    await espera(100);
  }

  // Preenche campo controlado pelo React (input, textarea ou select).
  async preencher(seletor, valor) {
    await this.avaliar(`(() => {
      const e = document.querySelector(${JSON.stringify(seletor)});
      const proto = e instanceof HTMLSelectElement ? HTMLSelectElement.prototype : e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(e, ${JSON.stringify(valor)});
      e.dispatchEvent(new Event(e instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    })()`);
    await espera(200);
  }

  async fechar() {
    try { await this.cdp("Browser.close"); } catch { /* já fechado */ }
    try { this.ws.close(); } catch { /* já fechado */ }
    await espera(800);
    try { this.proc.kill(); } catch { /* já encerrado */ }
    try { fs.rmSync(this.perfil, { recursive: true, force: true }); } catch { /* arquivos ainda presos */ }
  }
}
