// Extração simples do texto dos PDFs gerados pelo pdfkit (fontes padrão, codificação WinAnsi).
// Serve para conferir o conteúdo de comprovantes, receitas, atestados e relatórios.
import zlib from "node:zlib";

const cp1252 = new TextDecoder("windows-1252");

function hexParaTexto(hex) {
  const bytes = Buffer.from(hex.replace(/\s+/g, ""), "hex");
  return cp1252.decode(bytes);
}

function conteudoDosStreams(buffer) {
  const bruto = buffer.toString("latin1");
  const saida = [];
  const marca = /stream\r?\n/g;
  let m;
  while ((m = marca.exec(bruto))) {
    const inicio = m.index + m[0].length;
    let fim = bruto.indexOf("endstream", inicio);
    if (fim < 0) break;
    let corte = fim;
    if (bruto[corte - 1] === "\n") corte -= 1;
    if (bruto[corte - 1] === "\r") corte -= 1;
    const dados = buffer.subarray(inicio, corte);
    try {
      saida.push(zlib.inflateSync(dados, { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString("latin1"));
    } catch {
      saida.push(dados.toString("latin1"));
    }
    marca.lastIndex = fim + 9;
  }
  return saida;
}

export function textoDoPdf(buffer) {
  const linhas = new Map();
  let ordem = 0;
  for (const conteudo of conteudoDosStreams(buffer)) {
    for (const bloco of conteudo.match(/BT[\s\S]*?ET/g) || []) {
      const pos = bloco.match(/(-?[\d.]+)\s+(-?[\d.]+)\s+Tm/);
      const chave = `${ordem}:${pos ? pos[2] : "?"}`;
      let texto = "";
      // Em texto justificado o pdfkit não grava o espaço entre palavras: usa um deslocamento
      // negativo no TJ. Deslocamentos de -100 ou menos são tratados como espaço.
      for (const parte of bloco.match(/\[[^\]]*\]\s*TJ|<[0-9a-fA-F\s]*>\s*Tj/g) || []) {
        for (const item of parte.match(/<[0-9a-fA-F\s]*>|-?\d+(?:\.\d+)?/g) || []) {
          if (item.startsWith("<")) texto += hexParaTexto(item.slice(1, -1));
          else if (Number(item) <= -100) texto += " ";
        }
      }
      if (!texto) continue;
      const anterior = [...linhas.keys()].at(-1);
      const mesmaLinha = anterior && anterior.split(":")[1] === chave.split(":")[1];
      if (mesmaLinha) linhas.set(anterior, linhas.get(anterior) + " " + texto);
      else linhas.set(`${ordem++}:${pos ? pos[2] : "?"}`, texto);
    }
  }
  return [...linhas.values()].map(l => l.replace(/\s+/g, " ").trim()).join("\n");
}
