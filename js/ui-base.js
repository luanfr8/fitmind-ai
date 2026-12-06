// ui-base.js
// ferramentas de interface usadas por todas as telas: criar elementos, icones, alertas, janela (modal), aviso rapido.
// regra do projeto: texto vindo da ia ou do usuario NUNCA entra via innerHTML (so textContent),
// assim nada que a ia ou o usuario escrever consegue injetar html na pagina.
(function (FM) {
  "use strict";

  // propriedades que precisam ser definidas direto no elemento (e nao como atributo)
  const DIRETAS = ["value", "checked", "disabled", "hidden", "selected", "open", "rows"];

  // h("div", {class: "x", onClick: fn}, "texto", outroElemento)  -> cria o elemento
  function h(tag, props, ...filhos) {
    const no = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach((k) => {
        const v = props[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "class") no.className = v;
        else if (k === "texto") no.textContent = v;
        else if (k.startsWith("on") && typeof v === "function") no.addEventListener(k.slice(2).toLowerCase(), v);
        else if (DIRETAS.includes(k)) no[k] = v;
        else no.setAttribute(k, v === true ? "" : v);
      });
    }
    adicionar(no, filhos);
    return no;
  }

  function adicionar(pai, filhos) {
    filhos.forEach((f) => {
      if (f === null || f === undefined || f === false) return;
      if (Array.isArray(f)) adicionar(pai, f);
      else if (f instanceof Node) pai.appendChild(f);
      else pai.appendChild(document.createTextNode(String(f)));
    });
  }

  function limpar(no) {
    while (no.firstChild) no.removeChild(no.firstChild);
  }

  /* ------------------------------------------------------------ icones (svg fixo, sem dados de usuario) */

  const ICONES = {
    plano: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    trofeu: '<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>',
    relogio: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>',
    parar: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    enviar: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>',
    escudo: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    chave: '<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
    baixar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    subir: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    refazer: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    ok: '<polyline points="20 6 9 17 4 12"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    alerta: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    lixeira: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 0V4a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v2"/>',
    raio: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    cadeado: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    fogo: '<path d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z"/>',
    prato: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>',
    halter: '<path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"/>',
  };

  function icone(nome, tamanho) {
    const span = document.createElement("span");
    span.className = "icone";
    span.setAttribute("aria-hidden", "true");
    const t = tamanho || 18;
    // conteudo vem das constantes acima (fixas), nao de dados do usuario
    span.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + t + '" height="' + t +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      (ICONES[nome] || "") + "</svg>";
    return span;
  }

  /* ------------------------------------------------------------ alertas e selos */

  // tipo: "erro" | "aviso" | "info" | "sucesso"
  function alerta(tipo, texto, opcoes) {
    const o = opcoes || {};
    const nomeIcone = tipo === "erro" || tipo === "aviso" ? "alerta" : tipo === "sucesso" ? "ok" : "info";
    return h(
      "div",
      { class: "alerta " + tipo, role: tipo === "erro" ? "alert" : "status" },
      icone(nomeIcone),
      h("div", { class: "alerta-texto" }, o.titulo ? h("strong", { texto: o.titulo }) : null, h("span", { texto: texto }), o.acao || null)
    );
  }

  // selo que acompanha todo resultado de ia ("gerado por IA")
  function seloIA(servico, modelo) {
    const nome = FM.config.servicos[servico] ? FM.config.servicos[servico].curto : "IA";
    return h("span", { class: "selo-ia", title: modelo ? "Modelo: " + modelo : "" }, icone("raio", 12), "Gerado por IA · Gemini " + nome.toLowerCase());
  }

  /* ------------------------------------------------------------ modal (janela) */

  // mostra uma janela e devolve uma promessa com o "valor" do botao clicado ("" se fechar com Esc)
  // botoes: [{texto, valor, estilo}]
  function modal(titulo, corpo, botoes) {
    const dlg = document.getElementById("modal");
    limpar(dlg);
    dlg.setAttribute("aria-labelledby", "modal-titulo");
    dlg.appendChild(h("h2", { id: "modal-titulo", texto: titulo }));
    dlg.appendChild(h("div", { class: "modal-corpo" }, corpo));
    dlg.appendChild(
      h(
        "div",
        { class: "modal-botoes" },
        (botoes || [{ texto: "Fechar", valor: "fechar", estilo: "primario" }]).map((b) =>
          h("button", { type: "button", class: "botao " + (b.estilo || "secundario"), texto: b.texto, onClick: () => dlg.close(b.valor) })
        )
      )
    );
    dlg.returnValue = "";
    return new Promise((resolve) => {
      dlg.addEventListener("close", () => resolve(dlg.returnValue), { once: true });
      dlg.showModal();
    });
  }

  /* ------------------------------------------------------------ aviso rapido */

  let timerToast = null;
  function toast(texto) {
    const no = document.getElementById("toast");
    no.textContent = texto;
    no.classList.add("visivel");
    clearTimeout(timerToast);
    timerToast = setTimeout(() => no.classList.remove("visivel"), 3200);
  }

  function spinner() {
    return h("span", { class: "spinner", "aria-hidden": "true" });
  }

  // texto de progresso das chamadas (repeticao, modelo reserva)
  function textoProgresso(ev) {
    if (ev.tipo === "repetindo") return `Servidor ocupado, tentando de novo (${ev.tentativa}/${ev.total})…`;
    if (ev.tipo === "reserva") return `Trocando para o modelo reserva (${ev.modelo})…`;
    return "";
  }

  // botao "Ouvir" que vira "Parar de ouvir" enquanto o navegador le o texto em voz alta
  function botaoOuvir(texto) {
    const b = h("button", { type: "button", class: "botao fantasma pequeno" });
    function atualizar() {
      const lendo = FM.voz.falando(texto);
      limpar(b);
      b.appendChild(icone(lendo ? "parar" : "volume", 14));
      b.appendChild(document.createTextNode(lendo ? "Parar de ouvir" : "Ouvir"));
      b.setAttribute("aria-label", lendo ? "Parar de ouvir" : "Ouvir em voz alta");
      b.setAttribute("aria-pressed", lendo ? "true" : "false");
    }
    b.addEventListener("click", () => {
      if (FM.voz.falando(texto)) FM.voz.parar();
      else FM.voz.falar(texto);
    });
    atualizar();
    const cancelar = FM.voz.aoMudar(() => {
      if (!b.isConnected) cancelar(); // botao antigo (tela redesenhada): para de escutar
      else atualizar();
    });
    return b;
  }

  FM.ui = { h, limpar, icone, alerta, seloIA, modal, toast, spinner, textoProgresso, botaoOuvir };
})((globalThis.FitMind = globalThis.FitMind || {}));
