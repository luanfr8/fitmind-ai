// tela-plano.js
// tela principal: formulario do perfil -> plano de treino, nutricao e execucao (servico de texto).
// fluxo da geracao: chamada 1 (plano) -> chamadas 2 e 3 em paralelo (nutricao e execucoes, que usam o plano).
(function (FM) {
  "use strict";

  const { h, limpar, icone, alerta, spinner, seloIA, toast } = FM.ui;
  const { objetivos, niveis, locais } = FM.config;

  let raiz = null;
  // estado so da tela (nao precisa ser salvo)
  const local = { gerando: false, etapa: "", erro: "", aba: "treino", revisado: false, editando: false };

  function montar(elemento) {
    raiz = elemento;
    render();
  }

  function render() {
    if (!raiz) return;
    limpar(raiz);
    if (local.gerando) raiz.appendChild(telaCarregando());
    else if (!FM.estado.registro || local.editando) raiz.appendChild(telaFormulario());
    else raiz.appendChild(telaPlano());
  }

  /* ------------------------------------------------------------ formulario */

  function campoTexto(rotulo, campo, extras) {
    const e = extras || {};
    const id = "campo-" + campo;
    return h(
      "div",
      { class: "campo" },
      h("label", { for: id, class: "rotulo", texto: rotulo }),
      h("input", {
        id: id,
        type: e.tipo || "text",
        value: FM.estado.perfil[campo],
        placeholder: e.placeholder || "",
        inputmode: e.inputmode || null,
        autocomplete: "off",
        onInput: (ev) => {
          FM.estado.perfil[campo] = ev.target.value;
          FM.memoria.salvar();
        },
      }),
      e.dica ? h("span", { class: "nota", texto: e.dica }) : null
    );
  }

  // grupo de botoes de escolha (objetivo, nivel, local)
  function escolha(rotulo, opcoes, campo) {
    const botoes = opcoes.map((o) =>
      h(
        "button",
        {
          type: "button",
          class: "opcao" + (FM.estado.perfil[campo] === o.id ? " ativa" : ""),
          "aria-pressed": FM.estado.perfil[campo] === o.id ? "true" : "false",
          "data-id": o.id,
          onClick: (ev) => {
            FM.estado.perfil[campo] = o.id;
            FM.memoria.salvar();
            // atualiza so as classes, sem refazer o formulario inteiro
            const grupo = ev.currentTarget.parentElement;
            grupo.querySelectorAll(".opcao").forEach((b) => {
              const ativa = b.getAttribute("data-id") === o.id;
              b.classList.toggle("ativa", ativa);
              b.setAttribute("aria-pressed", ativa ? "true" : "false");
            });
          },
        },
        h("strong", { texto: o.label }),
        h("span", { texto: o.nota })
      )
    );
    return h("div", { class: "campo" }, h("span", { class: "rotulo", texto: rotulo }), h("div", { class: "opcoes" }, botoes));
  }

  function escolhaDias() {
    const botoes = [1, 2, 3, 4, 5, 6].map((d) =>
      h("button", {
        type: "button",
        class: "opcao dia-num" + (FM.estado.perfil.dias === d ? " ativa" : ""),
        "aria-pressed": FM.estado.perfil.dias === d ? "true" : "false",
        "data-dia": String(d),
        texto: String(d),
        onClick: (ev) => {
          FM.estado.perfil.dias = d;
          FM.memoria.salvar();
          ev.currentTarget.parentElement.querySelectorAll(".dia-num").forEach((b) => {
            const ativa = b.getAttribute("data-dia") === String(d);
            b.classList.toggle("ativa", ativa);
            b.setAttribute("aria-pressed", ativa ? "true" : "false");
          });
        },
      })
    );
    return h(
      "div",
      { class: "campo" },
      h("span", { class: "rotulo", texto: "Dias de treino por semana" }),
      h("div", { class: "opcoes seis" }, botoes),
      h("span", { class: "nota", texto: "Esse número vira a sua meta semanal no progresso." })
    );
  }

  // confere os numeros do formulario. devolve "" se estiver tudo certo
  function validarPerfil(p) {
    const idade = Number(p.idade);
    const peso = Number(p.peso);
    const altura = Number(p.altura);
    if (!idade || idade < 16) return "O FitMind é voltado a pessoas com 16 anos ou mais. Informe uma idade entre 16 e 99.";
    if (idade > 99) return "Informe uma idade entre 16 e 99 anos.";
    if (!peso || peso < 30 || peso > 300) return "O peso deve ficar entre 30 e 300 kg.";
    if (!altura || altura < 100 || altura > 250) return "A altura deve ficar entre 100 e 250 cm.";
    return "";
  }

  function telaFormulario() {
    const p = FM.estado.perfil;
    const temPlano = !!FM.estado.registro;
    const aviso = local.erro ? alerta("erro", local.erro) : null;
    const menor = Number(p.idade) >= 16 && Number(p.idade) < 18;

    return h(
      "div",
      { class: "pilha-grande" },
      temPlano
        ? h("button", { type: "button", class: "botao fantasma pequeno", onClick: () => { local.editando = false; local.erro = ""; render(); } }, "← Voltar ao plano atual")
        : null,
      h("div", {},
        h("h2", { class: "titulo-tela", texto: "Monte seu plano da semana" }),
        h("p", { class: "nota grande", texto: "Preencha o perfil e a IA monta a divisão de treino, as dicas de nutrição e a explicação de cada exercício." })
      ),
      h(
        "form",
        {
          class: "cartao pilha-grande",
          novalidate: true,
          onSubmit: (ev) => { ev.preventDefault(); gerar(); },
        },
        campoTexto("Nome (opcional)", "nome", { placeholder: "Como quer ser chamado", dica: "O nome fica só no seu aparelho: nunca é enviado para a IA." }),
        h("div", { class: "grade-3" },
          campoTexto("Idade", "idade", { tipo: "number", placeholder: "18", inputmode: "numeric" }),
          campoTexto("Peso (kg)", "peso", { tipo: "number", placeholder: "70", inputmode: "decimal" }),
          campoTexto("Altura (cm)", "altura", { tipo: "number", placeholder: "175", inputmode: "numeric" })
        ),
        menor ? alerta("aviso", "Menores de 18 anos devem treinar com acompanhamento de um responsável e de um profissional de educação física.") : null,
        escolha("Objetivo", objetivos, "objetivo"),
        escolha("Nível de experiência", niveis, "nivel"),
        escolhaDias(),
        escolha("Local de treino", locais, "local"),
        h("div", { class: "campo" },
          h("label", { for: "campo-restricoes", class: "rotulo", texto: "Restrições alimentares ou lesões (opcional)" }),
          h("textarea", {
            id: "campo-restricoes",
            rows: 3,
            placeholder: "Ex.: intolerância a lactose, dor no ombro direito, sem carne vermelha…",
            maxlength: "300",
            value: p.restricoes,
            onInput: (ev) => { FM.estado.perfil.restricoes = ev.target.value; FM.memoria.salvar(); },
          }),
          h("span", { class: "nota", texto: "Evite dados pessoais e diagnósticos: este texto é enviado para a IA." })
        ),
        aviso,
        h("button", { type: "submit", class: "botao primario grande", id: "btn-gerar" }, icone("raio"), "Gerar meu plano")
      )
    );
  }

  /* ------------------------------------------------------------ carregando */

  function telaCarregando() {
    return h(
      "div",
      { class: "carregando", role: "status", "aria-live": "polite" },
      spinner(),
      h("p", { class: "carregando-titulo", id: "etapa-plano", texto: local.etapa || "Preparando…" }),
      h("p", { class: "nota", texto: "São 3 chamadas à IA: o plano, as dicas de nutrição e a explicação dos exercícios." })
    );
  }

  function atualizarEtapa(texto) {
    local.etapa = texto;
    const no = document.getElementById("etapa-plano");
    if (no) no.textContent = texto;
  }

  /* ------------------------------------------------------------ gerar (as chamadas encadeadas) */

  function nomesUnicos(plano) {
    const nomes = [];
    plano.dias.forEach((d) => d.exercicios.forEach((e) => { if (!nomes.includes(e.nome)) nomes.push(e.nome); }));
    return nomes;
  }

  async function gerar() {
    const p = FM.estado.perfil;
    local.erro = "";

    // 1) confere os numeros
    const problema = validarPerfil(p);
    if (problema) {
      local.erro = problema;
      render();
      return;
    }

    // 2) controles de etica sobre o texto livre (triagem de seguranca + dados sensiveis)
    if (String(p.restricoes || "").trim()) {
      const rev = await FM.controles.revisarEntrada(p.restricoes);
      if (!rev.liberado) return;
      if (rev.texto !== p.restricoes) {
        p.restricoes = rev.texto;
        render();
      }
    }

    // 3) precisa de chave e do termo de uso
    const faltando = FM.controles.garantirPronto();
    if (faltando) {
      local.erro = faltando;
      render();
      return;
    }

    // 4) chamadas a ia
    local.gerando = true;
    local.etapa = "Montando sua divisão de treino…";
    render();
    const aoProgresso = (ev) => atualizarEtapa(FM.ui.textoProgresso(ev));
    const perfil = JSON.parse(JSON.stringify(p));

    try {
      const r1 = await FM.servicoTexto.gerarPlano(FM.chaveApi, perfil, aoProgresso);
      FM.memoria.registrarHistorico({ servico: "texto", titulo: "Plano de treino", resumo: r1.dados.divisao, modelo: r1.meta.modelo, usouReserva: r1.meta.usouReserva, uso: r1.meta.uso });

      atualizarEtapa("Preparando dicas de nutrição e explicação dos exercícios…");
      const nomes = nomesUnicos(r1.dados);
      const [rn, re] = await Promise.allSettled([
        FM.servicoTexto.gerarNutricao(FM.chaveApi, perfil, aoProgresso),
        FM.servicoTexto.gerarExecucoes(FM.chaveApi, perfil, nomes, aoProgresso),
      ]);

      const registro = {
        id: "p" + Date.now(),
        criadoEm: new Date().toISOString(),
        perfil: perfil,
        plano: r1.dados,
        nutricao: [],
        execucoes: [],
      };
      aplicarParte(registro, "nutricao", rn);
      aplicarParte(registro, "execucoes", re);

      FM.estado.registro = registro;
      local.aba = "treino";
      local.revisado = false;
      local.editando = false;
      FM.memoria.salvar();
    } catch (e) {
      local.erro = FM.gemini.mensagemAmigavel(e);
      FM.memoria.registrarHistorico({ servico: "texto", titulo: "Plano de treino", resumo: local.erro, status: "erro" });
    } finally {
      local.gerando = false;
      render();
    }
  }

  // guarda o resultado de uma das chamadas paralelas (ou registra a falha no historico)
  function aplicarParte(registro, parte, resultado) {
    const titulo = parte === "nutricao" ? "Dicas de nutrição" : "Como executar os exercícios";
    if (resultado.status === "fulfilled") {
      const r = resultado.value;
      registro[parte] = parte === "nutricao" ? r.dados.dicas : r.dados.exercicios;
      FM.memoria.registrarHistorico({ servico: "texto", titulo: titulo, resumo: registro[parte].length + " itens", modelo: r.meta.modelo, usouReserva: r.meta.usouReserva, uso: r.meta.uso });
    } else {
      FM.memoria.registrarHistorico({ servico: "texto", titulo: titulo, resumo: FM.gemini.mensagemAmigavel(resultado.reason), status: "erro" });
    }
  }

  // se uma das partes falhou, o usuario pode pedir so ela de novo
  async function completar() {
    const reg = FM.estado.registro;
    const faltando = FM.controles.garantirPronto();
    if (faltando) { local.erro = faltando; render(); return; }
    local.gerando = true;
    local.etapa = "Gerando as partes que faltavam…";
    render();
    const aoProgresso = (ev) => atualizarEtapa(FM.ui.textoProgresso(ev));
    try {
      const tarefas = [];
      if (reg.nutricao.length === 0) tarefas.push(["nutricao", FM.servicoTexto.gerarNutricao(FM.chaveApi, reg.perfil, aoProgresso)]);
      if (reg.execucoes.length === 0) tarefas.push(["execucoes", FM.servicoTexto.gerarExecucoes(FM.chaveApi, reg.perfil, nomesUnicos(reg.plano), aoProgresso)]);
      const resultados = await Promise.allSettled(tarefas.map((t) => t[1]));
      resultados.forEach((r, i) => aplicarParte(reg, tarefas[i][0], r));
      FM.memoria.salvar();
    } finally {
      local.gerando = false;
      render();
    }
  }

  /* ------------------------------------------------------------ plano pronto */

  function calcularIMC(perfil) {
    const m = Number(perfil.altura) / 100;
    const v = Number(perfil.peso) / (m * m);
    return isFinite(v) ? v.toFixed(1) : "—";
  }

  function metrica(rotulo, valor) {
    return h("div", { class: "metrica" }, h("span", { class: "metrica-rotulo", texto: rotulo }), h("span", { class: "metrica-valor", texto: String(valor) }));
  }

  function telaPlano() {
    const reg = FM.estado.registro;
    const { perfil, plano } = reg;
    const primeiroNome = (FM.estado.perfil.nome || perfil.nome || "atleta").trim().split(" ")[0] || "atleta";
    const faltaParte = reg.nutricao.length === 0 || reg.execucoes.length === 0;

    const abas = [
      { id: "treino", label: "Meu treino", icone: "halter" },
      { id: "nutricao", label: "Nutrição", icone: "prato" },
      { id: "execucao", label: "Como executar", icone: "plano" },
    ];

    return h(
      "div",
      { class: "pilha-grande" },
      h("div", { class: "cartao" },
        h("div", { class: "linha-entre" },
          h("div", {},
            h("p", { class: "eyebrow", texto: plano.divisao }),
            h("h2", { class: "titulo-tela", texto: "Bora, " + primeiroNome + "." })
          ),
          seloIA("texto")
        ),
        h("div", { class: "metricas" },
          metrica("Objetivo", FM.rotulo(objetivos, perfil.objetivo)),
          metrica("Nível", FM.rotulo(niveis, perfil.nivel)),
          metrica("Dias", perfil.dias + "x"),
          metrica("IMC", calcularIMC(perfil))
        ),
        h("p", { class: "nota", texto: "O IMC é só uma referência geral: não avalia massa muscular nem composição corporal." }),
        h("div", { class: "linha-botoes" },
          h("button", { type: "button", class: "botao secundario", onClick: () => { FM.estado.perfil = JSON.parse(JSON.stringify(perfil)); gerar(); } }, icone("refazer"), "Gerar novamente"),
          h("button", { type: "button", class: "botao secundario", onClick: () => { local.editando = true; local.erro = ""; render(); } }, "Novo perfil"),
          h("button", {
            type: "button", class: "botao primario", id: "btn-baixar", disabled: !local.revisado,
            title: local.revisado ? "" : "Marque a revisão humana abaixo para baixar",
            onClick: () => exportar(reg),
          }, icone("baixar"), "Baixar plano")
        ),
        // controle de revisao humana: o download so libera depois que o usuario confirma
        h("label", { class: "caixa-marcar", for: "revisao-humana" },
          h("input", {
            type: "checkbox", id: "revisao-humana", checked: local.revisado,
            onChange: (ev) => { local.revisado = ev.target.checked; document.getElementById("btn-baixar").disabled = !local.revisado; },
          }),
          h("span", { texto: FM.etica.textos.revisaoHumana })
        )
      ),
      local.erro ? alerta("erro", local.erro) : null,
      faltaParte
        ? alerta("aviso", "Algumas partes não foram geradas (nutrição ou explicações).", {
            acao: h("button", { type: "button", class: "botao secundario pequeno", onClick: completar }, "Gerar o que falta"),
          })
        : null,
      h("div", { class: "abas-internas", role: "tablist" },
        abas.map((a) =>
          h("button", {
            type: "button", role: "tab", class: "aba-interna" + (local.aba === a.id ? " ativa" : ""),
            "aria-selected": local.aba === a.id ? "true" : "false",
            onClick: () => { local.aba = a.id; render(); },
          }, icone(a.icone), h("span", { texto: a.label }))
        )
      ),
      local.aba === "treino" ? blocoTreino(plano) : null,
      local.aba === "nutricao" ? blocoNutricao(reg.nutricao) : null,
      local.aba === "execucao" ? blocoExecucao(reg.execucoes) : null
    );
  }

  function blocoTreino(plano) {
    return h("div", { class: "pilha" },
      plano.dias.map((dia, i) =>
        h("div", { class: "cartao dia" },
          h("div", { class: "dia-cabecalho" },
            h("span", { class: "dia-num-selo", texto: "D" + (i + 1) }),
            h("div", {}, h("strong", { texto: dia.foco }), h("span", { class: "nota", texto: dia.dia }))
          ),
          h("ul", { class: "lista-exercicios" },
            dia.exercicios.map((ex) =>
              h("li", {},
                h("strong", { texto: ex.nome }),
                h("div", { class: "metricas pequena" }, metrica("Séries", ex.series), metrica("Reps", ex.reps), metrica("Descanso", ex.descanso))
              )
            )
          )
        )
      )
    );
  }

  function blocoNutricao(dicas) {
    if (dicas.length === 0) return alerta("info", "As dicas de nutrição ainda não foram geradas.");
    return h("div", { class: "pilha" },
      dicas.map((d) => h("div", { class: "cartao" }, h("h3", { texto: d.titulo }), h("p", { texto: d.texto }))),
      h("p", { class: "nota", texto: "Orientações gerais de hábitos. Para uma dieta individualizada, procure um nutricionista." })
    );
  }

  function blocoExecucao(lista) {
    if (lista.length === 0) return alerta("info", "As explicações de execução ainda não foram geradas.");
    return h("div", { class: "cartao sem-padding" },
      lista.map((ex) =>
        h("details", { class: "execucao" },
          h("summary", {}, h("span", { texto: ex.nome })),
          h("div", { class: "pilha execucao-corpo" },
            h("p", { texto: ex.execucao }),
            h("div", { class: "alerta aviso" }, icone("alerta"), h("div", { class: "alerta-texto" }, h("strong", { texto: "Erro comum" }), h("span", { texto: ex.erro }))),
            FM.voz.suportada()
              ? FM.ui.botaoOuvir(ex.nome + ". " + ex.execucao + " Erro comum: " + ex.erro)
              : null
          )
        )
      )
    );
  }

  /* ------------------------------------------------------------ exportar em markdown */

  function exportar(reg) {
    const { perfil: p, plano, nutricao, execucoes } = reg;
    const nome = (p.nome || "").trim().split(" ")[0] || "atleta";
    const linhas = [];
    linhas.push(`# Plano FitMind AI — ${nome}`, "");
    linhas.push("> Conteúdo gerado por IA (Google Gemini). Pode conter erros. Valide com um educador físico antes de seguir.", "");
    linhas.push(`Objetivo: ${FM.rotulo(objetivos, p.objetivo)} | Nível: ${FM.rotulo(niveis, p.nivel)} | ${p.dias}x por semana | Local: ${FM.rotulo(locais, p.local)}`);
    linhas.push(`Gerado em ${new Date(reg.criadoEm).toLocaleDateString("pt-BR")}`, "");
    linhas.push(`## Treino — ${plano.divisao}`, "");
    plano.dias.forEach((d, i) => {
      linhas.push(`### D${i + 1} · ${d.dia} — ${d.foco}`);
      d.exercicios.forEach((e) => linhas.push(`- ${e.nome} — ${e.series} séries x ${e.reps} · descanso ${e.descanso}`));
      linhas.push("");
    });
    if (nutricao.length) {
      linhas.push("## Nutrição", "");
      nutricao.forEach((n) => linhas.push(`### ${n.titulo}`, n.texto, ""));
    }
    if (execucoes.length) {
      linhas.push("## Como executar", "");
      execucoes.forEach((e) => linhas.push(`### ${e.nome}`, e.execucao, `Erro comum: ${e.erro}`, ""));
    }
    linhas.push("---", "Orientações gerais. Não substituem educador físico, nutricionista ou médico.");

    const blob = new Blob([linhas.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "plano-fitmind-" + nome.toLowerCase() + ".md";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast("Plano baixado.");
  }

  FM.telaPlano = { montar, render, validarPerfil };
})((globalThis.FitMind = globalThis.FitMind || {}));
