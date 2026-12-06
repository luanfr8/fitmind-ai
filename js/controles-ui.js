// controles-ui.js
// controles de etica que aparecem na interface (usam as funcoes puras de etica.js):
//   - garantirPronto: so deixa chamar a ia se tiver chave e o usuario tiver aceitado o termo
//   - revisarEntrada: triagem de seguranca + alerta de dados pessoais/sensiveis antes de enviar
(function (FM) {
  "use strict";

  const { h, icone, modal } = FM.ui;

  // abre o painel de configuracao e leva o foco para o campo certo
  function abrirConfig(idCampo) {
    const painel = document.getElementById("config");
    if (painel) painel.open = true;
    const campo = document.getElementById(idCampo);
    if (campo) {
      campo.scrollIntoView({ block: "center" });
      campo.focus();
    }
  }

  // devolve "" se estiver tudo certo, ou a mensagem do que falta
  function garantirPronto() {
    if (!FM.estado.consentimento) {
      abrirConfig("consentimento");
      return "Antes de usar a IA, marque o termo de uso consciente em Configuração e privacidade.";
    }
    if (!FM.chaveApi) {
      abrirConfig("chave-api");
      return "Informe sua chave da API do Gemini em Configuração e privacidade.";
    }
    return "";
  }

  // mostra a janela de bloqueio da triagem de seguranca
  function mostrarBloqueio(bloqueio) {
    return modal(
      bloqueio.titulo,
      h("div", { class: "pilha" }, h("p", { texto: bloqueio.mensagem }), h("p", { class: "nota", texto: "Nada foi enviado para a IA." })),
      [{ texto: "Entendi", valor: "ok", estilo: "primario" }]
    );
  }

  // revisa um texto ANTES de ele ir para a ia.
  // devolve {liberado: true, texto} (o texto pode ter sido mascarado) ou {liberado: false}
  async function revisarEntrada(texto) {
    // 1) triagem de seguranca: se bater, a ia nem e chamada
    const triagem = FM.etica.triagemSeguranca(texto);
    if (triagem.nivel === "bloqueio") {
      await mostrarBloqueio(triagem);
      return { liberado: false, bloqueio: triagem };
    }

    // 2) dados pessoais e de saude: avisa e deixa o usuario decidir
    const achados = FM.etica.detectarSensiveis(texto);
    if (achados.length === 0) return { liberado: true, texto: texto };

    const lista = h(
      "ul",
      { class: "lista-achados" },
      achados.map((a) => h("li", {}, h("strong", { texto: a.tipo + ": " }), h("code", { texto: a.trecho })))
    );
    const corpo = h(
      "div",
      { class: "pilha" },
      h("p", { texto: "Encontramos dados que talvez você não queira enviar para a IA (o texto é enviado para a API do Google):" }),
      lista,
      h("p", { class: "nota", texto: "Dados de saúde são considerados sensíveis pela LGPD. Descreva só o necessário, por exemplo \"dor no ombro\", sem diagnósticos, exames ou nomes." })
    );
    const escolha = await modal("Dados sensíveis na mensagem", corpo, [
      { texto: "Remover e continuar", valor: "mascarar", estilo: "primario" },
      { texto: "Enviar mesmo assim", valor: "enviar", estilo: "secundario" },
      { texto: "Cancelar", valor: "cancelar", estilo: "fantasma" },
    ]);

    if (escolha === "mascarar") return { liberado: true, texto: FM.etica.mascarar(texto, achados), mascarado: true };
    if (escolha === "enviar") return { liberado: true, texto: texto };
    return { liberado: false, cancelado: true };
  }

  FM.controles = { garantirPronto, revisarEntrada, abrirConfig, mostrarBloqueio };
})((globalThis.FitMind = globalThis.FitMind || {}));
