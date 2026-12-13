// Registro de evidências: cada caso de teste gera um arquivo JSON em evidencias/api
// com as requisições feitas, as respostas, o resultado obtido e a situação.
import { test } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { requisicao, sessao } from "./api.mjs";
import { textoDoPdf } from "./pdf.mjs";

// PASTA_EVIDENCIAS_API permite gravar uma rodada à parte (por exemplo, a repetição dos casos que falharam) sem sobrescrever a rodada oficial.
export const PASTA_EVIDENCIAS = process.env.PASTA_EVIDENCIAS_API
  ? path.resolve(process.env.PASTA_EVIDENCIAS_API)
  : path.resolve(import.meta.dirname, "../../../evidencias/api");
fs.mkdirSync(path.join(PASTA_EVIDENCIAS, "pdf"), { recursive: true });

const doisDigitos = n => String(n).padStart(2, "0");
export const dataLocal = (d = new Date()) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
export const horaLocal = (d = new Date()) => `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}:${doisDigitos(d.getSeconds())}`;

function resumir(valor, profundidade = 0) {
  if (Array.isArray(valor)) {
    const itens = valor.slice(0, 4).map(v => resumir(v, profundidade + 1));
    if (valor.length > 4) itens.push(`... mais ${valor.length - 4} itens (total ${valor.length})`);
    return itens;
  }
  if (valor && typeof valor === "object") {
    if (profundidade > 4) return "{...}";
    const saida = {};
    for (const [k, v] of Object.entries(valor)) {
      if (k === "token" && typeof v === "string") saida[k] = v.slice(0, 24) + "...";
      else saida[k] = resumir(v, profundidade + 1);
    }
    return saida;
  }
  if (typeof valor === "string" && valor.length > 400) return valor.slice(0, 400) + "...";
  return valor;
}

class Evidencia {
  constructor(meta) {
    this.meta = meta;
    this.inicio = new Date();
    this.chamadas = [];
    this.obtidos = [];
    this.observacoes = [];
    this.anexos = [];
    this.pdfs = 0;
  }

  // Devolve um "cliente" já autenticado com a conta informada (ou anônimo).
  async como(conta) {
    let token = null;
    let nome = "anônimo";
    if (conta) {
      const s = await sessao(conta);
      token = s.token;
      nome = Array.isArray(conta) ? conta[0] : conta;
    }
    return this.cliente(nome, token);
  }

  cliente(nome, token) {
    const chamar = (metodo, caminho, corpo, extra = {}) => this.chamar(nome, metodo, caminho, { token, corpo, ...extra });
    return {
      token,
      get: c => chamar("GET", c),
      post: (c, corpo) => chamar("POST", c, corpo),
      put: (c, corpo) => chamar("PUT", c, corpo),
      patch: (c, corpo) => chamar("PATCH", c, corpo ?? {}),
      del: c => chamar("DELETE", c),
      bruto: (metodo, c, texto) => chamar(metodo, c, undefined, { textoBruto: texto }),
    };
  }

  async chamar(nome, metodo, caminho, opcoes) {
    const quando = new Date();
    const r = await requisicao(metodo, caminho, opcoes);
    const registro = {
      hora: horaLocal(quando), conta: nome, metodo, caminho,
      corpo: opcoes.textoBruto ?? opcoes.corpo, status: r.status, ms: r.ms,
    };
    if (Buffer.isBuffer(r.dados)) {
      this.pdfs += 1;
      const arquivo = `pdf/${this.meta.id}_${this.pdfs}.pdf`;
      fs.writeFileSync(path.join(PASTA_EVIDENCIAS, arquivo), r.dados);
      r.texto = textoDoPdf(r.dados);
      registro.resposta = { pdf: `${r.dados.length} bytes`, arquivo, texto: r.texto };
      this.anexos.push(arquivo);
    } else {
      registro.resposta = resumir(r.dados);
    }
    this.chamadas.push(registro);
    return r;
  }

  obtido(texto) { this.obtidos.push(texto); }
  observar(texto) { this.observacoes.push(texto); }

  salvar(situacao, falha) {
    const fim = new Date();
    const base = `${this.meta.id}_${dataLocal(this.inicio)}_${situacao.toLowerCase()}`;
    for (const f of fs.readdirSync(PASTA_EVIDENCIAS)) {
      if (f.startsWith(this.meta.id + "_") && f.endsWith(".json")) fs.unlinkSync(path.join(PASTA_EVIDENCIAS, f));
    }
    const registro = {
      ...this.meta,
      executadoEm: `${dataLocal(this.inicio)} ${horaLocal(this.inicio)}`,
      duracaoMs: fim - this.inicio,
      situacao,
      obtido: this.obtidos.join(" "),
      falha: falha || null,
      observacoes: this.observacoes,
      anexos: this.anexos,
      chamadas: this.chamadas,
    };
    fs.writeFileSync(path.join(PASTA_EVIDENCIAS, base + ".json"), JSON.stringify(registro, null, 2), "utf8");
  }
}

// Declara um caso de teste: meta traz id, requisitos, título, técnica, pré-condições, passos e resultado esperado.
export function caso(meta, corpo, opcoes = {}) {
  test(`${meta.id} · ${meta.titulo}`, { timeout: opcoes.timeout ?? 120000 }, async () => {
    const ev = new Evidencia(meta);
    try {
      await corpo(ev);
      ev.salvar("Passou");
    } catch (erro) {
      ev.salvar("Falhou", erro.message);
      throw erro;
    }
  });
}
