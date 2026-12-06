// config.js
// constantes do projeto. aqui NAO tem chave de api: a chave vem do campo da pagina.
(function (FM) {
  "use strict";

  FM.config = {
    // endereco base da api do gemini (o nome do modelo e colocado no final)
    apiBase: "https://generativelanguage.googleapis.com/v1beta/models/",

    // os 3 servicos de ia do produto. cada um tem uma lista de modelos:
    // o primeiro e o principal, os outros sao reserva (usados se o principal der 503 ou 404)
    servicos: {
      texto: {
        id: "texto",
        nome: "Geração de texto (LLM)",
        curto: "Texto",
        modelos: ["gemini-3.8-flash", "gemini-3.1-flash-lite"],
      },
      visao: {
        id: "visao",
        nome: "Visão computacional",
        curto: "Visão",
        modelos: ["gemini-3.8-flash", "gemini-3.1-flash-lite"],
      },
      audio: {
        id: "audio",
        nome: "Reconhecimento de fala",
        curto: "Voz",
        modelos: ["gemini-3.8-flash", "gemini-3.1-flash-lite"],
      },
    },

    // regras de repeticao quando a api da erro temporario (503, 429, timeout)
    rede: {
      tentativasPorModelo: 2,
      esperaBaseMs: 1500, // dobra a cada tentativa
      timeoutMs: 60000,
    },

    imagem: {
      tiposAceitos: ["image/jpeg", "image/png", "image/webp"],
      maxEntradaMB: 10,
      ladoMaximoPx: 1280, // a foto e redimensionada antes de ir pra api
      qualidadeJpeg: 0.85,
    },

    audio: {
      maxSegundos: 60,
      minSegundos: 1,
      maxArquivoMB: 8,
    },

    coach: {
      maxCaracteres: 600,
      mensagensNoContexto: 12,
    },

    objetivos: [
      { id: "emagrecimento", label: "Emagrecimento", nota: "Reduzir gordura" },
      { id: "hipertrofia", label: "Hipertrofia", nota: "Ganhar massa" },
      { id: "condicionamento", label: "Condicionamento", nota: "Fôlego e resistência" },
      { id: "saude", label: "Saúde geral", nota: "Bem-estar e rotina" },
    ],
    niveis: [
      { id: "iniciante", label: "Iniciante", nota: "Até 6 meses" },
      { id: "intermediario", label: "Intermediário", nota: "6 meses a 2 anos" },
      { id: "avancado", label: "Avançado", nota: "Mais de 2 anos" },
    ],
    locais: [
      { id: "academia", label: "Academia completa", nota: "Máquinas, barras e halteres" },
      { id: "casa_halteres", label: "Casa com halteres", nota: "Peso livre básico" },
      { id: "casa_livre", label: "Casa sem equipamento", nota: "Só peso do corpo" },
    ],
    patentes: [
      { nome: "Aquecendo", min: 0 },
      { nome: "Constante", min: 100 },
      { nome: "Focado", min: 250 },
      { nome: "Disciplinado", min: 500 },
      { nome: "Implacável", min: 900 },
      { nome: "Máquina", min: 1500 },
      { nome: "Elite", min: 2500 },
    ],
  };

  // procura o texto de exibicao de uma opcao pelo id
  FM.rotulo = function (lista, id) {
    const item = lista.find((i) => i.id === id);
    return item ? item.label : id;
  };
})((globalThis.FitMind = globalThis.FitMind || {}));
