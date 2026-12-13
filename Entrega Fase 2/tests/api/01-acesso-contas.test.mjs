// RF01, RF02, RN01 a RN04: login, contas de acesso e senhas.
import assert from "node:assert/strict";
import { caso } from "./apoio/evidencia.mjs";
import { CONTAS, requisicao } from "./apoio/api.mjs";
import { RODADA, novaFicha, fichaDe } from "./apoio/massa.mjs";

let seq = 0;
const emailQA = tipo => `qa.${tipo}.${RODADA}${++seq}@teste.dev`;

async function criarSecretariaQA(admin, senha = "QaTeste@2026") {
  const email = emailQA("secretaria");
  const r = await admin.post("/usuarios", { nome: "QA Secretária Teste", email, senha, perfil: "SECRETARIA" });
  assert.equal(r.status, 201, "pré-condição: criar secretária QA");
  return { id: r.dados._id, conta: [email, senha, "SECRETARIA"] };
}

caso({
  id: "CT-001", requisitos: "RF01, RNF02",
  titulo: "Login válido dos quatro perfis devolve o token e não devolve a senha",
  tecnica: "Partição de equivalência (credenciais válidas)",
  precondicoes: "Dados iniciais restaurados (seed).",
  passos: [
    "Enviar POST /api/auth/login com as contas admin, joana.lima, helena.costa e ana.souza e as senhas do guia",
    "Conferir o código, o perfil devolvido e os campos do usuário",
  ],
  esperado: "200 nas quatro contas, com token e perfil correto (ADMIN, SECRETARIA, MEDICO, PACIENTE); nenhum campo de senha ou hash na resposta.",
}, async ev => {
  const anonimo = await ev.como(null);
  const vistos = [];
  for (const nome of ["admin", "joana", "helena", "ana"]) {
    const [email, senha] = CONTAS[nome];
    const r = await anonimo.post("/auth/login", { email, senha });
    const u = (r.dados && r.dados.usuario) || {};
    vistos.push({ nome, status: r.status, perfil: u.perfil, token: Boolean(r.dados && r.dados.token), senha: "senhaHash" in u || "senha" in u });
  }
  ev.obtido(vistos.map(v => `${v.nome}: ${v.status} (${v.perfil})`).join("; ") + ".");
  ev.obtido(vistos.some(v => v.senha) ? "Alguma resposta trouxe a senha." : "Nenhuma resposta trouxe senha ou hash.");
  for (const v of vistos) {
    assert.equal(v.status, 200);
    assert.ok(v.token);
    assert.ok(!v.senha, "resposta não deve trazer a senha");
  }
  assert.deepEqual(vistos.map(v => v.perfil), ["ADMIN", "SECRETARIA", "MEDICO", "PACIENTE"]);
});

caso({
  id: "CT-002", requisitos: "RF01, RNF01, RNF02",
  titulo: "Login com senha errada, e-mail inexistente ou senha vazia é recusado",
  tecnica: "Partição de equivalência (classes inválidas)",
  precondicoes: "Dados iniciais restaurados.",
  passos: [
    "POST /api/auth/login com ana.souza@email.dev e senha Errada@2026",
    "POST /api/auth/login com nao.existe@medagenda.dev e senha Paciente@2026",
    "POST /api/auth/login com ana.souza@email.dev e senha vazia",
  ],
  esperado: "401 \"E-mail ou senha inválidos\" nos dois primeiros (mesma mensagem, sem dizer qual dado está errado) e 400 \"Informe e-mail e senha\" no terceiro; nenhum token.",
}, async ev => {
  const anonimo = await ev.como(null);
  const errada = await anonimo.post("/auth/login", { email: "ana.souza@email.dev", senha: "Errada@2026" });
  const inexistente = await anonimo.post("/auth/login", { email: "nao.existe@medagenda.dev", senha: "Paciente@2026" });
  const vazia = await anonimo.post("/auth/login", { email: "ana.souza@email.dev", senha: "" });
  ev.obtido(`Senha errada: ${errada.status} "${errada.dados.erro}". E-mail inexistente: ${inexistente.status} "${inexistente.dados.erro}". Senha vazia: ${vazia.status} "${vazia.dados.erro}".`);
  assert.equal(errada.status, 401);
  assert.equal(inexistente.status, 401);
  assert.equal(errada.dados.erro, inexistente.dados.erro);
  assert.equal(vazia.status, 400);
  assert.ok(!errada.dados.token && !inexistente.dados.token && !vazia.dados.token);
});

caso({
  id: "CT-003", requisitos: "RN04, RF01",
  titulo: "Conta desativada não consegue entrar no sistema",
  tecnica: "Partição de equivalência (conta inativa)",
  precondicoes: "Dados iniciais restaurados; pedro.santos@medagenda.dev está desativado na carga inicial.",
  passos: [
    "Conferir como administrador que a conta de Pedro Santos está com ativo = false",
    "POST /api/auth/login com pedro.santos@medagenda.dev e Secretaria@2026",
  ],
  esperado: "Login recusado (401 ou 403) com mensagem em português; nenhum token emitido.",
}, async ev => {
  const admin = await ev.como("admin");
  const lista = await admin.get("/usuarios?perfil=SECRETARIA");
  const pedro = lista.dados.find(u => u.email === "pedro.santos@medagenda.dev");
  const anonimo = await ev.como(null);
  const r = await anonimo.post("/auth/login", { email: "pedro.santos@medagenda.dev", senha: "Secretaria@2026" });
  ev.obtido(`Conta de Pedro com ativo = ${pedro && pedro.ativo}. Login respondeu ${r.status}${r.dados.token ? " e emitiu token de sessão" : ""}.`);
  assert.equal(pedro.ativo, false, "pré-condição");
  assert.ok([401, 403].includes(r.status), `esperado 401/403, recebido ${r.status}`);
  assert.ok(!r.dados.token);
});

caso({
  id: "CT-004", requisitos: "RF02, RN04",
  titulo: "Administrador desativa e reativa uma conta de acesso",
  tecnica: "Transição de estados (conta ativa → inativa → ativa)",
  precondicoes: "Logado como admin; secretária QA criada no próprio teste.",
  passos: [
    "Criar a secretária QA e fazer login com ela",
    "PATCH /api/usuarios/{id}/ativo com {\"ativo\": false}",
    "Tentar login com a conta desativada",
    "PATCH /api/usuarios/{id}/ativo com {\"ativo\": true} e repetir o login",
  ],
  esperado: "Desativação e reativação respondem 200 com o campo ativo alterado; com a conta inativa o login é recusado (401/403); depois de reativada o login volta a funcionar (200).",
}, async ev => {
  const admin = await ev.como("admin");
  const { id, conta } = await criarSecretariaQA(admin);
  const anonimo = await ev.como(null);
  const antes = await anonimo.post("/auth/login", { email: conta[0], senha: conta[1] });
  const off = await admin.patch(`/usuarios/${id}/ativo`, { ativo: false });
  const inativa = await anonimo.post("/auth/login", { email: conta[0], senha: conta[1] });
  const on = await admin.patch(`/usuarios/${id}/ativo`, { ativo: true });
  const depois = await anonimo.post("/auth/login", { email: conta[0], senha: conta[1] });
  ev.obtido(`Login inicial ${antes.status}. Desativar: ${off.status} (ativo = ${off.dados.ativo}). Login com a conta inativa: ${inativa.status}${inativa.dados.token ? ", com token" : ""}. Reativar: ${on.status} (ativo = ${on.dados.ativo}). Login após reativar: ${depois.status}.`);
  assert.equal(off.status, 200);
  assert.equal(off.dados.ativo, false);
  assert.equal(on.status, 200);
  assert.equal(on.dados.ativo, true);
  assert.equal(depois.status, 200);
  assert.ok([401, 403].includes(inativa.status), `login com conta inativa: esperado 401/403, recebido ${inativa.status}`);
});

caso({
  id: "CT-005", requisitos: "RN04",
  titulo: "Administrador não pode desativar a própria conta",
  tecnica: "Tabela de decisão (quem desativa × conta alvo)",
  precondicoes: "Logado como admin.",
  passos: ["PATCH /api/usuarios/{id do admin}/ativo com {\"ativo\": false}", "Fazer login de novo como admin"],
  esperado: "422 \"O administrador não pode desativar a própria conta\"; a conta continua ativa e o login funciona.",
}, async ev => {
  const admin = await ev.como("admin");
  const eu = await admin.get("/perfil");
  const r = await admin.patch(`/usuarios/${eu.dados._id}/ativo`, { ativo: false });
  const anonimo = await ev.como(null);
  const login = await anonimo.post("/auth/login", { email: CONTAS.admin[0], senha: CONTAS.admin[1] });
  ev.obtido(`${r.status} "${r.dados.erro}". Login do admin em seguida: ${login.status}.`);
  assert.equal(r.status, 422);
  assert.equal(login.status, 200);
});

caso({
  id: "CT-006", requisitos: "RF02, RN01, RNF01",
  titulo: "Administrador cria contas de secretária, médico e paciente",
  tecnica: "Tabela de decisão (perfil da conta criada)",
  precondicoes: "Logado como admin; ficha QA sem conta criada pela recepção.",
  passos: [
    "POST /api/usuarios com perfil SECRETARIA",
    "POST /api/usuarios com perfil MEDICO, CRM/PB 54321, Dermatologia, R$ 220,00, 30 min e agenda de terça 08:00–12:00",
    "POST /api/usuarios com perfil PACIENTE vinculado à ficha QA",
  ],
  esperado: "201 nos três cadastros, com o perfil correto e sem a senha na resposta.",
}, async ev => {
  const admin = await ev.como("admin");
  const ficha = await novaFicha();
  const sec = await admin.post("/usuarios", { nome: "QA Secretária Cadastro", email: emailQA("sec"), senha: "QaTeste@2026", perfil: "SECRETARIA" });
  const med = await admin.post("/usuarios", {
    nome: "Dr. QA Cadastro", email: emailQA("med"), senha: "QaTeste@2026", perfil: "MEDICO",
    crm: "CRM/PB 54321", especialidade: "Dermatologia", valorConsulta: 220, duracaoConsulta: 30,
    agenda: [{ diaSemana: 2, inicio: "08:00", fim: "12:00" }],
  });
  const pac = await admin.post("/usuarios", { nome: ficha.nome, email: emailQA("pac"), senha: "QaTeste@2026", perfil: "PACIENTE", pacienteId: ficha._id });
  const semSenha = [sec, med, pac].every(r => r.dados && !("senhaHash" in r.dados));
  ev.obtido(`Secretária: ${sec.status} (${sec.dados.perfil}); médico: ${med.status} (${med.dados.perfil}); paciente: ${pac.status} (${pac.dados.perfil}). ${semSenha ? "Nenhuma resposta trouxe a senha." : "Resposta com senha."}`);
  assert.equal(sec.status, 201);
  assert.equal(med.status, 201);
  assert.equal(pac.status, 201);
  assert.ok(semSenha);
});

caso({
  id: "CT-007", requisitos: "RN01",
  titulo: "Não é possível criar outro administrador",
  tecnica: "Partição de equivalência (perfil não permitido)",
  precondicoes: "Logado como admin.",
  passos: ["POST /api/usuarios com perfil ADMIN e dados válidos", "Listar as contas com perfil ADMIN"],
  esperado: "Cadastro recusado (400) e continua existindo um único administrador.",
}, async ev => {
  const admin = await ev.como("admin");
  const r = await admin.post("/usuarios", { nome: "QA Segundo Admin", email: emailQA("admin"), senha: "QaTeste@2026", perfil: "ADMIN" });
  const admins = await admin.get("/usuarios?perfil=ADMIN");
  ev.obtido(`${r.status} "${r.dados.erro}"${r.dados.detalhes ? ` (${r.dados.detalhes.join("; ")})` : ""}. Administradores cadastrados: ${admins.dados.length}.`);
  assert.equal(r.status, 400);
  assert.equal(admins.dados.length, 1);
});

caso({
  id: "CT-008", requisitos: "RN01, RNF01",
  titulo: "Conta de paciente exige ficha e cada ficha tem no máximo uma conta",
  tecnica: "Partição de equivalência (sem ficha / ficha já vinculada)",
  precondicoes: "Logado como admin; a ficha de Ana Beatriz Souza já tem conta.",
  passos: [
    "POST /api/usuarios com perfil PACIENTE sem pacienteId",
    "POST /api/usuarios com perfil PACIENTE e pacienteId da ficha de Ana Beatriz Souza",
  ],
  esperado: "Sem ficha: 400 pedindo o vínculo. Ficha já vinculada: 409 \"Esta ficha já tem uma conta de acesso\".",
}, async ev => {
  const admin = await ev.como("admin");
  const ana = await fichaDe("Ana Beatriz");
  const semFicha = await admin.post("/usuarios", { nome: "QA Paciente Sem Ficha", email: emailQA("semficha"), senha: "QaTeste@2026", perfil: "PACIENTE" });
  const repetida = await admin.post("/usuarios", { nome: "QA Outra Conta da Ana", email: emailQA("ana2"), senha: "QaTeste@2026", perfil: "PACIENTE", pacienteId: ana._id });
  ev.obtido(`Sem ficha: ${semFicha.status} (${(semFicha.dados.detalhes || [semFicha.dados.erro]).join("; ")}). Ficha da Ana: ${repetida.status} "${repetida.dados.erro}".`);
  assert.equal(semFicha.status, 400);
  assert.equal(repetida.status, 409);
});

caso({
  id: "CT-009", requisitos: "RN02, RNF01",
  titulo: "E-mail de acesso é único, sem diferenciar maiúsculas e minúsculas",
  tecnica: "Partição de equivalência (e-mail repetido escrito em maiúsculas)",
  precondicoes: "Logado como admin; joana.lima@medagenda.dev já existe.",
  passos: [
    "POST /api/usuarios (secretária) com o e-mail JOANA.LIMA@MEDAGENDA.DEV",
    "POST /api/auth/login com ANA.SOUZA@EMAIL.DEV e a senha correta",
  ],
  esperado: "Cadastro recusado com 409 \"E-mail já cadastrado\"; login com o e-mail em maiúsculas aceito (200).",
}, async ev => {
  const admin = await ev.como("admin");
  const r = await admin.post("/usuarios", { nome: "QA Joana Repetida", email: "JOANA.LIMA@MEDAGENDA.DEV", senha: "QaTeste@2026", perfil: "SECRETARIA" });
  const anonimo = await ev.como(null);
  const login = await anonimo.post("/auth/login", { email: "ANA.SOUZA@EMAIL.DEV", senha: "Paciente@2026" });
  ev.obtido(`Cadastro: ${r.status} "${r.dados.erro}". Login em maiúsculas: ${login.status}.`);
  assert.equal(r.status, 409);
  assert.equal(login.status, 200);
});

caso({
  id: "CT-010", requisitos: "RN03",
  titulo: "Senha com 7 caracteres é recusada e com 8 caracteres é aceita",
  tecnica: "Análise de valor limite (mínimo de 8 caracteres)",
  precondicoes: "Logado como admin.",
  passos: [
    "POST /api/usuarios (secretária) com a senha Qa1234a (7 caracteres)",
    "POST /api/usuarios (secretária) com a senha Qa12345a (8 caracteres)",
  ],
  esperado: "7 caracteres: 400 com a regra da senha. 8 caracteres: 201.",
}, async ev => {
  const admin = await ev.como("admin");
  const sete = await admin.post("/usuarios", { nome: "QA Senha Sete", email: emailQA("sete"), senha: "Qa1234a", perfil: "SECRETARIA" });
  const oito = await admin.post("/usuarios", { nome: "QA Senha Oito", email: emailQA("oito"), senha: "Qa12345a", perfil: "SECRETARIA" });
  ev.obtido(`7 caracteres: ${sete.status}${sete.dados.detalhes ? ` (${sete.dados.detalhes.join("; ")})` : ""}. 8 caracteres: ${oito.status}.`);
  assert.equal(sete.status, 400);
  assert.equal(oito.status, 201);
});

caso({
  id: "CT-011", requisitos: "RN03",
  titulo: "Senha sem maiúscula, sem minúscula ou sem número é recusada",
  tecnica: "Partição de equivalência (três classes inválidas)",
  precondicoes: "Logado como admin.",
  passos: [
    "POST /api/usuarios com a senha qateste2026 (sem maiúscula)",
    "POST /api/usuarios com a senha QATESTE2026 (sem minúscula)",
    "POST /api/usuarios com a senha QaTesteSenha (sem número)",
  ],
  esperado: "400 nos três casos, com a mensagem da regra de senha; nenhuma conta criada.",
}, async ev => {
  const admin = await ev.como("admin");
  const saida = [];
  for (const senha of ["qateste2026", "QATESTE2026", "QaTesteSenha"]) {
    const r = await admin.post("/usuarios", { nome: "QA Senha Fraca", email: emailQA("fraca"), senha, perfil: "SECRETARIA" });
    saida.push([senha, r.status]);
  }
  ev.obtido(saida.map(([s, c]) => `${s}: ${c}`).join("; ") + ".");
  for (const [, c] of saida) assert.equal(c, 400);
});

caso({
  id: "CT-012", requisitos: "RN03, RF14",
  titulo: "Troca da própria senha exige a senha atual correta",
  tecnica: "Partição de equivalência (senha atual certa / errada)",
  precondicoes: "Secretária QA criada pelo admin e logada.",
  passos: [
    "PUT /api/perfil/senha com senhaAtual errada e novaSenha NovaSenha2026",
    "PUT /api/perfil/senha com a senhaAtual correta e novaSenha NovaSenha2026",
    "Login com a senha nova e com a antiga",
  ],
  esperado: "Senha atual errada: 400 \"Senha atual incorreta\". Senha atual certa: 204. Depois disso a senha nova entra (200) e a antiga é recusada (401).",
}, async ev => {
  const admin = await ev.como("admin");
  const { conta } = await criarSecretariaQA(admin);
  const eu = await ev.como(conta);
  const errada = await eu.put("/perfil/senha", { senhaAtual: "Errada@2026", novaSenha: "NovaSenha2026" });
  const certa = await eu.put("/perfil/senha", { senhaAtual: conta[1], novaSenha: "NovaSenha2026" });
  const anonimo = await ev.como(null);
  const nova = await anonimo.post("/auth/login", { email: conta[0], senha: "NovaSenha2026" });
  const antiga = await anonimo.post("/auth/login", { email: conta[0], senha: conta[1] });
  ev.obtido(`Senha atual errada: ${errada.status} "${errada.dados && errada.dados.erro}". Senha atual certa: ${certa.status}. Login com a nova: ${nova.status}; com a antiga: ${antiga.status}.`);
  assert.equal(errada.status, 400);
  assert.equal(certa.status, 204);
  assert.equal(nova.status, 200);
  assert.equal(antiga.status, 401);
});

caso({
  id: "CT-013", requisitos: "RN03, RF14",
  titulo: "Troca da própria senha não aceita senha fraca",
  tecnica: "Partição de equivalência (nova senha fora da regra)",
  precondicoes: "Secretária QA criada pelo admin e logada.",
  passos: ["PUT /api/perfil/senha com a senha atual correta e novaSenha abc", "Tentar login com a senha abc"],
  esperado: "400 com a regra de senha (mínimo de 8 caracteres, maiúscula, minúscula e número); a senha antiga continua valendo.",
}, async ev => {
  const admin = await ev.como("admin");
  const { conta } = await criarSecretariaQA(admin);
  const eu = await ev.como(conta);
  const r = await eu.put("/perfil/senha", { senhaAtual: conta[1], novaSenha: "abc" });
  const anonimo = await ev.como(null);
  const fraca = await anonimo.post("/auth/login", { email: conta[0], senha: "abc" });
  ev.obtido(`Troca respondeu ${r.status}${r.status === 204 ? " (senha trocada)" : ""}. Login com a senha "abc": ${fraca.status}.`);
  assert.equal(r.status, 400, `esperado 400, recebido ${r.status}`);
});

caso({
  id: "CT-014", requisitos: "RF02, RN03",
  titulo: "Redefinição de senha pelo administrador segue a regra de senha",
  tecnica: "Partição de equivalência (senha fraca / senha válida)",
  precondicoes: "Logado como admin; secretária QA criada no teste.",
  passos: [
    "POST /api/usuarios/{id}/senha com novaSenha 123",
    "POST /api/usuarios/{id}/senha com novaSenha Redefinida2026",
    "Login da secretária QA com Redefinida2026",
  ],
  esperado: "Senha 123: 400 \"Senha fraca...\". Senha válida: 204 e o login com ela funciona (200).",
}, async ev => {
  const admin = await ev.como("admin");
  const { id, conta } = await criarSecretariaQA(admin);
  const fraca = await admin.post(`/usuarios/${id}/senha`, { novaSenha: "123" });
  const forte = await admin.post(`/usuarios/${id}/senha`, { novaSenha: "Redefinida2026" });
  const anonimo = await ev.como(null);
  const login = await anonimo.post("/auth/login", { email: conta[0], senha: "Redefinida2026" });
  ev.obtido(`Senha 123: ${fraca.status} "${fraca.dados && fraca.dados.erro}". Senha Redefinida2026: ${forte.status}. Login: ${login.status}.`);
  assert.equal(fraca.status, 400);
  assert.equal(forte.status, 204);
  assert.equal(login.status, 200);
});
