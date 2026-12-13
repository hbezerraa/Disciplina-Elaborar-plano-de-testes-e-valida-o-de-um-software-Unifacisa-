// Cliente HTTP da API do MedAgenda usado pelos testes.
export const API = process.env.MEDAGENDA_API || "http://localhost:3000/api";

// Contas da carga inicial (seed), conforme o guia do sistema.
export const CONTAS = {
  admin: ["admin@medagenda.dev", "Admin@2026", "ADMIN"],
  joana: ["joana.lima@medagenda.dev", "Secretaria@2026", "SECRETARIA"],
  pedro: ["pedro.santos@medagenda.dev", "Secretaria@2026", "SECRETARIA"],
  helena: ["helena.costa@medagenda.dev", "Medico@2026", "MEDICO"],
  ricardo: ["ricardo.alves@medagenda.dev", "Medico@2026", "MEDICO"],
  marina: ["marina.duarte@medagenda.dev", "Medico@2026", "MEDICO"],
  ana: ["ana.souza@email.dev", "Paciente@2026", "PACIENTE"],
  carlos: ["carlos.lima@email.dev", "Paciente@2026", "PACIENTE"],
  fernanda: ["fernanda.rocha@email.dev", "Paciente@2026", "PACIENTE"],
  luiza: ["luiza.costa@email.dev", "Paciente@2026", "PACIENTE"],
};

export async function requisicao(metodo, caminho, { token, corpo, textoBruto } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (textoBruto !== undefined) {
    headers["Content-Type"] = "application/json";
    body = textoBruto;
  } else if (corpo !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(corpo);
  }
  const t0 = performance.now();
  const r = await fetch(API + caminho, { method: metodo, headers, body });
  const tipo = r.headers.get("content-type") || "";
  let dados = null;
  if (r.status !== 204) {
    if (tipo.includes("json")) dados = await r.json();
    else if (tipo.includes("pdf")) dados = Buffer.from(await r.arrayBuffer());
    else dados = await r.text();
  }
  return { status: r.status, tipo, dados, ms: Math.round(performance.now() - t0) };
}

const sessoes = new Map();

// Faz login (uma vez por conta) e devolve { token, usuario }.
export async function sessao(conta) {
  const [email, senha] = Array.isArray(conta) ? conta : CONTAS[conta];
  if (sessoes.has(email)) return sessoes.get(email);
  const r = await requisicao("POST", "/auth/login", { corpo: { email, senha } });
  if (r.status !== 200) throw new Error(`Login de ${email} falhou (${r.status})`);
  const s = { token: r.dados.token, usuario: r.dados.usuario };
  sessoes.set(email, s);
  return s;
}

export function esquecerSessao(email) {
  sessoes.delete(email);
}
