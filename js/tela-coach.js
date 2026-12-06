// tela-coach.js
// chat com o coach. aqui os TRES servicos de ia se encontram na mesma conversa:
//   voz (servico 3)  -> transcricao -> [usuario confere] -> coach (servico 1, texto)
//   foto (servico 2) anexada na mensagem -> analise (cartao no chat) -> coach (servico 1) responde
//   levando o resultado da foto. a pergunta pode ser escrita, falada ou vazia (so a foto).
// controles de etica: triagem de seguranca e alerta de dados sensiveis antes de enviar,
// confirmacao de privacidade da foto, transcricao editavel (revisao humana),
// resposta sempre marcada como "gerada por IA" e botao para parar a leitura em voz alta.
(function (FM) {
  "use strict";

  const { h, limpar, icone, alerta, spinner, seloIA } = FM.ui;
  const ErroFitMind = FM.gemini.ErroFitMind;

  let raiz = null;
  let gravador = null;
  let timerRelogio = null;

  const local = {
    pensando: false,
    etapa: "",
    erro: "",
    rascunho: "", // o que esta escrito no campo
    gravando: false,
    segundos: 0,
    transcrevendo: false,
    transcricao: null, // texto transcrito aguardando conferencia (null = nao tem)
    foto: null, // foto anexada: {imagem, modo, confirmou, resultado}
  };

  // previas das fotos so na memoria da pagina (nunca vao pro storage)
  const previas = new Map();

  const MODOS_FOTO = [
    { id: "prato", label: "Meu prato", nota: "Foto da refeição", icone: "prato" },
    { id: "equipamento", label: "Equipamento", nota: "Foto do aparelho", icone: "halter" },
  ];
  const PERGUNTA_PADRAO = {
    prato: "O que você acha desta refeição para o meu objetivo?",
    equipamento: "Como eu encaixo este aparelho no meu treino?",
  };

  const SUGESTOES = [
    "Não consigo fazer um dos exercícios, troca?",
    "Como sei se estou evoluindo?",
    "Tô sem tempo hoje, treino curto?",
    "O que comer antes de treinar?",
  ];

  function montar(elemento) {
    raiz = elemento;
    render();
  }

  /* ------------------------------------------------------------ contexto para a ia */

  // resumo do aluno que vai junto com a conversa (sem o nome)
  function montarContexto() {
    const e = FM.estado;
    const p = e.registro ? e.registro.perfil : e.perfil;
    const plano = e.registro
      ? e.registro.plano.dias
          .map((d) => d.dia + " (" + d.foco + "): " + d.exercicios.map((x) => x.nome + " " + x.series + "x" + x.reps).join(", "))
          .join("\n")
      : "O aluno ainda não gerou um plano.";
    const score = FM.progresso.calcular(e.checkins, p.dias || 3);
    const fotos =
      e.analises
        .slice(0, 3)
        .map((a) => "- " + (a.modo === "prato" ? "Refeição" : "Equipamento") + ": " + a.resumo)
        .join("\n") || "nenhuma";
    return [
      "PERFIL DO ALUNO",
      FM.servicoTexto.descreverPerfil(p),
      "",
      "PLANO DE TREINO ATUAL",
      plano,
      "",
      "PROGRESSO: " + score.total + " treino(s) registrados, sequência atual de " + score.sequenciaAtual + " dia(s), patente " + score.patente.nome + ".",
      "",
      "ANÁLISES DE FOTO RECENTES (feitas por IA, podem conter erros)",
      fotos,
    ].join("\n");
  }

  /* ------------------------------------------------------------ enviar pergunta ao coach */

  // a conversa que vai para a ia: mensagens com foto levam junto o resultado da analise
  function conversaParaIA() {
    return FM.estado.chat
      .filter((m) => m.papel === "user" || m.papel === "model")
      .map((m) =>
        m.papel === "user" && m.foto && m.foto.resumo
          ? { papel: "user", texto: m.texto + "\n\n[Resultado da análise da foto, feita por IA e pode conter erros: " + m.foto.resumo + "]" }
          : m
      );
  }

  function tirarDoChat(id) {
    const i = FM.estado.chat.findIndex((m) => m.id === id);
    if (i >= 0) FM.estado.chat.splice(i, 1);
    previas.delete(id);
  }

  // texto: o que o aluno quer perguntar. origem: "texto" | "voz". se tiver foto anexada, ela vai junto.
  async function perguntar(textoBruto, origem) {
    if (local.pensando) return false;
    const foto = local.foto;
    let texto = String(textoBruto || "").trim();
    if (!texto && foto) texto = PERGUNTA_PADRAO[foto.modo];
    if (!texto) return false;
    local.erro = "";
    const rascunhoOriginal = String(textoBruto || "").trim();

    if (foto && !foto.confirmou) {
      local.rascunho = rascunhoOriginal;
      local.erro = "Marque a confirmação de privacidade da foto antes de enviar.";
      render();
      return false;
    }

    if (texto.length > FM.config.coach.maxCaracteres) {
      local.rascunho = texto;
      local.erro = "A mensagem é longa demais. Use até " + FM.config.coach.maxCaracteres + " caracteres.";
      render();
      return false;
    }

    // controles de etica antes de enviar
    const rev = await FM.controles.revisarEntrada(texto);
    if (!rev.liberado) {
      if (rev.bloqueio) {
        // deixa registrado no chat que a mensagem NAO foi enviada (a foto tambem nao foi)
        FM.estado.chat.push({ papel: "sistema", titulo: rev.bloqueio.titulo, texto: rev.bloqueio.mensagem, hora: new Date().toISOString() });
        local.rascunho = "";
        local.transcricao = null;
        FM.memoria.salvar();
        render();
        rolarParaOFim();
      } else {
        local.rascunho = rascunhoOriginal; // cancelou: mantem o texto para ele editar
        render();
      }
      return false;
    }

    const faltando = FM.controles.garantirPronto();
    if (faltando) {
      local.rascunho = rascunhoOriginal;
      local.erro = faltando;
      render();
      return false;
    }

    const textoFinal = rev.texto;
    const msg = {
      id: "m" + Date.now() + Math.floor(Math.random() * 1000),
      papel: "user",
      texto: textoFinal,
      origem: foto ? "visao" : origem,
      hora: new Date().toISOString(),
    };
    if (foto) {
      msg.foto = { modo: foto.modo, resumo: foto.resultado ? foto.resultado.resumo : "" };
      previas.set(msg.id, foto.imagem.previa);
    }
    FM.estado.chat.push(msg);
    local.pensando = true;
    local.etapa = "";
    local.rascunho = "";
    local.transcricao = null;
    render();
    rolarParaOFim();

    // ---- passo 1 (so com foto): servico 2, analise da imagem
    if (foto && !foto.resultado) {
      try {
        local.etapa = "Lendo a imagem…";
        const r = await FM.servicoVisao.analisar(FM.chaveApi, foto.imagem, foto.modo, FM.estado.perfil, (ev) => {
          local.etapa = FM.ui.textoProgresso(ev);
          const no = document.getElementById("etapa-coach");
          if (no) no.textContent = local.etapa;
        });
        foto.resultado = { modo: foto.modo, dados: r.dados, resumo: r.resumo, meta: r.meta };
        msg.foto.resumo = r.resumo;
        // guarda so texto (a foto nao e guardada)
        FM.estado.analises.unshift({ id: "a" + Date.now(), modo: foto.modo, criadoEm: new Date().toISOString(), resumo: r.resumo, dados: r.dados });
        FM.estado.analises = FM.estado.analises.slice(0, 10);
        FM.memoria.registrarHistorico({
          servico: "visao",
          titulo: foto.modo === "prato" ? "Análise de refeição" : "Análise de equipamento",
          resumo: r.resumo,
          modelo: r.meta.modelo,
          usouReserva: r.meta.usouReserva,
          uso: r.meta.uso,
        });
        // o cartao com o resultado entra na conversa logo apos a mensagem do aluno
        const i = FM.estado.chat.findIndex((m) => m.id === msg.id);
        FM.estado.chat.splice(i + 1, 0, { papel: "analise", modo: foto.modo, dados: r.dados, resumo: r.resumo, modelo: r.meta.modelo, hora: new Date().toISOString() });
        foto.resultadoNoChat = true;
        render();
        rolarParaOFim();
      } catch (e) {
        // nada foi enviado: tira a pergunta da conversa e devolve o texto pro campo (a foto continua anexada)
        tirarDoChat(msg.id);
        local.rascunho = rascunhoOriginal;
        local.erro = FM.gemini.mensagemAmigavel(e);
        FM.memoria.registrarHistorico({ servico: "visao", titulo: "Análise de imagem", resumo: local.erro, status: "erro" });
        local.pensando = false;
        FM.memoria.salvar();
        render();
        return false;
      }
    }

    // ---- passo 2: servico 1, o coach responde (levando o resultado da foto, se houver)
    local.etapa = "";
    let deuCerto = false;
    try {
      const r = await FM.servicoTexto.conversar(FM.chaveApi, montarContexto(), conversaParaIA(), (ev) => {
        local.etapa = FM.ui.textoProgresso(ev);
        const no = document.getElementById("etapa-coach");
        if (no) no.textContent = local.etapa;
      });
      FM.estado.chat.push({ papel: "model", texto: r.texto, origem: "coach", hora: new Date().toISOString(), modelo: r.meta.modelo });
      FM.memoria.registrarHistorico({
        servico: "texto",
        titulo: "Coach" + (foto ? " (sobre foto)" : origem === "voz" ? " (pergunta por voz)" : ""),
        resumo: textoFinal.slice(0, 80),
        modelo: r.meta.modelo,
        usouReserva: r.meta.usouReserva,
        uso: r.meta.uso,
      });
      deuCerto = true;
      if (foto) local.foto = null; // a foto ja foi usada
    } catch (e) {
      // a pergunta nao foi respondida: tira da conversa e devolve pro campo, para nao perder o texto.
      // se a foto ja foi analisada, o resultado fica guardado e nao paga a analise de novo ao reenviar
      tirarDoChat(msg.id);
      local.rascunho = rascunhoOriginal;
      local.erro = FM.gemini.mensagemAmigavel(e);
      FM.memoria.registrarHistorico({ servico: "texto", titulo: "Coach", resumo: local.erro, status: "erro" });
    } finally {
      local.pensando = false;
      FM.memoria.salvar();
      render();
      rolarParaOFim();
    }
    return deuCerto;
  }

  /* ------------------------------------------------------------ foto anexada */

  async function escolherFoto(evento) {
    const arquivo = evento.target.files && evento.target.files[0];
    evento.target.value = ""; // deixa escolher a mesma foto de novo
    if (!arquivo) return;
    local.erro = "";
    try {
      const imagem = await FM.servicoVisao.prepararImagem(arquivo);
      local.foto = { imagem, modo: local.foto ? local.foto.modo : "prato", confirmou: false, resultado: null };
    } catch (e) {
      local.erro = FM.gemini.mensagemAmigavel(e);
    }
    render();
  }

  function removerFoto() {
    local.foto = null;
    render();
  }

  function painelFoto() {
    const f = local.foto;
    if (!f) return null;
    return h("div", { class: "cartao pilha anexo-foto", role: "region", "aria-label": "Foto anexada à mensagem" },
      h("div", { class: "anexo-linha" },
        h("img", { class: "anexo-img", src: f.imagem.previa, alt: "Prévia da foto que será enviada para a IA" }),
        h("div", { class: "pilha anexo-info" },
          h("div", { class: "linha-entre" }, h("strong", { texto: "Foto anexada" }), seloIA("visao")),
          h("div", { class: "opcoes", role: "group", "aria-label": "Tipo de análise" },
            MODOS_FOTO.map((m) =>
              h("button", {
                type: "button", class: "opcao" + (f.modo === m.id ? " ativa" : ""),
                "aria-pressed": f.modo === m.id ? "true" : "false", disabled: local.pensando,
                onClick: () => { if (f.modo !== m.id) { f.modo = m.id; f.resultado = null; } render(); },
              }, h("strong", {}, icone(m.icone, 16), " " + m.label), h("span", { texto: m.nota }))
            )
          )
        ),
        h("button", { type: "button", class: "previa-x anexo-x", "aria-label": "Remover foto", disabled: local.pensando, onClick: removerFoto }, icone("x"))
      ),
      h("label", { class: "caixa-marcar", for: "confirma-foto" },
        h("input", { type: "checkbox", id: "confirma-foto", checked: f.confirmou, onChange: (ev) => { f.confirmou = ev.target.checked; } }),
        h("span", { texto: FM.etica.textos.privacidadeFoto })
      ),
      h("p", { class: "nota", texto: "A foto é reduzida e perde os metadados (como localização) neste aparelho antes de ser enviada. Ela não fica guardada no FitMind. " + FM.etica.textos.imagem })
    );
  }

  /* ------------------------------------------------------------ voz: gravar e transcrever */

  const dois = (n) => String(n).padStart(2, "0");
  const formatarTempo = (s) => dois(Math.floor(s / 60)) + ":" + dois(s % 60);

  async function iniciarGravacao() {
    local.erro = "";
    const faltando = FM.controles.garantirPronto();
    if (faltando) {
      local.erro = faltando;
      render();
      return;
    }
    gravador = FM.servicoAudio.criarGravador();
    try {
      // se passar do tempo maximo, o proprio gravador chama pararGravacao
      await gravador.iniciar(() => pararGravacao());
    } catch (e) {
      gravador = null;
      local.erro = FM.gemini.mensagemAmigavel(e);
      render();
      return;
    }
    local.gravando = true;
    local.segundos = 0;
    render();
    timerRelogio = setInterval(() => {
      local.segundos = Math.floor(gravador ? gravador.segundosGravados() : 0);
      const no = document.getElementById("relogio-gravacao");
      if (no) no.textContent = formatarTempo(local.segundos);
    }, 250);
  }

  async function pararGravacao() {
    if (!gravador || !local.gravando) return;
    clearInterval(timerRelogio);
    local.gravando = false;
    local.transcrevendo = true;
    render();
    try {
      const gravacao = await gravador.parar();
      gravador = null;
      if (gravacao.segundos < FM.config.audio.minSegundos) {
        throw new ErroFitMind("sem_fala", "A gravação ficou muito curta. Segure um pouco mais e fale a pergunta inteira.");
      }
      await transcrever(gravacao.blob, gravacao.blob.type);
    } catch (e) {
      gravador = null;
      local.erro = FM.gemini.mensagemAmigavel(e);
      FM.memoria.registrarHistorico({ servico: "audio", titulo: "Transcrição de voz", resumo: local.erro, status: "erro" });
    } finally {
      local.transcrevendo = false;
      render();
    }
  }

  function cancelarGravacao() {
    clearInterval(timerRelogio);
    if (gravador) gravador.cancelar();
    gravador = null;
    local.gravando = false;
    render();
  }

  // manda o audio para a ia e guarda o texto para o usuario conferir
  async function transcrever(blob, mime) {
    const r = await FM.servicoAudio.transcrever(FM.chaveApi, blob, mime, (ev) => {
      local.etapa = FM.ui.textoProgresso(ev);
      const no = document.getElementById("etapa-voz");
      if (no) no.textContent = local.etapa;
    });
    local.transcricao = r.texto;
    FM.memoria.registrarHistorico({
      servico: "audio",
      titulo: "Transcrição de voz",
      resumo: r.texto.slice(0, 80),
      modelo: r.meta.modelo,
      usouReserva: r.meta.usouReserva,
      uso: r.meta.uso,
    });
  }

  async function escolherArquivoAudio(evento) {
    const arquivo = evento.target.files && evento.target.files[0];
    evento.target.value = "";
    if (!arquivo) return;
    local.erro = "";
    const faltando = FM.controles.garantirPronto();
    if (faltando) {
      local.erro = faltando;
      render();
      return;
    }
    local.transcrevendo = true;
    render();
    try {
      FM.servicoAudio.validarArquivo(arquivo);
      await transcrever(arquivo, FM.servicoAudio.mimeDoArquivo(arquivo));
    } catch (e) {
      local.erro = FM.gemini.mensagemAmigavel(e);
      FM.memoria.registrarHistorico({ servico: "audio", titulo: "Transcrição de áudio", resumo: local.erro, status: "erro" });
    } finally {
      local.transcrevendo = false;
      render();
    }
  }

  /* ------------------------------------------------------------ desenho da tela */

  function rolarParaOFim() {
    requestAnimationFrame(() => {
      const log = document.getElementById("chat-log");
      if (log) log.scrollTop = log.scrollHeight;
      const fim = document.getElementById("chat-fim");
      if (fim && fim.scrollIntoView) fim.scrollIntoView({ block: "nearest" });
    });
  }

  function hora(iso) {
    return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  }

  function mensagem(m) {
    if (m.papel === "sistema") {
      return h("div", { class: "msg sistema" }, alerta("aviso", m.texto, { titulo: "Mensagem não enviada: " + m.titulo }));
    }
    if (m.papel === "analise") {
      return h("div", { class: "msg analise" }, FM.resultadoVisao.blocoResultado({ modo: m.modo, dados: m.dados, meta: { modelo: m.modelo } }));
    }
    if (m.papel === "user") {
      const origem = m.origem === "voz" ? icone("mic", 12) : m.origem === "visao" ? icone("camera", 12) : null;
      const previa = m.id ? previas.get(m.id) : null;
      return h("div", { class: "msg usuario" },
        h("div", { class: "balao" },
          m.foto ? (previa ? h("img", { class: "foto-msg", src: previa, alt: "Foto enviada" }) : h("span", { class: "msg-meta", texto: "Foto enviada (não fica guardada)" })) : null,
          h("p", { texto: m.texto }),
          h("span", { class: "msg-meta" }, origem, " " + hora(m.hora))));
    }
    return h("div", { class: "msg coach" },
      h("div", { class: "balao" },
        h("p", { texto: m.texto }),
        h("div", { class: "msg-meta" },
          seloIA("texto", m.modelo),
          FM.voz.suportada() ? FM.ui.botaoOuvir(m.texto) : null,
          h("span", { texto: hora(m.hora) })
        )
      )
    );
  }

  function painelTranscricao() {
    return h("div", { class: "cartao pilha transcricao", role: "region", "aria-label": "Conferir transcrição" },
      h("div", { class: "linha-entre" }, h("strong", { texto: "Confira o que a IA entendeu" }), seloIA("audio")),
      h("textarea", {
        id: "texto-transcricao", rows: 3, value: local.transcricao, maxlength: String(FM.config.coach.maxCaracteres),
        "aria-label": "Texto transcrito, você pode editar",
        onInput: (ev) => { local.transcricao = ev.target.value; },
      }),
      h("p", { class: "nota", texto: FM.etica.textos.transcricao }),
      h("div", { class: "linha-botoes" },
        h("button", { type: "button", class: "botao primario", id: "btn-enviar-transcricao", onClick: () => perguntar(local.transcricao, "voz") }, icone("enviar"), "Enviar ao Coach"),
        h("button", { type: "button", class: "botao fantasma", onClick: () => { local.transcricao = null; render(); } }, "Descartar")
      )
    );
  }

  function botaoMicrofone() {
    if (local.gravando) {
      return h("button", { type: "button", class: "botao gravando", id: "btn-parar", "aria-label": "Parar gravação e transcrever", onClick: pararGravacao },
        icone("parar"), h("span", { id: "relogio-gravacao", texto: formatarTempo(local.segundos) }));
    }
    return h("button", {
      type: "button", class: "botao secundario icone-botao", id: "btn-microfone", "aria-label": "Gravar pergunta por voz",
      title: "Gravar pergunta por voz", disabled: local.transcrevendo || local.pensando, onClick: iniciarGravacao,
    }, icone("mic"));
  }

  function render() {
    if (!raiz) return;
    limpar(raiz);

    const chat = FM.estado.chat;
    const entradaFoto = h("input", { type: "file", id: "arquivo-foto", class: "escondido", accept: FM.config.imagem.tiposAceitos.join(","), onChange: escolherFoto });
    const entradaAudio = h("input", { type: "file", id: "arquivo-audio", class: "escondido", accept: "audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac,.aac", onChange: escolherArquivoAudio });

    const log = h("div", { class: "chat", id: "chat-log", role: "log", "aria-live": "polite", "aria-label": "Conversa com o coach" },
      chat.length === 0
        ? h("div", { class: "cartao pilha" },
            h("p", { class: "nota grande", texto: "Pergunte sobre execução, troca de exercício, cansaço, rotina ou alimentação. O coach já conhece seu plano e seu progresso. Você pode escrever, falar ou anexar a foto de um prato ou de um aparelho." }),
            h("div", { class: "chips" }, SUGESTOES.map((s) => h("button", { type: "button", class: "chip botao-chip", onClick: () => perguntar(s, "texto"), disabled: local.pensando, texto: s })))
          )
        : null,
      chat.map(mensagem),
      local.pensando ? h("div", { class: "msg coach" }, h("div", { class: "balao pensando" }, spinner(), h("span", { id: "etapa-coach", class: "nota", texto: local.etapa }))) : null,
      h("div", { id: "chat-fim" })
    );

    const campo = h("input", {
      type: "text", id: "campo-coach", autocomplete: "off", placeholder: local.gravando ? "Gravando…" : local.foto ? "Pergunte sobre a foto (opcional)…" : "Escreva sua dúvida…",
      maxlength: String(FM.config.coach.maxCaracteres), value: local.rascunho, "aria-label": "Sua pergunta ao coach",
      disabled: local.gravando,
      onInput: (ev) => { local.rascunho = ev.target.value; },
    });

    const compositor = h("form", {
      class: "compositor",
      onSubmit: (ev) => { ev.preventDefault(); perguntar(local.rascunho, "texto"); },
    },
      campo,
      h("button", {
        type: "button", class: "botao secundario icone-botao", id: "btn-foto", "aria-label": "Anexar foto", title: "Anexar foto (prato ou equipamento)",
        disabled: local.gravando || local.pensando, onClick: () => entradaFoto.click(),
      }, icone("camera")),
      botaoMicrofone(),
      h("button", {
        type: "button", class: "botao secundario icone-botao", id: "btn-arquivo-audio", "aria-label": "Enviar arquivo de áudio", title: "Enviar arquivo de áudio",
        disabled: local.gravando || local.transcrevendo || local.pensando, onClick: () => entradaAudio.click(),
      }, icone("subir")),
      h("button", { type: "submit", class: "botao primario icone-botao", id: "btn-enviar-coach", "aria-label": "Enviar", disabled: local.pensando || local.gravando }, icone("enviar"))
    );

    raiz.appendChild(
      h("div", { class: "pilha-grande" },
        h("div", { class: "linha-entre" },
          h("div", {}, h("h2", { class: "titulo-tela", texto: "Coach" }), h("p", { class: "nota", texto: "Texto, voz e foto na mesma conversa" })),
          h("div", { class: "linha-botoes" },
            chat.length ? h("button", { type: "button", class: "botao fantasma pequeno", id: "btn-limpar-chat", onClick: () => { FM.estado.chat = []; previas.clear(); local.foto = null; FM.memoria.salvar(); FM.voz.parar(); render(); } }, icone("lixeira", 14), "Limpar conversa") : null
          )
        ),
        h("details", { class: "escopo", id: "escopo-coach" },
          h("summary", { texto: "O que o Coach faz e o que não faz" }),
          h("div", { class: "escopo-corpo" },
            h("div", {}, h("span", { class: "rotulo", texto: "Faz" }), h("ul", { class: "lista-simples" }, FM.etica.escopo.faz.map((t) => h("li", { texto: t })))),
            h("div", {}, h("span", { class: "rotulo", texto: "Não faz (e recusa)" }), h("ul", { class: "lista-simples" }, FM.etica.escopo.naoFaz.map((t) => h("li", { texto: t }))))
          )
        ),
        local.gravando ? alerta("info", "Gravando… fale sua pergunta e toque em parar (máximo " + FM.config.audio.maxSegundos + " s). O áudio é enviado ao Google só para transcrição e não fica guardado.") : null,
        local.transcrevendo
          ? h("div", { class: "alerta info", role: "status" }, spinner(), h("span", { id: "etapa-voz", texto: local.etapa || "Transcrevendo o áudio…" }))
          : null,
        local.transcricao !== null ? painelTranscricao() : null,
        log,
        entradaAudio,
        entradaFoto,
        painelFoto(),
        local.erro ? alerta("erro", local.erro) : null,
        compositor,
        h("p", { class: "nota", texto: "As respostas são geradas por IA e podem conter erros. Dor, tontura ou mal-estar: pare e procure um profissional de saúde." })
      )
    );

    if (local.transcricao !== null) {
      const ta = document.getElementById("texto-transcricao");
      if (ta && !local.pensando) ta.focus();
    }
  }

  // apaga tudo que a tela guarda na memoria (usado em "limpar meus dados")
  function reiniciar() {
    cancelarGravacao();
    previas.clear();
    Object.assign(local, { pensando: false, etapa: "", erro: "", rascunho: "", gravando: false, segundos: 0, transcrevendo: false, transcricao: null, foto: null });
    render();
  }

  FM.telaCoach = { montar, render, perguntar, montarContexto, cancelarGravacao, reiniciar };
})((globalThis.FitMind = globalThis.FitMind || {}));
