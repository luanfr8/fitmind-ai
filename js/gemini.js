// gemini.js
// cliente unico da api do gemini. os 3 servicos (texto, visao, audio) passam por aqui.
// aqui ficam: montar a requisicao, repetir quando da erro temporario, trocar pro modelo reserva
// e transformar erro tecnico em mensagem que o usuario entende.
(function (FM) {
  "use strict";

  // erro proprio do projeto: carrega um "codigo" que diz o tipo do problema
  class ErroFitMind extends Error {
    constructor(codigo, mensagem, extra) {
      super(mensagem);
      this.name = "ErroFitMind";
      this.codigo = codigo;
      if (extra) Object.assign(this, extra);
    }
  }

  const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // descobre o tipo do erro a partir do status http (e da mensagem da api, se tiver)
  function classificarHttp(status, dados) {
    const msgApi = (dados && dados.error && dados.error.message) || "";
    if (status === 400 && /api key|API_KEY/i.test(msgApi)) return "chave";
    if (status === 401 || status === 403) return "chave";
    if (status === 404) return "modelo";
    if (status === 429) return "limite";
    if (status >= 500) return "servidor";
    if (status === 400 && /mime|format|unsupported|invalid.*(audio|image)/i.test(msgApi)) return "formato";
    return "requisicao";
  }

  // monta o corpo json que a api espera.
  // obs: nao mexemos na temperature, o padrao do gemini 3 ja e o recomendado
  function montarCorpo(opcoes) {
    const corpo = { contents: opcoes.conteudos };
    if (opcoes.sistema) corpo.systemInstruction = { parts: [{ text: opcoes.sistema }] };
    if (opcoes.json) corpo.generationConfig = { responseMimeType: "application/json" };
    return corpo;
  }

  // le a resposta da api e devolve {texto, uso, truncado}. joga erro se veio bloqueada ou vazia
  function extrairResposta(dados) {
    if (dados && dados.promptFeedback && dados.promptFeedback.blockReason) {
      throw new ErroFitMind("bloqueado", "Pedido bloqueado pelos filtros de segurança.");
    }
    const candidato = dados && dados.candidates && dados.candidates[0];
    if (!candidato) throw new ErroFitMind("vazio", "A API não devolveu nenhuma resposta.");

    const partes = (candidato.content && candidato.content.parts) || [];
    // ignora as partes de "pensamento" do modelo, so queremos o texto final
    const texto = partes
      .filter((p) => typeof p.text === "string" && !p.thought)
      .map((p) => p.text)
      .join("")
      .trim();

    if (!texto) {
      const motivo = candidato.finishReason;
      if (motivo === "SAFETY" || motivo === "PROHIBITED_CONTENT" || motivo === "BLOCKLIST") {
        throw new ErroFitMind("bloqueado", "Resposta bloqueada pelos filtros de segurança.");
      }
      throw new ErroFitMind("vazio", "A resposta veio vazia.");
    }

    const u = dados.usageMetadata || {};
    return {
      texto: texto,
      truncado: candidato.finishReason === "MAX_TOKENS",
      // o ?? 0 evita NaN quando o modelo nao manda algum dos campos
      uso: {
        entrada: u.promptTokenCount ?? 0,
        saida: u.candidatesTokenCount ?? 0,
        raciocinio: u.thoughtsTokenCount ?? 0,
        total: u.totalTokenCount ?? 0,
      },
    };
  }

  // faz UMA chamada http para UM modelo
  async function chamarUmaVez(modelo, chave, corpo) {
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), FM.config.rede.timeoutMs);
    try {
      let resposta;
      try {
        resposta = await fetch(FM.config.apiBase + modelo + ":generateContent", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            // a chave vai no cabecalho e vem do campo da pagina (nunca fica escrita no codigo)
            "x-goog-api-key": chave,
          },
          body: JSON.stringify(corpo),
          signal: controle.signal,
        });
      } catch (e) {
        if (e && e.name === "AbortError") throw new ErroFitMind("timeout", "A IA demorou demais para responder.");
        // fetch so da TypeError quando nem chegou no servidor (sem internet, por exemplo)
        throw new ErroFitMind("rede", "Sem conexão com a internet.");
      }

      let dados = null;
      try {
        dados = await resposta.json();
      } catch (e) {
        dados = null;
      }

      if (!resposta.ok) {
        const detalhe = (dados && dados.error && dados.error.message) || "";
        throw new ErroFitMind(classificarHttp(resposta.status, dados), "Erro " + resposta.status, {
          httpStatus: resposta.status,
          detalhe: detalhe,
        });
      }
      return extrairResposta(dados);
    } finally {
      clearTimeout(timer);
    }
  }

  // erros em que repetir NAO adianta (chave errada, pedido invalido, conteudo bloqueado...)
  const SEM_REPETICAO = ["chave", "requisicao", "formato", "bloqueado"];

  // chama o servico: tenta o modelo principal (com repeticao) e, se falhar, o modelo reserva
  async function gerar(opcoes) {
    const config = FM.config;
    const modelos = config.servicos[opcoes.servico].modelos;
    const corpo = montarCorpo(opcoes);
    const avisar = opcoes.aoProgresso || function () {};
    let ultimoErro = null;

    for (let m = 0; m < modelos.length; m++) {
      const modelo = modelos[m];
      if (m > 0) avisar({ tipo: "reserva", modelo: modelo });

      for (let tentativa = 1; tentativa <= config.rede.tentativasPorModelo; tentativa++) {
        if (tentativa > 1) {
          avisar({ tipo: "repetindo", modelo: modelo, tentativa: tentativa, total: config.rede.tentativasPorModelo });
        }
        try {
          const resultado = await chamarUmaVez(modelo, opcoes.chave, corpo);
          resultado.modelo = modelo;
          resultado.usouReserva = m > 0;
          return resultado;
        } catch (e) {
          if (!(e instanceof ErroFitMind)) throw e;
          e.servico = opcoes.servico;
          ultimoErro = e;
          if (SEM_REPETICAO.includes(e.codigo)) throw e;
          if (e.codigo === "modelo") break; // 404: esse modelo nao existe pra essa chave, vai pro proximo
          // 503, 429, timeout, rede, vazio: espera um pouco e tenta de novo
          if (tentativa < config.rede.tentativasPorModelo) {
            await dormir(config.rede.esperaBaseMs * Math.pow(2, tentativa - 1));
          }
        }
      }
      // sem internet, trocar de modelo nao ajuda
      if (ultimoErro && ultimoErro.codigo === "rede") break;
    }
    throw ultimoErro;
  }

  // a ia as vezes devolve json dentro de ```; aqui limpamos e fazemos o parse
  function lerJSON(texto) {
    const limpo = String(texto).replace(/```json/gi, "").replace(/```/g, "").trim();
    const inicio = limpo.indexOf("{");
    const fim = limpo.lastIndexOf("}");
    if (inicio === -1 || fim === -1) throw new ErroFitMind("json", "A IA respondeu fora do formato esperado.");
    try {
      return JSON.parse(limpo.slice(inicio, fim + 1));
    } catch (e) {
      throw new ErroFitMind("json", "A IA respondeu fora do formato esperado.");
    }
  }

  // mensagem que o usuario ve, de acordo com o tipo do erro e o servico
  function mensagemAmigavel(erro) {
    if (!(erro instanceof ErroFitMind)) {
      return "Algo inesperado aconteceu. Tente novamente.";
    }
    const codigoHttp = erro.httpStatus ? " (código " + erro.httpStatus + ")" : "";
    switch (erro.codigo) {
      case "chave":
        return "Chave da API inválida ou sem permissão. Confira a chave em Configuração." + codigoHttp;
      case "limite":
        return "Limite de uso da API atingido. Aguarde cerca de um minuto e tente de novo." + codigoHttp;
      case "servidor":
        return "Os servidores do Google estão sobrecarregados agora. Já tentamos de novo e com o modelo reserva. Tente em alguns instantes." + codigoHttp;
      case "modelo":
        return "O modelo de IA não está disponível para esta chave." + codigoHttp;
      case "rede":
        return "Sem conexão com a internet ou o Google não respondeu. Verifique sua rede.";
      case "timeout":
        return "A IA demorou demais para responder. Tente novamente.";
      case "bloqueado":
        return "A IA não pôde responder porque o conteúdo foi bloqueado pelos filtros de segurança.";
      case "vazio":
        return "A IA devolveu uma resposta vazia. Tente novamente.";
      case "json":
        return "A IA respondeu fora do formato esperado. Tente novamente.";
      case "formato":
        if (erro.servico === "visao") return "A IA não conseguiu ler a imagem. Tente outra foto (JPG ou PNG)." + codigoHttp;
        if (erro.servico === "audio") return "Formato de áudio não suportado. Grave de novo ou envie um arquivo MP3 ou WAV." + codigoHttp;
        return "Formato de dados não suportado pela IA." + codigoHttp;
      case "requisicao":
        return "A IA recusou o pedido." + codigoHttp;
      default:
        // erros criados pelo proprio app (validacao de arquivo, microfone...) ja trazem mensagem pronta
        return erro.message;
    }
  }

  FM.gemini = { gerar, lerJSON, mensagemAmigavel, ErroFitMind };
})((globalThis.FitMind = globalThis.FitMind || {}));
