// Verificações de acessibilidade (RNF04) feitas no próprio navegador:
// nome acessível pela árvore de acessibilidade do Chrome, contraste pelo cálculo da WCAG 2.1
// e ordem de foco pela tecla Tab.

const PAPEIS = new Set(["button", "textbox", "combobox", "checkbox", "link", "tab", "spinbutton", "searchbox",
  "radio", "listbox", "slider", "switch", "menuitem", "date", "DateTime", "dateTime", "InputTime", "inputTime", "PopUpButton"]);
const NAO_CONTROLES = new Set(["RootWebArea", "WebArea", "generic", "none", "presentation", "StaticText", "InlineTextBox",
  "main", "region", "log", "navigation", "banner", "group", "paragraph", "list", "listitem", "form", "complementary",
  "contentinfo", "heading", "image", "LineBreak", "LabelText", "Section", "article", "table", "row", "cell",
  "rowgroup", "columnheader", "rowheader", "tablist", "DescriptionList", "term", "definition", "strong", "emphasis"]);
const CAMPOS_DE_DATA = new Set(["date", "DateTime", "dateTime", "InputTime", "inputTime", "time"]);

const propriedades = n => Object.fromEntries((n.properties || []).map(p => [p.name, p.value?.value]));

// Controles da página (o que se pode focar ou acionar) com o nome acessível calculado pelo navegador.
export async function nomesAcessiveis(nav) {
  const { nodes } = await nav.cdp("Accessibility.getFullAXTree");
  const porId = new Map(nodes.map(n => [n.nodeId, n]));
  const dentroDeData = n => {
    for (let p = porId.get(n.parentId); p; p = porId.get(p.parentId)) if (CAMPOS_DE_DATA.has(p.role?.value)) return true;
    return false;
  };
  return nodes
    .filter(n => !n.ignored)
    .filter(n => {
      const papel = n.role?.value;
      return PAPEIS.has(papel) || (propriedades(n).focusable === true && !NAO_CONTROLES.has(papel));
    })
    .filter(n => !dentroDeData(n))
    .map(n => {
      const fonte = (n.name?.sources || []).find(s => s.value && !s.superseded);
      return {
        papel: n.role.value,
        nome: String(n.name?.value ?? "").trim(),
        origem: fonte ? (fonte.attribute || fonte.type) : null,
      };
    });
}

// Nome, papel e estados acessíveis de um elemento específico.
export async function nomeDe(nav, seletor) {
  const { root } = await nav.cdp("DOM.getDocument", { depth: 0 });
  const { nodeId } = await nav.cdp("DOM.querySelector", { nodeId: root.nodeId, selector: seletor });
  if (!nodeId) return null;
  const { nodes } = await nav.cdp("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
  const n = nodes.find(x => !x.ignored) || nodes[0];
  return { papel: n.role?.value, nome: String(n.name?.value ?? "").trim(), estados: propriedades(n) };
}

// Contraste de todo texto visível. Para fundos em degradê linear, calcula a cor do degradê
// nos quatro cantos do texto e usa o pior caso. Camadas semitransparentes são compostas.
export const SCRIPT_CONTRASTE = String.raw`(() => {
  const cor = s => { const m = /rgba?\(([^)]+)\)/.exec(s || ""); if (!m) return null; const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const razao = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const sobre = (f, u) => ({ r: f.r * f.a + u.r * (1 - f.a), g: f.g * f.a + u.g * (1 - f.a), b: f.b * f.a + u.b * (1 - f.a), a: 1 });
  const hex = c => "#" + [c.r, c.g, c.b].map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
  const mistura = (a, b, u) => { const A = a.a + (b.a - a.a) * u; if (A <= 0) return { r: 0, g: 0, b: 0, a: 0 }; const k = c => (a[c] * a.a + (b[c] * b.a - a[c] * a.a) * u) / A; return { r: k("r"), g: k("g"), b: k("b"), a: A }; };
  const DIRECOES = { "to top": 0, "to right": 90, "to bottom": 180, "to left": 270 };
  function degrade(el, x, y) {
    const bg = getComputedStyle(el).backgroundImage;
    if (!bg || !bg.startsWith("linear-gradient")) return null;
    const ang = /(-?[\d.]+)deg/.exec(bg);
    const dir = /linear-gradient\((to [a-z ]+),/.exec(bg);
    const theta = (ang ? Number(ang[1]) : dir && DIRECOES[dir[1]] !== undefined ? DIRECOES[dir[1]] : 180) * Math.PI / 180;
    const paradas = [...bg.matchAll(/rgba?\([^)]+\)(?:\s+([\d.]+)%)?/g)].map(m => ({ c: cor(m[0]), p: m[1] !== undefined ? Number(m[1]) / 100 : null }));
    if (!paradas.length) return null;
    paradas[0].p ??= 0; paradas[paradas.length - 1].p ??= 1;
    for (let i = 1; i < paradas.length - 1; i++) if (paradas[i].p === null) { let j = i; while (paradas[j].p === null) j++; for (let k = i; k < j; k++) paradas[k].p = paradas[i - 1].p + (paradas[j].p - paradas[i - 1].p) * (k - i + 1) / (j - i + 1); }
    const r = el.getBoundingClientRect();
    const dx = Math.sin(theta), dy = -Math.cos(theta);
    const L = Math.abs(r.width * dx) + Math.abs(r.height * dy);
    const t = Math.min(1, Math.max(0, ((x - r.x - r.width / 2) * dx + (y - r.y - r.height / 2) * dy) / L + 0.5));
    if (t <= paradas[0].p) return paradas[0].c;
    for (let i = 0; i < paradas.length - 1; i++) {
      const a = paradas[i], b = paradas[i + 1];
      if (t >= a.p && t <= b.p) return mistura(a.c, b.c, b.p === a.p ? 0 : (t - a.p) / (b.p - a.p));
    }
    return paradas[paradas.length - 1].c;
  }
  function fundo(el, x, y) {
    const camadas = [];
    for (let e = el; e; e = e.parentElement) {
      const g = degrade(e, x, y);
      if (g && g.a > 0) camadas.push(g);
      if (g && g.a >= 1) break;
      const c = cor(getComputedStyle(e).backgroundColor);
      if (c && c.a > 0) { camadas.push(c); if (c.a >= 1) break; }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = camadas.length - 1; i >= 0; i--) base = sobre(camadas[i], base);
    return base;
  }
  const problemas = [], vistos = new Set();
  let verificados = 0;
  for (const el of document.querySelectorAll("body *")) {
    const texto = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
    if (!texto || el.closest("[aria-hidden=true]") || el.matches(":disabled") || el.closest("fieldset:disabled")) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility !== "visible" || !el.getClientRects().length) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.right <= 0 || r.left >= innerWidth) continue;
    let opac = 1; for (let e = el; e; e = e.parentElement) opac *= Number(getComputedStyle(e).opacity);
    const tam = parseFloat(cs.fontSize), negrito = Number(cs.fontWeight) >= 700;
    const minimo = tam >= 24 || (tam >= 18.66 && negrito) ? 3 : 4.5;
    let pior = Infinity, cf = null, ct = null;
    for (const [x, y] of [[r.x + 1, r.y + 1], [r.right - 1, r.y + 1], [r.x + 1, r.bottom - 1], [r.right - 1, r.bottom - 1]]) {
      const f = fundo(el, x, y);
      const tc = cor(cs.color); const t = sobre({ ...tc, a: tc.a * opac }, f);
      const k = razao(t, f);
      if (k < pior) { pior = k; cf = f; ct = t; }
    }
    verificados++;
    const item = { texto: texto.replace(/\s+/g, " ").slice(0, 60), elemento: el.tagName.toLowerCase() + (typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).join(".") : ""), fonte: Math.round(tam * 10) / 10, cor: hex(ct), fundo: hex(cf), razao: Math.round(pior * 100) / 100, minimo };
    const chave = item.texto + item.cor + item.fundo;
    if (pior < minimo && !vistos.has(chave)) { vistos.add(chave); problemas.push(item); }
  }
  return { verificados, problemas };
})()`;

export const contraste = nav => nav.avaliar(SCRIPT_CONTRASTE);

const SCRIPT_FOCO = `(() => {
  const e = document.activeElement;
  if (!e || e === document.body || e === document.documentElement) return null;
  const cs = getComputedStyle(e);
  const r = e.getBoundingClientRect();
  const rotulo = e.labels && e.labels.length ? e.labels[0].innerText : "";
  return {
    tag: e.tagName.toLowerCase(), id: e.id || null,
    texto: (e.getAttribute("aria-label") || rotulo || e.innerText || e.placeholder || e.value || "").trim().replace(/\\s+/g, " ").slice(0, 40),
    visivel: r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
    // Campo de data com o foco no botão do calendário: o navegador desenha o próprio anel em volta do ícone
    // (o campo deixa de casar com :focus), então o indicador existe mesmo sem outline no campo.
    indicador: (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== "none"
      || (/^(date|time|datetime-local|month|week)$/.test(e.type || "") && !e.matches(":focus")),
  };
})()`;

export const focoAtual = nav => nav.avaliar(SCRIPT_FOCO);

export const tirarFoco = nav => nav.avaliar("document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0)");

const chaveDe = f => `${f.tag}#${f.id}|${f.texto}`;

// Percorre a página com Tab a partir do início e devolve a ordem de foco
// (paradas repetidas em sequência, como as partes de um campo de data, contam uma vez).
export async function ordemDeFoco(nav, maximo = 40) {
  await tirarFoco(nav);
  const ordem = [];
  for (let i = 0; i < maximo; i++) {
    await nav.tecla("Tab");
    const f = await focoAtual(nav);
    if (!f) break;
    const chave = chaveDe(f);
    if (ordem.length && ordem[0].chave === chave) break;
    if (ordem.length && ordem.at(-1).chave === chave) continue;
    ordem.push({ ...f, chave });
  }
  return ordem;
}

// Avança com Tab até o elemento cujo texto ou id combina com o padrão; devolve o alvo e o caminho percorrido.
export async function tabAte(nav, padrao, maximo = 60) {
  const caminho = [];
  for (let i = 0; i < maximo; i++) {
    await nav.tecla("Tab");
    const f = await focoAtual(nav);
    if (!f) continue;
    if (!caminho.length || chaveDe(caminho.at(-1)) !== chaveDe(f)) caminho.push(f);
    if (padrao.test(f.texto) || padrao.test(f.id || "")) return { alvo: f, caminho };
  }
  throw new Error(`O foco não chegou a ${padrao} com ${maximo} toques em Tab`);
}
