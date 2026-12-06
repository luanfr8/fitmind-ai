// tela-historico.js
// historico da sessao: uma linha para cada chamada de ia (texto, visao ou voz), com modelo e tokens.
// serve tambem como transparencia: o usuario ve exatamente quando a IA foi usada.
(function (FM) {
  "use strict";

  const { h, limpar, icone, alerta } = FM.ui;

  let raiz = null;

  const ICONE_SERVICO = { texto: "chat", visao: "camera", audio: "mic" };

  function montar(elemento) {
    raiz = elemento;
    render();
  }

  function atualizar() {
    if (raiz) render();
  }

  function contar(servico) {
    return FM.estado.historico.filter((i) => i.servico === servico && i.status === "ok").length;
  }

  function linha(item) {
    const cfg = FM.config.servicos[item.servico];
    const hora = new Date(item.hora).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    return h("li", { class: "item-historico" + (item.status === "erro" ? " erro" : "") },
      h("span", { class: "item-icone " + item.servico }, icone(ICONE_SERVICO[item.servico] || "info", 16)),
      h("div", { class: "item-corpo" },
        h("div", { class: "linha-entre" },
          h("strong", { texto: item.titulo }),
          h("span", { class: "nota", texto: hora })
        ),
        item.resumo ? h("p", { class: "item-resumo", texto: item.resumo }) : null,
        h("p", { class: "nota" },
          cfg ? cfg.nome : item.servico,
          item.modelo ? " · " + item.modelo : "",
          item.usouReserva ? " (modelo reserva)" : "",
          item.uso ? " · " + item.uso.total + " tokens" : "",
          item.status === "erro" ? " · falhou" : ""
        )
      )
    );
  }

  function render() {
    if (!raiz) return;
    limpar(raiz);
    const hist = FM.estado.historico;

    raiz.appendChild(
      h("div", { class: "pilha-grande" },
        h("div", {},
          h("h2", { class: "titulo-tela", texto: "Histórico da sessão" }),
          h("p", { class: "nota grande", texto: "Todas as vezes que a IA foi usada nesta sessão. Fotos e áudios não são guardados, só o texto dos resultados." })
        ),
        h("div", { class: "metricas" },
          h("div", { class: "metrica" }, h("span", { class: "metrica-rotulo", texto: "Texto (LLM)" }), h("span", { class: "metrica-valor", id: "cont-texto", texto: String(contar("texto")) })),
          h("div", { class: "metrica" }, h("span", { class: "metrica-rotulo", texto: "Visão" }), h("span", { class: "metrica-valor", id: "cont-visao", texto: String(contar("visao")) })),
          h("div", { class: "metrica" }, h("span", { class: "metrica-rotulo", texto: "Voz" }), h("span", { class: "metrica-valor", id: "cont-audio", texto: String(contar("audio")) }))
        ),
        hist.length === 0
          ? alerta("info", "Nenhuma chamada de IA ainda. Gere um plano, analise uma foto ou fale com o coach.")
          : h("ul", { class: "lista-historico", id: "lista-historico" }, hist.map(linha)),
        hist.length
          ? h("button", { type: "button", class: "botao fantasma pequeno", id: "btn-limpar-historico", onClick: () => { FM.estado.historico = []; FM.memoria.salvar(); render(); } }, icone("lixeira", 14), "Limpar histórico")
          : null
      )
    );
  }

  FM.telaHistorico = { montar, render, atualizar };
})((globalThis.FitMind = globalThis.FitMind || {}));
