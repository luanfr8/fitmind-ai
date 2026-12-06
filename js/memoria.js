// memoria.js
// estado do app + historico da sessao + salvamento no navegador.
// regras de privacidade:
//   - a CHAVE da api fica so na memoria da pagina (ou no sessionStorage, se o usuario pedir)
//   - por padrao tudo e guardado no sessionStorage (some quando fecha a aba)
//   - so vai pro localStorage se o usuario marcar "guardar neste dispositivo"
//   - fotos e audios NUNCA sao guardados, so o texto dos resultados
(function (FM) {
  "use strict";

  const CHAVE_DADOS = "fitmind:v3";
  const CHAVE_PERSISTIR = "fitmind:persistir";
  const CHAVE_API = "fitmind:chave";
  const MAX_HISTORICO = 100;

  function perfilVazio() {
    return {
      nome: "",
      idade: "",
      peso: "",
      altura: "",
      objetivo: "hipertrofia",
      nivel: "iniciante",
      dias: 3,
      local: "academia",
      restricoes: "",
    };
  }

  function estadoVazio() {
    return {
      perfil: perfilVazio(),
      registro: null, // plano atual: {id, criadoEm, perfil, plano, nutricao, execucoes}
      checkins: [], // datas (aaaa-mm-dd) dos treinos registrados
      chat: [], // [{papel: "user" | "model" | "sistema", texto, origem, hora}]
      analises: [], // resultados da visao (so texto)
      historico: [], // uma linha para cada chamada de ia
      consentimento: false,
    };
  }

  FM.estado = estadoVazio();
  FM.chaveApi = ""; // so em memoria

  /* ------------------------------------------------------------ acesso seguro ao storage */

  // storage pode falhar (modo privado, bloqueado...). por isso tudo vai dentro de try/catch
  function ler(storage, chave) {
    try {
      return storage.getItem(chave);
    } catch (e) {
      return null;
    }
  }
  function gravar(storage, chave, valor) {
    try {
      storage.setItem(chave, valor);
      return true;
    } catch (e) {
      return false;
    }
  }
  function apagar(storage, chave) {
    try {
      storage.removeItem(chave);
    } catch (e) {
      /* sem problema */
    }
  }

  function persistirNoDispositivo() {
    return ler(localStorage, CHAVE_PERSISTIR) === "1";
  }

  /* ------------------------------------------------------------ salvar e carregar */

  let timerSalvar = null;

  // salva o estado (com um pequeno atraso para juntar varias mudancas seguidas)
  function salvar() {
    clearTimeout(timerSalvar);
    timerSalvar = setTimeout(salvarAgora, 250);
  }

  function salvarAgora() {
    const json = JSON.stringify(FM.estado);
    gravar(sessionStorage, CHAVE_DADOS, json);
    if (persistirNoDispositivo()) gravar(localStorage, CHAVE_DADOS, json);
  }

  // carrega o que foi salvo antes. devolve true se achou algo
  function carregar() {
    const bruto = (persistirNoDispositivo() && ler(localStorage, CHAVE_DADOS)) || ler(sessionStorage, CHAVE_DADOS);
    if (bruto) {
      try {
        const salvo = JSON.parse(bruto);
        // mistura com o estado vazio, assim campos novos nunca ficam faltando
        FM.estado = Object.assign(estadoVazio(), salvo);
        FM.estado.perfil = Object.assign(perfilVazio(), salvo.perfil || {});
      } catch (e) {
        FM.estado = estadoVazio();
      }
    }
    const chaveSalva = ler(sessionStorage, CHAVE_API);
    if (chaveSalva) FM.chaveApi = chaveSalva;
    return !!bruto;
  }

  function definirPersistencia(ligada) {
    if (ligada) {
      gravar(localStorage, CHAVE_PERSISTIR, "1");
      salvarAgora();
    } else {
      apagar(localStorage, CHAVE_PERSISTIR);
      apagar(localStorage, CHAVE_DADOS);
    }
  }

  // a chave so e guardada (na aba) se o usuario pedir
  function definirChave(chave, lembrarNaAba) {
    FM.chaveApi = chave;
    if (lembrarNaAba && chave) gravar(sessionStorage, CHAVE_API, chave);
    else apagar(sessionStorage, CHAVE_API);
  }

  // apaga tudo que o app guardou (botao "limpar meus dados")
  function limparTudo() {
    clearTimeout(timerSalvar);
    apagar(sessionStorage, CHAVE_DADOS);
    apagar(sessionStorage, CHAVE_API);
    apagar(localStorage, CHAVE_DADOS);
    apagar(localStorage, CHAVE_PERSISTIR);
    FM.estado = estadoVazio();
    FM.chaveApi = "";
  }

  /* ------------------------------------------------------------ historico da sessao */

  // guarda uma linha no historico. servico: "texto" | "visao" | "audio"
  function registrarHistorico(item) {
    FM.estado.historico.unshift({
      id: "h" + Date.now() + Math.random().toString(36).slice(2, 6),
      hora: new Date().toISOString(),
      servico: item.servico,
      titulo: item.titulo,
      resumo: item.resumo || "",
      modelo: item.modelo || "",
      usouReserva: !!item.usouReserva,
      uso: item.uso || null,
      status: item.status || "ok",
    });
    if (FM.estado.historico.length > MAX_HISTORICO) FM.estado.historico.length = MAX_HISTORICO;
    salvar();
    if (FM.telaHistorico && FM.telaHistorico.atualizar) FM.telaHistorico.atualizar();
  }

  FM.memoria = {
    salvar,
    salvarAgora,
    carregar,
    limparTudo,
    definirPersistencia,
    persistirNoDispositivo,
    definirChave,
    registrarHistorico,
    perfilVazio,
  };
})((globalThis.FitMind = globalThis.FitMind || {}));
