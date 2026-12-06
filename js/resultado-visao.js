// resultado-visao.js
// desenha o resultado do SERVICO DE IA 2 (visao) dentro da conversa do coach.
// mostra o quanto a IA tem de certeza e avisa quando ela pode ter errado.
(function (FM) {
  "use strict";

  const { h, alerta, seloIA } = FM.ui;

  const ROTULO_CONFIANCA = { alta: "alta", media: "média", baixa: "baixa" };

  function chips(lista) {
    return h("div", { class: "chips" }, lista.map((t) => h("span", { class: "chip", texto: t })));
  }

  function blocoResultado(res) {
    const d = res.dados;
    const partes = [];

    partes.push(
      h("div", { class: "linha-entre" },
        seloIA("visao", res.meta.modelo),
        h("span", { class: "confianca " + d.confianca, texto: "Confiança da IA: " + ROTULO_CONFIANCA[d.confianca] })
      )
    );
    if (d.confianca === "baixa") partes.push(alerta("aviso", "A IA tem pouca certeza desta leitura. Confira com os próprios olhos antes de usar."));
    if (d.contemPessoas) partes.push(alerta("aviso", "A IA percebeu pessoas ou documentos na imagem. Prefira fotos sem rostos nem documentos."));

    if (res.modo === "prato") {
      partes.push(
        h("div", {}, h("span", { class: "rotulo", texto: "Identificado na foto" }),
          d.alimentos.length ? chips(d.alimentos) : h("p", { class: "nota", texto: "Nenhum alimento identificado." })),
        h("div", {}, h("span", { class: "rotulo", texto: "Como se encaixa no seu objetivo" }), h("p", { texto: d.encaixe })),
        d.ajuste ? h("div", { class: "destaque" }, h("span", { class: "rotulo", texto: "Sugestão de ajuste" }), h("p", { texto: d.ajuste })) : null,
        d.observacao ? h("p", { class: "nota", texto: "Observação da IA: " + d.observacao }) : null
      );
    } else {
      partes.push(
        h("div", {}, h("span", { class: "rotulo", texto: "Equipamento identificado" }), h("p", { class: "equipamento", texto: d.equipamento }), d.grupos.length ? chips(d.grupos) : null),
        d.exercicios.length
          ? h("div", {}, h("span", { class: "rotulo", texto: "Exercícios sugeridos" }),
              h("ul", { class: "lista-exercicios" }, d.exercicios.map((e) => h("li", {}, h("strong", { texto: e.nome }), h("span", { class: "nota", texto: e.series + " séries x " + e.reps + " repetições" })))))
          : null,
        d.dica ? h("div", { class: "destaque" }, h("span", { class: "rotulo", texto: "Dica de segurança" }), h("p", { texto: d.dica })) : null
      );
    }

    return h("div", { class: "cartao pilha", role: "region", "aria-label": "Resultado da análise" }, partes);
  }

  FM.resultadoVisao = { blocoResultado };
})((globalThis.FitMind = globalThis.FitMind || {}));
