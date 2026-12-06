// app.js
// inicializacao: carrega o estado, liga os campos de configuracao (chave, termo de uso, privacidade),
// monta as telas e controla a navegacao entre elas.
(function (FM) {
  "use strict";

  const { h, icone, modal, toast } = FM.ui;

  const TELAS = ["plano", "coach", "progresso", "historico"];
  let telaAtual = "plano";

  /* ------------------------------------------------------------ navegacao */

  function irPara(nome) {
    if (!TELAS.includes(nome)) return;
    telaAtual = nome;
    TELAS.forEach((t) => {
      document.getElementById("tela-" + t).hidden = t !== nome;
    });
    document.querySelectorAll("[data-tela]").forEach((b) => {
      const ativa = b.getAttribute("data-tela") === nome;
      b.classList.toggle("ativa", ativa);
      if (ativa) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    // ao sair da tela do coach durante uma gravacao, cancela (desliga o microfone)
    if (nome !== "coach" && FM.telaCoach) FM.telaCoach.cancelarGravacao();
    FM.voz.parar(); // troca de tela: para a leitura em voz alta
    if (nome === "progresso") FM.telaProgresso.render();
    if (nome === "historico") FM.telaHistorico.render();
    window.scrollTo({ top: 0 });
  }

  /* ------------------------------------------------------------ configuracao e privacidade */

  function atualizarStatusChave() {
    const pilula = document.getElementById("status-chave");
    const ok = !!FM.chaveApi;
    pilula.textContent = ok ? "Chave informada" : "Chave não informada";
    pilula.classList.toggle("ok", ok);
    const topo = document.getElementById("chip-chave");
    if (topo) topo.classList.toggle("ok", ok);
  }

  function ligarConfiguracao() {
    const campoChave = document.getElementById("chave-api");
    const lembrar = document.getElementById("lembrar-chave");
    const consentimento = document.getElementById("consentimento");
    const persistir = document.getElementById("persistir");

    document.getElementById("texto-consentimento").textContent = FM.etica.textos.consentimento;

    // valores iniciais
    campoChave.value = FM.chaveApi;
    lembrar.checked = !!FM.chaveApi && sessionStorageTemChave();
    consentimento.checked = !!FM.estado.consentimento;
    persistir.checked = FM.memoria.persistirNoDispositivo();
    atualizarStatusChave();

    // a chave: espaco em volta e removido; so fica na memoria (ou na aba, se marcar "lembrar")
    campoChave.addEventListener("input", () => {
      FM.memoria.definirChave(campoChave.value.trim(), lembrar.checked);
      atualizarStatusChave();
    });
    lembrar.addEventListener("change", () => {
      FM.memoria.definirChave(FM.chaveApi, lembrar.checked);
    });

    document.getElementById("btn-ver-chave").addEventListener("click", (ev) => {
      const mostrando = campoChave.type === "text";
      campoChave.type = mostrando ? "password" : "text";
      ev.currentTarget.textContent = mostrando ? "Mostrar" : "Ocultar";
    });

    consentimento.addEventListener("change", () => {
      FM.estado.consentimento = consentimento.checked;
      FM.memoria.salvar();
    });

    persistir.addEventListener("change", () => {
      FM.memoria.definirPersistencia(persistir.checked);
      toast(persistir.checked ? "Dados serão guardados neste dispositivo." : "Dados guardados foram apagados do dispositivo.");
    });

    document.getElementById("btn-transparencia").addEventListener("click", mostrarTransparencia);
    document.getElementById("btn-transparencia-topo").addEventListener("click", mostrarTransparencia);

    document.getElementById("btn-limpar-tudo").addEventListener("click", async () => {
      const r = await modal(
        "Limpar meus dados?",
        h("p", { texto: "Isso apaga o plano, os treinos registrados, o histórico, a conversa e a chave guardados neste navegador. Não dá para desfazer." }),
        [{ texto: "Apagar tudo", valor: "apagar", estilo: "perigo" }, { texto: "Cancelar", valor: "cancelar", estilo: "fantasma" }]
      );
      if (r !== "apagar") return;
      FM.memoria.limparTudo();
      campoChave.value = "";
      lembrar.checked = false;
      consentimento.checked = false;
      persistir.checked = false;
      atualizarStatusChave();
      FM.telaCoach.reiniciar(); // some com foto anexada, rascunho e previas da memoria
      FM.voz.parar();
      montarTelas();
      irPara("plano");
      toast("Dados apagados.");
    });
  }

  function sessionStorageTemChave() {
    try {
      return !!sessionStorage.getItem("fitmind:chave");
    } catch (e) {
      return false;
    }
  }

  /* ------------------------------------------------------------ transparencia */

  function linhaTransparencia(servico, uso, enviado, naoEnviado) {
    return h("tr", {}, h("th", { scope: "row", texto: servico }), h("td", { texto: uso }), h("td", { texto: enviado }), h("td", { texto: naoEnviado }));
  }

  function mostrarTransparencia() {
    const cfg = FM.config.servicos;
    const tabela = h("div", { class: "tabela-rolavel" },
      h("table", { class: "tabela" },
        h("thead", {}, h("tr", {}, h("th", { texto: "Serviço de IA" }), h("th", { texto: "Para que serve" }), h("th", { texto: "O que é enviado ao Google" }), h("th", { texto: "O que NÃO é enviado nem guardado" }))),
        h("tbody", {},
          linhaTransparencia("1. Texto (LLM) · " + cfg.texto.modelos[0], "Plano de treino, dicas de nutrição, explicação dos exercícios e Coach", "Idade, peso, altura, objetivo, nível, local, restrições e as mensagens do chat", "O seu nome nunca é enviado"),
          linhaTransparencia("2. Visão · " + cfg.visao.modelos[0], "Ler a foto do prato ou do aparelho", "A foto, já reduzida e sem metadados (localização, data)", "A foto não fica guardada: só o texto do resultado"),
          linhaTransparencia("3. Voz (fala para texto) · " + cfg.audio.modelos[0], "Transformar a pergunta falada em texto", "O áudio gravado (até " + FM.config.audio.maxSegundos + " segundos)", "O áudio não fica guardado: só a transcrição que você confirma")
        )
      )
    );

    const corpo = h("div", { class: "pilha" },
      h("p", { texto: "O FitMind usa 3 serviços de IA do Google Gemini. Nada passa por um servidor nosso: o navegador fala direto com a API, usando a chave que você informou." }),
      tabela,
      h("h3", { texto: "Cuidados que você deve ter" }),
      h("ul", { class: "lista-simples" },
        h("li", { texto: "Com chaves gratuitas, os termos do Gemini API dizem que o Google pode usar o conteúdo enviado para melhorar seus produtos e que revisores humanos podem lê-lo. Por isso não envie dados pessoais nem sensíveis." }),
        h("li", { texto: "A IA pode errar (alucinar), repetir vieses e interpretar mal fotos e áudios. Todo resultado vem marcado como gerado por IA." }),
        h("li", { texto: "O FitMind não diagnostica, não prescreve dieta e não indica medicamentos ou substâncias. Os planos devem ser validados por um educador físico." }),
        h("li", { texto: "Antes de enviar, a página procura CPF, telefone, e-mail, endereço, cartão e termos de saúde no texto e avisa. Mensagens com sinais de emergência, transtorno alimentar, substâncias ou metas extremas nem chegam à IA." }),
        h("li", { texto: "A pontuação e as patentes são cálculos locais, sem IA. A voz que lê as respostas é a do próprio navegador e também roda no seu aparelho." }),
        h("li", { texto: "Por padrão os dados ficam só nesta aba (sessionStorage) e a chave só na memória. Você pode guardar o plano no dispositivo ou apagar tudo quando quiser." })
      )
    );
    return modal("Como a IA é usada aqui", corpo, [{ texto: "Entendi", valor: "ok", estilo: "primario" }]);
  }

  /* ------------------------------------------------------------ iniciar */

  function montarTelas() {
    FM.telaPlano.montar(document.getElementById("tela-plano"));
    FM.telaCoach.montar(document.getElementById("tela-coach"));
    FM.telaProgresso.montar(document.getElementById("tela-progresso"));
    FM.telaHistorico.montar(document.getElementById("tela-historico"));
  }

  // botoes da barra de navegacao de baixo
  const ITENS_NAV = [
    { tela: "plano", rotulo: "Plano", icone: "plano" },
    { tela: "coach", rotulo: "Coach", icone: "chat" },
    { tela: "progresso", rotulo: "Progresso", icone: "trofeu" },
    { tela: "historico", rotulo: "Histórico", icone: "relogio" },
  ];

  function montarNavegacao() {
    const nav = document.getElementById("navegacao");
    ITENS_NAV.forEach((i) => {
      nav.appendChild(h("button", { type: "button", "data-tela": i.tela, id: "nav-" + i.tela }, icone(i.icone, 22), h("span", { texto: i.rotulo })));
    });
  }

  function iniciar() {
    FM.memoria.carregar();
    document.getElementById("banner-ia-texto").textContent = FM.etica.textos.bannerIA;
    montarNavegacao();
    ligarConfiguracao();
    montarTelas();

    document.querySelectorAll("[data-tela]").forEach((b) => {
      b.addEventListener("click", () => irPara(b.getAttribute("data-tela")));
    });

    // o painel de configuracao abre sozinho enquanto faltar chave ou termo de uso
    document.getElementById("config").open = !FM.chaveApi || !FM.estado.consentimento;

    // quando a aba some ou fecha, a gravacao em andamento e cancelada (microfone desligado)
    window.addEventListener("pagehide", () => { FM.telaCoach.cancelarGravacao(); FM.voz.parar(); });

    irPara("plano");
  }

  FM.app = { irPara, iniciar, mostrarTransparencia };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})((globalThis.FitMind = globalThis.FitMind || {}));
