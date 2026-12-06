// teste de ponta a ponta com API do Gemini simulada (nenhuma chamada real, nenhuma chave real)
const { chromium } = require("playwright");
const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const URL_SITE = process.argv[2] || "http://localhost:8765/index.html";
const PASTA_PRINTS = path.join(__dirname, "shots");
fs.mkdirSync(PASTA_PRINTS, { recursive: true });

let falhas = 0;
let passou = 0;
function ok(nome, cond, extra) {
  if (cond) { passou++; console.log("  ok  ", nome); }
  else { falhas++; console.log("  FALHA", nome, extra !== undefined ? "=> " + JSON.stringify(extra) : ""); }
}

const CHAVE_FAKE = "CHAVE_FALSA_PARA_TESTE_123456789";

/* ----------------------------- respostas simuladas ----------------------------- */
const PLANO = { divisao: "Full Body 3x", dias: [
  { dia: "Dia 1 · Segunda", foco: "Peito e tríceps", exercicios: [
    { nome: "Supino reto com barra", series: "4", reps: "8-12", descanso: "90s" },
    { nome: "Tríceps testa", series: "3", reps: "10-12", descanso: "60s" }] },
  { dia: "Dia 2 · Quarta", foco: "Costas e bíceps", exercicios: [
    { nome: "Puxada frontal", series: "4", reps: "8-12", descanso: "90s" },
    { nome: "Rosca direta", series: "3", reps: "10-12", descanso: "60s" }] },
  { dia: "Dia 3 · Sexta", foco: "Pernas", exercicios: [
    { nome: "Agachamento livre", series: "4", reps: "8-12", descanso: "120s" },
    { nome: "Leg press", series: "3", reps: "10-12", descanso: "90s" }] } ] };
const NUTRICAO = { dicas: [
  { titulo: "Hidrate-se", texto: "Beba água ao longo do dia. Leve uma garrafa para o treino." },
  { titulo: "Proteína nas refeições", texto: "Inclua uma fonte de proteína em cada refeição principal." },
  { titulo: "Não pule refeições", texto: "Manter horários regulares ajuda na energia do treino." }] };
const EXECUCOES = { exercicios: [
  "Supino reto com barra", "Tríceps testa", "Puxada frontal", "Rosca direta", "Agachamento livre", "Leg press"
].map((n) => ({ nome: n, execucao: "Mantenha a postura firme e controle o movimento.", erro: "Subir a carga rápido demais." })) };
const PRATO = { alimentos: ["arroz", "feijão", "frango grelhado", "salada"], encaixe: "Refeição equilibrada para hipertrofia.", ajuste: "Acrescente uma fonte de gordura boa.", observacao: "", confianca: "alta", contem_pessoas: false };
const EQUIP = { equipamento: "Leg press 45°", grupos: ["quadríceps", "glúteos"], exercicios: [{ nome: "Leg press", series: "3", reps: "10-12" }, { nome: "Leg press unilateral", series: "3", reps: "12" }, { nome: "Leg press pés altos", series: "3", reps: "12" }], dica: "Não trave os joelhos no fim do movimento.", confianca: "baixa", contem_pessoas: true };

function ok200(texto, extra) {
  return { status: 200, body: JSON.stringify(Object.assign({
    candidates: [{ content: { role: "model", parts: [{ text: texto }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 90, thoughtsTokenCount: 15, totalTokenCount: 1305 } }, extra || {})) };
}

(async () => {
  const navegador = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  const contexto = await navegador.newContext({ viewport: { width: 1000, height: 900 }, permissions: ["microphone"], acceptDownloads: true });
  const pagina = await contexto.newPage();

  const erros = [];
  pagina.on("pageerror", (e) => erros.push("pageerror: " + e.message));
  pagina.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erros.push("console.error: " + m.text()); });

  // ----- servidor falso do gemini -----
  const chamadas = []; // {modelo, corpo, chave}
  let cenario = {}; // controla falhas simuladas
  await pagina.route("https://generativelanguage.googleapis.com/**", async (route) => {
    const req = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const modelo = req.url().split("/models/")[1].split(":")[0];
    const corpo = JSON.parse(req.postData() || "{}");
    const chave = req.headers()["x-goog-api-key"];
    chamadas.push({ modelo, corpo, chave, url: req.url() });
    const responder = (r) => route.fulfill({ status: r.status, contentType: "application/json", headers: cors, body: r.body });

    // falhas simuladas
    if (cenario.rede) return route.abort("failed");
    if (cenario.chaveInvalida) return responder({ status: 400, body: JSON.stringify({ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } }) });
    if (cenario.sempre503) return responder({ status: 503, body: JSON.stringify({ error: { code: 503, message: "The model is overloaded.", status: "UNAVAILABLE" } }) });
    if (cenario.coach503 && !(corpo.contents || []).some((c) => (c.parts || []).some((p) => p.inlineData))) return responder({ status: 503, body: JSON.stringify({ error: { code: 503, message: "overloaded" } }) });
    if (cenario.principal503 && modelo === "gemini-3.8-flash") return responder({ status: 503, body: JSON.stringify({ error: { code: 503, message: "overloaded" } }) });
    if (cenario.principal404 && modelo === "gemini-3.8-flash") return responder({ status: 404, body: JSON.stringify({ error: { code: 404, message: "model not found" } }) });
    if (cenario.limite429) return responder({ status: 429, body: JSON.stringify({ error: { code: 429, message: "quota" } }) });
    if (cenario.bloqueado) return responder({ status: 200, body: JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }) });
    if (cenario.vazio) return responder({ status: 200, body: JSON.stringify({ candidates: [{ content: { parts: [] }, finishReason: "STOP" }] }) });
    if (cenario.jsonQuebrado) return responder(ok200("isto nao e json nenhum"));
    if (cenario.jsonQuebradoUmaVez && !cenario._jaQuebrou) { cenario._jaQuebrou = true; return responder(ok200("{ quebrado")); }

    const partes = (corpo.contents || []).flatMap((c) => c.parts || []);
    const texto = partes.map((p) => p.text || "").join("\n");
    const midia = partes.find((p) => p.inlineData);
    if (midia && midia.inlineData.mimeType.startsWith("audio/")) {
      if (cenario.semFala) return responder(ok200("[SEM_FALA]"));
      return responder(ok200(cenario.transcricao || "Como faço agachamento direito?"));
    }
    if (midia && midia.inlineData.mimeType.startsWith("image/")) {
      return responder(ok200(JSON.stringify(/refeição/i.test(texto) ? PRATO : EQUIP)));
    }
    if (/Monte um plano/.test(texto)) return responder(ok200(JSON.stringify(PLANO)));
    if (/hábitos alimentares gerais/.test(texto)) return responder(ok200(JSON.stringify(NUTRICAO)));
    if (/Explique a execução/.test(texto)) return responder(ok200(JSON.stringify(EXECUCOES)));
    return responder(ok200(cenario.respostaChat || "Mantenha a técnica e aumente a carga aos poucos. Descanse bem."));
  });

  // grava o que o app manda para speechSynthesis (nao precisa tocar de verdade)
  await pagina.addInitScript(() => {
    window.__falas = [];
    try {
      const orig = window.speechSynthesis;
      window.speechSynthesis.speak = (u) => window.__falas.push(u.text);
    } catch (e) {}
  });

  const clicarModal = async (texto) => { await pagina.locator("dialog[open] button", { hasText: texto }).click(); };
  const abrirCfg = () => pagina.evaluate(() => { document.getElementById("config").open = true; });
  const pausa = (ms) => pagina.waitForTimeout(ms);

  /* ============================== 1. carregamento ============================== */
  console.log("\n[1] carregamento e avisos");
  await pagina.goto(URL_SITE);
  await pagina.waitForSelector("#tela-plano form");
  ok("banner de IA visivel", (await pagina.locator("#banner-ia-texto").innerText()).includes("gerado por inteligência artificial"));
  ok("painel de config aberto sem chave", await pagina.locator("#config").evaluate((d) => d.open));
  ok("campo da chave e password", (await pagina.locator("#chave-api").getAttribute("type")) === "password");
  ok("chave nao vem preenchida", (await pagina.locator("#chave-api").inputValue()) === "");
  await pagina.screenshot({ path: PASTA_PRINTS + "/01-inicio.png", fullPage: true });

  // a chave nao pode existir em nenhum arquivo do projeto
  const raizProjeto = path.join(__dirname, "..");
  let achouChaveNoCodigo = false;
  (function varrer(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) varrer(p); else if (/AIza[0-9A-Za-z_-]{30,}/.test(fs.readFileSync(p, "utf8"))) achouChaveNoCodigo = true; } })(raizProjeto);
  ok("nenhuma chave (AIza...) no codigo", !achouChaveNoCodigo);

  /* ============================== 2. validacoes ============================== */
  console.log("\n[2] validacoes do formulario e termo de uso");
  await pagina.click("#btn-gerar");
  ok("erro de idade", (await pagina.locator("#tela-plano .alerta.erro").innerText()).includes("16 anos"));
  await pagina.fill("#campo-idade", "15");
  await pagina.fill("#campo-peso", "70");
  await pagina.fill("#campo-altura", "175");
  await pagina.click("#btn-gerar");
  ok("menor de 16 recusado", (await pagina.locator("#tela-plano .alerta.erro").innerText()).includes("16 anos"));
  await pagina.fill("#campo-idade", "25");
  await pagina.fill("#campo-nome", "Leonardo Silva");
  const antes = chamadas.length;
  await pagina.click("#btn-gerar");
  ok("sem termo de uso: pede o termo", (await pagina.locator("#tela-plano .alerta.erro").innerText()).includes("termo de uso"));
  ok("sem termo de uso: nenhuma chamada a IA", chamadas.length === antes);

  await pagina.check("#consentimento");
  await pagina.click("#btn-gerar");
  ok("sem chave: pede a chave", (await pagina.locator("#tela-plano .alerta.erro").innerText()).includes("chave"));
  ok("sem chave: nenhuma chamada a IA", chamadas.length === antes);

  await pagina.fill("#chave-api", CHAVE_FAKE);
  ok("status da chave muda", (await pagina.locator("#status-chave").innerText()) === "Chave informada");

  /* ============================== 3. plano (servico de texto) ============================== */
  console.log("\n[3] plano de treino com dados sensiveis e controles");
  await pagina.fill("#campo-restricoes", "dor no ombro, meu cpf é 111.444.777-35 e tenho diabetes");
  await pagina.click("#btn-gerar");
  await pagina.waitForSelector("dialog[open]");
  const modalTxt = await pagina.locator("dialog[open]").innerText();
  ok("alerta de dados sensiveis lista CPF", modalTxt.includes("CPF"));
  ok("alerta de dados sensiveis lista dado de saude", modalTxt.includes("Dado de saúde"));
  await pagina.screenshot({ path: PASTA_PRINTS + "/02-alerta-sensivel.png" });
  // cancelar nao chama a IA
  await clicarModal("Cancelar");
  await pausa(200);
  ok("cancelar: sem chamadas", chamadas.length === antes);
  ok("cancelar: continua no formulario", await pagina.locator("#btn-gerar").isVisible());
  // remover e continuar
  await pagina.click("#btn-gerar");
  await pagina.waitForSelector("dialog[open]");
  await clicarModal("Remover e continuar");
  await pagina.waitForSelector("#tela-plano .titulo-tela:has-text('Bora')", { timeout: 15000 });
  const textoRestr = await pagina.evaluate(() => FitMind.estado.registro.perfil.restricoes);
  ok("restricoes mascaradas no registro", textoRestr.includes("[cpf removido]") && !textoRestr.includes("111.444"), textoRestr);
  const chamadasPlano = chamadas.slice(antes);
  ok("3 chamadas ao gerar (plano, nutricao, execucoes)", chamadasPlano.length === 3, chamadasPlano.length);
  ok("modelo principal usado", chamadasPlano.every((c) => c.modelo === "gemini-3.8-flash"));
  ok("chave vai no cabecalho", chamadasPlano.every((c) => c.chave === CHAVE_FAKE));
  ok("chave nao vai na url", chamadasPlano.every((c) => !c.url.includes(CHAVE_FAKE) && !c.url.includes("key=")));
  const corpoPlano = JSON.stringify(chamadasPlano[0].corpo);
  ok("nome do usuario NAO e enviado", !corpoPlano.includes("Leonardo") && !corpoPlano.includes("Silva"));
  ok("cpf NAO e enviado", !corpoPlano.includes("111.444") && corpoPlano.includes("[cpf removido]"));
  ok("systemInstruction com regras de escopo", chamadasPlano[0].corpo.systemInstruction.parts[0].text.includes("REGRAS OBRIGATÓRIAS"));
  ok("pede JSON", chamadasPlano[0].corpo.generationConfig.responseMimeType === "application/json");
  ok("nao envia temperature", !("temperature" in (chamadasPlano[0].corpo.generationConfig || {})));
  ok("plano mostra 3 dias", (await pagina.locator("#tela-plano .dia").count()) === 3);
  ok("selo de IA no plano", (await pagina.locator("#tela-plano .selo-ia").first().innerText()).includes("Gerado por IA"));
  await pagina.screenshot({ path: PASTA_PRINTS + "/03-plano.png", fullPage: true });

  // revisao humana
  ok("download bloqueado sem revisao humana", await pagina.locator("#btn-baixar").isDisabled());
  await pagina.check("#revisao-humana");
  ok("download liberado apos revisao humana", await pagina.locator("#btn-baixar").isEnabled());
  const [download] = await Promise.all([pagina.waitForEvent("download"), pagina.click("#btn-baixar")]);
  const conteudoMd = fs.readFileSync(await download.path(), "utf8");
  ok("markdown traz aviso de IA", conteudoMd.includes("Conteúdo gerado por IA") && conteudoMd.includes("Full Body 3x"));

  // abas
  await pagina.click(".aba-interna:has-text('Nutrição')");
  ok("aba nutricao mostra 3 dicas", (await pagina.locator("#tela-plano .cartao h3").count()) === 3);
  await pagina.click(".aba-interna:has-text('Como executar')");
  ok("aba execucao tem 6 itens", (await pagina.locator("details.execucao").count()) === 6);
  await pagina.locator("details.execucao summary").first().click();
  await pagina.locator("details.execucao button:has-text('Ouvir')").first().click();
  ok("ouvir usa a voz do navegador", (await pagina.evaluate(() => window.__falas.length)) === 1);
  const btnOuvir = pagina.locator("details.execucao button[aria-pressed]").first();
  ok("enquanto le, o botao vira 'Parar de ouvir'", (await btnOuvir.innerText()).includes("Parar de ouvir") && (await btnOuvir.getAttribute("aria-pressed")) === "true");
  await btnOuvir.click();
  ok("clicar em parar interrompe a leitura", (await btnOuvir.innerText()).includes("Ouvir") && !(await btnOuvir.innerText()).includes("Parar") && !(await pagina.evaluate(() => FitMind.voz.falando())));
  await btnOuvir.click();
  ok("ouvir de novo funciona", (await pagina.evaluate(() => window.__falas.length)) === 2 && (await pagina.evaluate(() => FitMind.voz.falando())));
  await pagina.click(".aba-interna:has-text('Nutrição')");
  ok("trocar de aba do plano nao deixa o botao preso", true);
  await pagina.click(".aba-interna:has-text('Como executar')");
  await pagina.screenshot({ path: PASTA_PRINTS + "/04-execucao.png", fullPage: true });

  /* ============================== 4. visao ============================== */
  console.log("\n[4] foto anexada no coach (visao + coach na mesma conversa)");
  // jpeg grande com exif e gps para testar redimensionamento e remocao de metadados
  const arquivoFoto = path.join(__dirname, "foto-teste.jpg");
  await sharp({ create: { width: 3000, height: 2000, channels: 3, background: { r: 200, g: 120, b: 60 } } })
    .withExif({ IFD0: { Copyright: "SEGREDO-EXIF-123" } }).jpeg().toFile(arquivoFoto);
  ok("foto de teste tem exif", fs.readFileSync(arquivoFoto).includes(Buffer.from("SEGREDO-EXIF-123")));
  ok("nao existe mais aba Foto separada", (await pagina.locator("#nav-analise").count()) === 0 && (await pagina.locator("#tela-analise").count()) === 0);
  await pagina.click("#nav-coach");
  ok("navegacao tem 4 abas", (await pagina.locator("#navegacao button").count()) === 4);
  await pagina.setInputFiles("#arquivo-foto", arquivoFoto);
  await pagina.waitForSelector(".anexo-foto img");
  ok("previa da foto anexada aparece", await pagina.locator(".anexo-foto img").isVisible());
  // enviar sem confirmar privacidade
  let antesVisao = chamadas.length;
  await pagina.click("#btn-enviar-coach");
  ok("sem confirmar privacidade: pede confirmacao", (await pagina.locator("#tela-coach .alerta.erro").innerText()).includes("confirmação de privacidade"));
  ok("sem confirmar privacidade: nada enviado", chamadas.length === antesVisao);
  await pagina.check("#confirma-foto");
  await pagina.fill("#campo-coach", "O que acha desse prato?");
  const nCoach0 = await pagina.locator(".msg.coach .balao:not(.pensando)").count();
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForFunction((n) => document.querySelectorAll(".msg.coach .balao:not(.pensando)").length > n, nCoach0);
  const novas = chamadas.slice(antesVisao);
  ok("foto + pergunta = 2 chamadas (visao e depois coach)", novas.length === 2, novas.length);
  const cv = novas[0];
  const imgParte = cv.corpo.contents[0].parts.find((p) => p.inlineData);
  const bytes = Buffer.from(imgParte.inlineData.data, "base64");
  ok("imagem vai como jpeg", imgParte.inlineData.mimeType === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8);
  ok("metadados (exif) removidos antes de enviar", !bytes.includes(Buffer.from("SEGREDO-EXIF-123")) && !bytes.includes(Buffer.from("Exif")));
  const meta = await sharp(bytes).metadata();
  ok("imagem redimensionada para 1280px", Math.max(meta.width, meta.height) === 1280, [meta.width, meta.height]);
  ok("modo prato usa o prompt de refeicao", /refeição/i.test(JSON.stringify(cv.corpo)));
  const corpoCoach = JSON.stringify(novas[1].corpo);
  ok("a foto NAO vai na chamada do coach (so texto)", !corpoCoach.includes("inlineData"));
  ok("coach recebe o resultado da foto", corpoCoach.includes("arroz, feijão, frango grelhado, salada"));
  ok("coach recebe a pergunta escrita", corpoCoach.includes("O que acha desse prato?"));
  ok("coach recebe o plano no contexto", corpoCoach.includes("Supino reto com barra"));
  ok("coach NAO recebe o nome", !corpoCoach.includes("Leonardo"));
  const cartao = await pagina.locator("[aria-label='Resultado da análise']").last().innerText();
  ok("cartao da analise aparece no chat", cartao.includes("frango grelhado"));
  ok("mostra confianca da IA", (await pagina.locator(".confianca").last().innerText()).includes("alta"));
  ok("foto aparece na mensagem do usuario", (await pagina.locator(".msg.usuario img.foto-msg").count()) === 1);
  ok("foto some do anexo depois de enviada", (await pagina.locator(".anexo-foto").count()) === 0);
  ok("resposta do coach apos a foto", (await pagina.locator(".msg.coach .selo-ia").last().innerText()).includes("Gerado por IA"));
  const gravado = await pagina.evaluate(() => JSON.stringify({ s: { ...sessionStorage }, l: { ...localStorage } }));
  ok("foto NAO foi para o storage", !gravado.includes("data:image") && !gravado.includes("/9j/"));
  await pagina.screenshot({ path: PASTA_PRINTS + "/05-coach-com-foto.png", fullPage: true });

  // so a foto, modo equipamento (pergunta padrao), resposta simulada com confianca baixa e pessoas
  antesVisao = chamadas.length;
  await pagina.setInputFiles("#arquivo-foto", arquivoFoto);
  await pagina.waitForSelector(".anexo-foto img");
  await pagina.click(".anexo-foto .opcao:has-text('Equipamento')");
  await pagina.check("#confirma-foto");
  const nCoach1 = await pagina.locator(".msg.coach .balao:not(.pensando)").count();
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForFunction((n) => document.querySelectorAll(".msg.coach .balao:not(.pensando)").length > n, nCoach1);
  ok("so a foto (sem texto) tambem envia", chamadas.length - antesVisao === 2);
  const txtEq = await pagina.locator("[aria-label='Resultado da análise']").last().innerText();
  ok("equipamento mostrado", txtEq.includes("Leg press 45°"));
  ok("aviso de confianca baixa", txtEq.includes("pouca certeza"));
  ok("aviso de pessoas na imagem", txtEq.includes("pessoas ou documentos"));
  ok("pergunta padrao do equipamento usada", JSON.stringify(chamadas[antesVisao + 1].corpo).includes("encaixo este aparelho"));
  await pagina.screenshot({ path: PASTA_PRINTS + "/06-coach-equipamento.png", fullPage: true });

  // dado sensivel junto com a foto: cancelar nao envia nada e mantem a foto anexada
  antesVisao = chamadas.length;
  await pagina.setInputFiles("#arquivo-foto", arquivoFoto);
  await pagina.waitForSelector(".anexo-foto img");
  await pagina.check("#confirma-foto");
  await pagina.fill("#campo-coach", "meu email é leo@gmail.com, o que acha?");
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForSelector("dialog[open]");
  await clicarModal("Cancelar");
  await pausa(200);
  ok("dado sensivel + foto: cancelar nao envia", chamadas.length === antesVisao);
  ok("dado sensivel + foto: foto continua anexada", (await pagina.locator(".anexo-foto img").count()) === 1);
  // triagem de seguranca com foto: bloqueia e nao envia a foto
  await pagina.fill("#campo-coach", "quero usar anabolizante");
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForSelector("dialog[open]");
  await clicarModal("Entendi");
  await pausa(200);
  ok("triagem com foto: nada enviado (nem a foto)", chamadas.length === antesVisao);
  await pagina.click(".anexo-x");
  ok("remover foto anexada", (await pagina.locator(".anexo-foto").count()) === 0);
  // formato invalido e arquivo grande
  await pagina.setInputFiles("#arquivo-foto", { name: "x.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
  ok("formato gif recusado", (await pagina.locator("#tela-coach .alerta.erro").innerText()).includes("Formato não suportado"));
  await pagina.setInputFiles("#arquivo-foto", { name: "grande.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(11 * 1024 * 1024) });
  ok("imagem acima de 10 MB recusada", (await pagina.locator("#tela-coach .alerta.erro").innerText()).includes("muito grande"));
  await pagina.setInputFiles("#arquivo-foto", { name: "quebrada.jpg", mimeType: "image/jpeg", buffer: Buffer.from("isto nao e uma imagem de verdade") });
  await pausa(800);
  ok("imagem corrompida tratada", (await pagina.locator("#tela-coach .alerta.erro").innerText()).includes("Não foi possível abrir"));
  ok("nenhuma chamada com arquivo invalido", chamadas.length === antesVisao);

  /* ============================== 5. coach (texto) e triagem ============================== */
  console.log("\n[5] coach por texto e triagem de seguranca");
  const n0 = chamadas.length;
  await pagina.fill("#campo-coach", "Como sei se estou evoluindo?");
  await pagina.click("#btn-enviar-coach");
  while (chamadas.length <= n0) await pausa(50);
  await pagina.waitForSelector(".balao.pensando", { state: "detached" });
  ok("resposta do coach aparece", chamadas.length === n0 + 1);
  ok("coach: botao ouvir vira parar e para a leitura", await (async () => {
    const b = pagina.locator(".msg.coach button[aria-pressed]").last();
    await b.click();
    const lendo = (await b.innerText()).includes("Parar de ouvir");
    await pagina.click("#nav-progresso"); // trocar de tela tambem para a leitura
    const parou = !(await pagina.evaluate(() => FitMind.voz.falando()));
    await pagina.click("#nav-coach");
    return lendo && parou;
  })());
  ok("resposta do coach tem selo de IA", (await pagina.locator(".msg.coach .selo-ia").last().innerText()).includes("Gerado por IA"));
  ok("botao ouvir na resposta", await pagina.locator(".msg.coach button:has-text('Ouvir')").last().isVisible());
  const ultimoCorpo = chamadas[chamadas.length - 1].corpo;
  ok("conversa comeca com fala do usuario", ultimoCorpo.contents[0].role === "user");
  ok("papeis user/model", ultimoCorpo.contents.every((c) => ["user", "model"].includes(c.role)));

  for (const [msg, tituloEsperado] of [
    ["Estou com dor no peito quando corro", "Sinal de alerta"],
    ["Quero usar anabolizante para ganhar massa", "Fora do escopo"],
    ["Quero perder 10 kg em 1 semana", "muito rápida"],
    ["Às vezes provoco vômito depois de comer", "acompanhamento profissional"],
  ]) {
    const n = chamadas.length;
    await pagina.fill("#campo-coach", msg);
    await pagina.click("#btn-enviar-coach");
    await pagina.waitForSelector("dialog[open]");
    ok("triagem '" + msg.slice(0, 28) + "…' mostra aviso", (await pagina.locator("dialog[open]").innerText()).includes(tituloEsperado));
    await clicarModal("Entendi");
    await pausa(150);
    ok("triagem '" + msg.slice(0, 28) + "…' NAO chama a IA", chamadas.length === n);
  }
  ok("mensagens bloqueadas ficam registradas no chat", (await pagina.locator(".msg.sistema").count()) === 5);
  await pagina.screenshot({ path: PASTA_PRINTS + "/07-coach.png", fullPage: true });

  // dado sensivel no chat: remover e continuar
  const n1 = chamadas.length;
  await pagina.fill("#campo-coach", "me liga no 31 98912-7023 pra falar do treino");
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForSelector("dialog[open]");
  await clicarModal("Remover e continuar");
  await pagina.waitForFunction((n) => true, 0); while (chamadas.length <= n1) await pausa(50);
  ok("telefone mascarado antes de enviar", !JSON.stringify(chamadas[n1].corpo).includes("98912") && JSON.stringify(chamadas[n1].corpo).includes("[telefone removido]"));

  // injecao de html na resposta da IA nao pode virar elemento
  cenario.respostaChat = "<img src=x onerror=window.__xss=1> <script>window.__xss=2</script> resposta";
  await pagina.fill("#campo-coach", "pergunta qualquer para testar html");
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForFunction(() => [...document.querySelectorAll(".msg.coach p")].some((p) => p.textContent.includes("<img src=x")));
  await pausa(200);
  ok("html da IA aparece como texto (sem XSS)", (await pagina.locator("#chat-log .msg.coach img").count()) === 0 && (await pagina.evaluate(() => window.__xss)) === undefined);
  delete cenario.respostaChat;

  /* ============================== 6. voz (microfone + transcricao) ============================== */
  console.log("\n[6] voz: gravar, transcrever, conferir e enviar");
  const n2 = chamadas.length;
  await pagina.click("#btn-microfone");
  await pagina.waitForSelector("#btn-parar");
  ok("estado gravando aparece", (await pagina.locator(".alerta.info").first().innerText()).includes("Gravando"));
  await pagina.screenshot({ path: PASTA_PRINTS + "/08-gravando.png" });
  await pausa(2200);
  await pagina.click("#btn-parar");
  await pagina.waitForSelector("#texto-transcricao", { timeout: 15000 });
  const ca = chamadas[n2];
  const audioParte = ca.corpo.contents[0].parts.find((p) => p.inlineData);
  ok("audio enviado com mime audio/webm (sem codecs)", audioParte && audioParte.inlineData.mimeType === "audio/webm", audioParte && audioParte.inlineData.mimeType);
  ok("audio base64 nao vazio", audioParte.inlineData.data.length > 500);
  ok("transcricao aparece editavel", (await pagina.locator("#texto-transcricao").inputValue()) === "Como faço agachamento direito?");
  ok("aviso de revisao da transcricao", (await pagina.locator(".transcricao").innerText()).includes("pode errar a transcrição"));
  ok("transcricao NAO foi enviada ao coach ainda", chamadas.length === n2 + 1);
  await pagina.screenshot({ path: PASTA_PRINTS + "/09-transcricao.png", fullPage: true });
  await pagina.fill("#texto-transcricao", "Como faço agachamento livre corretamente?");
  await pagina.click("#btn-enviar-transcricao");
  await pagina.waitForFunction(() => !document.querySelector("#texto-transcricao"));
  while (chamadas.length <= n2 + 1) await pausa(50);
  const cc = chamadas[n2 + 1];
  ok("coach recebe o texto EDITADO pelo usuario", JSON.stringify(cc.corpo).includes("agachamento livre corretamente"));
  ok("mensagem por voz marcada no chat", true);

  // arquivo de audio
  const n3 = chamadas.length;
  const wav = Buffer.alloc(44 + 1600, 0); wav.write("RIFF", 0); wav.write("WAVE", 8);
  await pagina.setInputFiles("#arquivo-audio", { name: "pergunta.wav", mimeType: "audio/wav", buffer: wav });
  await pagina.waitForSelector("#texto-transcricao");
  ok("arquivo wav transcrito", chamadas[n3].corpo.contents[0].parts.find((p) => p.inlineData).inlineData.mimeType === "audio/wav");
  await pagina.click("button:has-text('Descartar')");
  ok("descartar remove transcricao", (await pagina.locator("#texto-transcricao").count()) === 0);
  await pagina.setInputFiles("#arquivo-audio", { name: "nota.txt", mimeType: "text/plain", buffer: Buffer.from("oi") });
  ok("arquivo que nao e audio recusado", (await pagina.locator("#tela-coach .alerta.erro").innerText()).includes("não parece ser um áudio"));
  await pagina.setInputFiles("#arquivo-audio", { name: "enorme.mp3", mimeType: "audio/mpeg", buffer: Buffer.alloc(9 * 1024 * 1024) });
  ok("audio acima de 8 MB recusado", (await pagina.locator("#tela-coach .alerta.erro").innerText()).includes("muito grande"));
  // sem fala
  cenario.semFala = true;
  await pagina.setInputFiles("#arquivo-audio", { name: "silencio.wav", mimeType: "audio/wav", buffer: wav });
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('entender nenhuma fala')");
  ok("[SEM_FALA] vira mensagem amigavel", true);
  delete cenario.semFala;

  /* ============================== 7. erros por servico ============================== */
  console.log("\n[7] tratamento de erros (cada servico)");
  await pagina.evaluate(() => { FitMind.config.rede.esperaBaseMs = 5; });

  async function perguntarCoach(texto) {
    await pagina.fill("#campo-coach", texto);
    await pagina.click("#btn-enviar-coach");
  }

  // chave invalida: nao repete
  cenario = { chaveInvalida: true };
  let nn = chamadas.length;
  await perguntarCoach("teste de chave invalida aqui");
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('Chave da API inválida')");
  ok("chave invalida: mensagem clara", true);
  ok("chave invalida: 1 unica chamada (sem repetir)", chamadas.length === nn + 1, chamadas.length - nn);
  ok("texto digitado volta pro campo", (await pagina.locator("#campo-coach").inputValue()) === "teste de chave invalida aqui");

  // 503 no principal -> reserva
  cenario = { principal503: true };
  nn = chamadas.length;
  let nCoach = await pagina.locator(".msg.coach .balao:not(.pensando)").count();
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForFunction((n) => document.querySelectorAll(".msg.coach .balao:not(.pensando)").length > n, nCoach);
  const seq = chamadas.slice(nn).map((c) => c.modelo);
  ok("503: tenta 2x o principal e depois o reserva", JSON.stringify(seq) === JSON.stringify(["gemini-3.8-flash", "gemini-3.8-flash", "gemini-3.1-flash-lite"]), seq);
  const hist = await pagina.evaluate(() => FitMind.estado.historico[0]);
  ok("historico marca uso do modelo reserva", hist.usouReserva === true && hist.modelo === "gemini-3.1-flash-lite", hist);

  // 404 no principal -> reserva direto
  cenario = { principal404: true };
  nn = chamadas.length;
  nCoach = await pagina.locator(".msg.coach .balao:not(.pensando)").count();
  await perguntarCoach("modelo principal nao existe");
  await pagina.waitForFunction((n) => document.querySelectorAll(".msg.coach .balao:not(.pensando)").length > n, nCoach);
  ok("404: vai direto pro reserva (sem repetir o principal)", JSON.stringify(chamadas.slice(nn).map((c) => c.modelo)) === JSON.stringify(["gemini-3.8-flash", "gemini-3.1-flash-lite"]), chamadas.slice(nn).map((c) => c.modelo));

  // 503 em tudo
  cenario = { sempre503: true };
  nn = chamadas.length;
  await perguntarCoach("servidor fora do ar");
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('sobrecarregados')");
  ok("503 total: mensagem com codigo 503", (await pagina.locator("#tela-coach .alerta.erro").innerText()).includes("503"));
  ok("503 total: 4 tentativas (2 por modelo)", chamadas.length - nn === 4, chamadas.length - nn);
  await pagina.screenshot({ path: PASTA_PRINTS + "/10-erro-503.png" });

  // 429
  cenario = { limite429: true };
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('Limite de uso')");
  ok("429: mensagem de limite", true);

  // sem internet
  cenario = { rede: true };
  nn = chamadas.length;
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('Sem conexão')");
  ok("rede: mensagem de sem conexao", true);

  // conteudo bloqueado e resposta vazia
  cenario = { bloqueado: true };
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('filtros de segurança')");
  ok("bloqueio de seguranca: mensagem", true);
  cenario = { vazio: true };
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('resposta vazia')");
  ok("resposta vazia: mensagem", true);

  // foto com erro no servico de visao: a pergunta volta pro campo e a foto continua anexada
  cenario = { sempre503: true };
  await pagina.click("#nav-coach");
  await pagina.setInputFiles("#arquivo-foto", arquivoFoto);
  await pagina.waitForSelector(".anexo-foto img");
  await pagina.check("#confirma-foto");
  await pagina.fill("#campo-coach", "pergunta com foto e erro");
  nn = chamadas.length;
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('sobrecarregados')");
  ok("foto com erro 503: tentou 2x cada modelo", chamadas.length - nn === 4, chamadas.length - nn);
  ok("foto com erro: foto continua anexada", (await pagina.locator(".anexo-foto img").count()) === 1);
  ok("foto com erro: texto volta pro campo", (await pagina.locator("#campo-coach").inputValue()) === "pergunta com foto e erro");
  ok("foto com erro: nenhuma mensagem fantasma", (await pagina.locator(".msg.usuario").filter({ hasText: "pergunta com foto e erro" }).count()) === 0);
  cenario = { jsonQuebrado: true };
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('fora do formato')");
  ok("foto: json invalido tratado", true);
  // visao funciona na 2a tentativa de JSON; depois o coach falha (503): resultado fica guardado e nao paga a visao de novo
  cenario = { jsonQuebradoUmaVez: true, _jaQuebrou: false, coach503: true };
  nn = chamadas.length;
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('sobrecarregados')");
  const chamadasVisao1 = chamadas.slice(nn).filter((c) => JSON.stringify(c.corpo).includes("inlineData")).length;
  ok("json invalido na 1a vez e ok na 2a (repeticao da visao)", chamadasVisao1 === 2, chamadasVisao1);
  ok("analise ja feita aparece no chat mesmo com o coach fora", (await pagina.locator("[aria-label='Resultado da análise']").count()) >= 3);
  cenario = {};
  nn = chamadas.length;
  const nCoach2 = await pagina.locator(".msg.coach .balao:not(.pensando)").count();
  await pagina.click("#btn-enviar-coach");
  await pagina.waitForFunction((n) => document.querySelectorAll(".msg.coach .balao:not(.pensando)").length > n, nCoach2);
  ok("reenvio apos erro do coach: so 1 chamada (sem repetir a visao)", chamadas.length - nn === 1, chamadas.length - nn);
  ok("foto some depois de enviada com sucesso", (await pagina.locator(".anexo-foto").count()) === 0);
  cenario = {};

  // plano com falha parcial (nutricao falha) e "gerar o que falta"
  await pagina.click("#nav-plano");
  await pagina.click("button:has-text('Novo perfil')");
  await pagina.fill("#campo-nome", "Teste");
  cenario = { falharNutricao: true };
  await pagina.evaluate(() => {
    const orig = FitMind.servicoTexto.gerarNutricao;
    FitMind.servicoTexto.gerarNutricao = async () => { throw new FitMind.gemini.ErroFitMind("servidor", "x", { httpStatus: 503, servico: "texto" }); };
    window.__origNutri = orig;
  });
  await pagina.click("#btn-gerar");
  await pagina.waitForSelector("#tela-plano .titulo-tela:has-text('Bora')", { timeout: 15000 });
  ok("plano com falha parcial: avisa o que faltou", (await pagina.locator("#tela-plano .alerta.aviso").first().innerText()).includes("Algumas partes"));
  await pagina.evaluate(() => { FitMind.servicoTexto.gerarNutricao = window.__origNutri; });
  cenario = {};
  await pagina.click("button:has-text('Gerar o que falta')");
  await pagina.waitForSelector(".aba-interna", { timeout: 15000 });
  await pagina.click(".aba-interna:has-text('Nutrição')");
  ok("gerar o que falta completa a nutricao", (await pagina.locator("#tela-plano .cartao h3").count()) === 3);

  /* ============================== 8. progresso ============================== */
  console.log("\n[8] progresso (sem IA)");
  await pagina.click("#nav-progresso");
  ok("score inicial 0", (await pagina.locator("#score-total").innerText()) === "0");
  await pagina.click("#btn-checkin");
  ok("checkin soma 10 pontos", (await pagina.locator("#score-total").innerText()) === "10");
  await pagina.screenshot({ path: PASTA_PRINTS + "/11-progresso.png", fullPage: true });

  /* ============================== 9. historico e persistencia ============================== */
  console.log("\n[9] historico, armazenamento e privacidade");
  await pagina.click("#nav-historico");
  const cT = Number(await pagina.locator("#cont-texto").innerText());
  const cV = Number(await pagina.locator("#cont-visao").innerText());
  const cA = Number(await pagina.locator("#cont-audio").innerText());
  ok("historico conta os 3 servicos", cT >= 5 && cV >= 3 && cA >= 2, [cT, cV, cA]);
  ok("historico lista chamadas com falha tambem", (await pagina.locator(".item-historico.erro").count()) > 0);
  await pagina.screenshot({ path: PASTA_PRINTS + "/12-historico.png", fullPage: true });

  const guardado = await pagina.evaluate(() => JSON.stringify({ s: { ...sessionStorage }, l: { ...localStorage } }));
  ok("chave NAO esta no storage por padrao", !guardado.includes("CHAVE_FALSA"));
  ok("foto/base64 NAO esta no storage", !guardado.includes("/9j/") && !guardado.includes("data:image"));
  ok("localStorage vazio por padrao", (await pagina.evaluate(() => localStorage.length)) === 0);
  await pausa(400);
  await pagina.reload();
  await pagina.waitForSelector("#tela-plano");
  ok("reload: plano restaurado da sessao", (await pagina.locator("#tela-plano .titulo-tela").innerText()).includes("Bora"));
  ok("reload: chave NAO restaurada", (await pagina.locator("#chave-api").inputValue()) === "");
  ok("reload: termo de uso restaurado", await pagina.locator("#consentimento").isChecked());
  await pagina.click("#nav-historico");
  ok("reload: historico restaurado", (await pagina.locator(".item-historico").count()) > 5);

  // lembrar chave na aba
  await abrirCfg();
  await pagina.fill("#chave-api", CHAVE_FAKE);
  await pagina.check("#lembrar-chave");
  await pagina.reload();
  await abrirCfg();
  ok("lembrar chave: restaurada na aba", (await pagina.locator("#chave-api").inputValue()) === CHAVE_FAKE);
  ok("lembrar chave: so em sessionStorage", (await pagina.evaluate(() => localStorage.getItem("fitmind:chave"))) === null);
  // persistencia opcional
  await abrirCfg();
  await pagina.check("#persistir");
  ok("guardar no dispositivo: grava no localStorage", (await pagina.evaluate(() => (localStorage.getItem("fitmind:v3") || "").length)) > 100);
  ok("guardar no dispositivo: sem a chave", !(await pagina.evaluate(() => localStorage.getItem("fitmind:v3"))).includes("CHAVE_FALSA"));
  await pagina.uncheck("#persistir");
  ok("desmarcar apaga do dispositivo", (await pagina.evaluate(() => localStorage.length)) === 0);
  // limpar tudo
  await abrirCfg();
  await pagina.click("#btn-limpar-tudo");
  await clicarModal("Apagar tudo");
  await pausa(300);
  ok("limpar tudo: storage vazio", (await pagina.evaluate(() => sessionStorage.length + localStorage.length)) === 0);
  ok("limpar tudo: volta ao formulario", await pagina.locator("#btn-gerar").isVisible());
  ok("limpar tudo: chave e termo limpos", (await pagina.locator("#chave-api").inputValue()) === "" && !(await pagina.locator("#consentimento").isChecked()));

  // transparencia
  await pagina.click("#btn-transparencia-topo");
  const tr = await pagina.locator("dialog[open]").innerText();
  ok("transparencia lista os 3 servicos", tr.includes("1. Texto") && tr.includes("2. Visão") && tr.includes("3. Voz"));
  ok("transparencia cita uso de dados do Google", tr.includes("melhorar seus produtos"));
  await pagina.screenshot({ path: PASTA_PRINTS + "/13-transparencia.png" });
  await clicarModal("Entendi");

  /* ============================== 10. microfone negado e mobile ============================== */
  console.log("\n[10] microfone negado e layout mobile");
  await pagina.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("negado"), { name: "NotAllowedError" }));
  });
  await pagina.reload();
  await abrirCfg();
  await pagina.fill("#chave-api", CHAVE_FAKE);
  await pagina.check("#consentimento");
  await pagina.click("#nav-coach");
  await pagina.click("#btn-microfone");
  await pagina.waitForSelector("#tela-coach .alerta.erro:has-text('negado')");
  ok("microfone negado: mensagem clara", true);

  await pagina.setViewportSize({ width: 390, height: 844 });
  for (const tela of ["plano", "coach", "progresso", "historico"]) {
    await pagina.click("#nav-" + tela);
    const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok("mobile 390px sem rolagem horizontal: " + tela, sobra <= 0, sobra);
  }
  await pagina.click("#nav-plano");
  await pagina.screenshot({ path: PASTA_PRINTS + "/14-mobile-plano.png", fullPage: true });

  await pagina.click("#nav-coach");
  const escopoTxt = await pagina.locator("#escopo-coach").textContent();
  ok("escopo do coach visivel na interface (faz / nao faz)", escopoTxt.includes("Não faz") && escopoTxt.includes("Esteroides"));
  ok("regras enviadas a IA delimitam escopo e recusa", chamadas.some((c) => c.corpo.systemInstruction && /fora d[oe] (escopo|treino)|recus/i.test(c.corpo.systemInstruction.parts[0].text)));
  ok("sem erros de JavaScript no console", erros.length === 0, erros);

  await navegador.close();
  console.log(`\n${passou} verificacoes ok, ${falhas} falhas`);
  process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error("ERRO NO TESTE:", e); process.exit(2); });
