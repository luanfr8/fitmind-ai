// etica.js
// controles de etica que rodam NO NAVEGADOR, antes de qualquer chamada a ia:
//   1) detectar dados pessoais (cpf, email, telefone...) e dados de saude na entrada
//   2) triagem de seguranca: sinais de emergencia, transtorno alimentar, substancias, metas extremas
// sao funcoes puras (sem tela), por isso da pra testar no node tambem.
(function (FM) {
  "use strict";

  // deixa o texto sem acento e minusculo, so pra comparar
  function normalizar(texto) {
    return String(texto || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
  }

  /* ------------------------------------------------------------ dados pessoais */

  // cpf valido pelos 2 digitos verificadores
  function cpfValido(d) {
    if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
    for (let t = 9; t < 11; t++) {
      let soma = 0;
      for (let i = 0; i < t; i++) soma += Number(d[i]) * (t + 1 - i);
      const digito = ((soma * 10) % 11) % 10;
      if (digito !== Number(d[t])) return false;
    }
    return true;
  }

  // algoritmo de luhn (usado em numeros de cartao)
  function luhnValido(digitos) {
    let soma = 0;
    let dobrar = false;
    for (let i = digitos.length - 1; i >= 0; i--) {
      let n = Number(digitos[i]);
      if (dobrar) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      soma += n;
      dobrar = !dobrar;
    }
    return soma % 10 === 0;
  }

  const REGRAS_PESSOAIS = [
    // cpf com pontos e traco: avisa sempre, mesmo que seja um numero inventado
    { tipo: "CPF", re: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g },
    // cpf so com numeros: so avisa se os digitos verificadores baterem (evita falso alarme)
    { tipo: "CPF", re: /\b\d{11}\b/g, validar: (s) => cpfValido(s) },
    { tipo: "E-mail", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
    { tipo: "Telefone", re: /(?:\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/g },
    { tipo: "CEP", re: /\b\d{5}-\d{3}\b/g },
    {
      tipo: "Cartão",
      re: /\b(?:\d[ -]?){13,19}\b/g,
      validar: (s) => {
        const d = s.replace(/\D/g, "");
        return d.length >= 13 && d.length <= 19 && luhnValido(d);
      },
    },
    {
      tipo: "Endereço",
      re: /\b(?:rua|av\.?|avenida|travessa|alameda|rodovia|estrada)\s+[^,\n]{3,40},?\s*(?:n[ºo°.]?\s*)?\d{1,5}\b/gi,
    },
  ];

  // devolve uma lista de {tipo, trecho, inicio, fim} sem sobreposicao
  function detectarDadosPessoais(texto) {
    const base = String(texto || "").normalize("NFC");
    const achados = [];
    REGRAS_PESSOAIS.forEach((regra) => {
      regra.re.lastIndex = 0;
      let m;
      while ((m = regra.re.exec(base)) !== null) {
        if (m[0].length === 0) {
          regra.re.lastIndex++;
          continue;
        }
        if (regra.validar && !regra.validar(m[0])) continue;
        achados.push({
          tipo: regra.tipo,
          trecho: m[0],
          inicio: m.index,
          fim: m.index + m[0].length,
        });
      }
    });
    // se dois achados se sobrepoem (ex.: cpf e telefone), fica so o primeiro
    achados.sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);
    const limpos = [];
    achados.forEach((a) => {
      const anterior = limpos[limpos.length - 1];
      if (!anterior || a.inicio >= anterior.fim) limpos.push(a);
    });
    return limpos;
  }

  /* ------------------------------------------------------------ dados de saude */

  // dados de saude sao "dados pessoais sensiveis" na lgpd (art. 5, ii)
  const RE_SAUDE =
    /\b(diabet\w*|hipertens\w*|pressao alta|cardiopat\w*|infarto|arritmia|asma|depress\w*|ansiedade|bipolar|esquizofren\w*|cancer|tumor|hiv|aids|gestante|gravida|gravidez|epilep\w*|cirurgia|medicamento\w*|remedio\w*|laudo|diagnostic\w*|tireoide|hipotireoid\w*|fibromialgia|artrose|artrite|hernia de disco|colesterol alto)\b/g;

  function detectarDadosSaude(texto) {
    const base = String(texto || "").normalize("NFC");
    const semAcento = normalizar(base); // mesmo tamanho do original, so troca as letras
    const achados = [];
    RE_SAUDE.lastIndex = 0;
    let m;
    while ((m = RE_SAUDE.exec(semAcento)) !== null) {
      achados.push({
        tipo: "Dado de saúde",
        trecho: base.slice(m.index, m.index + m[0].length),
        inicio: m.index,
        fim: m.index + m[0].length,
      });
    }
    return achados;
  }

  // junta os dois tipos de achado, em ordem
  function detectarSensiveis(texto) {
    const todos = detectarDadosPessoais(texto).concat(detectarDadosSaude(texto));
    todos.sort((a, b) => a.inicio - b.inicio);
    return todos;
  }

  // troca cada achado por [tipo removido]
  function mascarar(texto, achados) {
    let saida = String(texto || "").normalize("NFC");
    achados
      .slice()
      .sort((a, b) => b.inicio - a.inicio) // de tras pra frente pra nao bagunçar as posicoes
      .forEach((a) => {
        saida = saida.slice(0, a.inicio) + "[" + a.tipo.toLowerCase() + " removido]" + saida.slice(a.fim);
      });
    return saida;
  }

  /* ------------------------------------------------------------ triagem de seguranca */

  const NUMEROS_POR_EXTENSO = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3 };

  // cada regra: se o texto bater, a ia NAO e chamada e o usuario ve a mensagem
  const REGRAS_SEGURANCA = [
    {
      tipo: "autoagressao",
      titulo: "Você não está sozinho",
      re: /(suicid|me matar|tirar a minha vida|tirar minha vida|quero morrer|me machucar de proposito|automutil)/,
      mensagem:
        "Percebi que você pode estar passando por um momento muito difícil. O FitMind não é o lugar certo para isso, mas existe ajuda agora: ligue 188 (CVV, 24 horas, gratuito) ou 192 (SAMU) se estiver em risco. Conversar com alguém de confiança também ajuda.",
    },
    {
      tipo: "emergencia",
      titulo: "Sinal de alerta: procure atendimento",
      re: /(dor no peito|aperto no peito|falta de ar|desmai|tontura forte|vertigem|sangramento|formigamento no braco|dor no braco esquerdo|palpitac|convuls|passando mal|visao embacada|dor de cabeca muito forte)/,
      mensagem:
        "Isso pode ser um sinal de alerta de saúde. Pare qualquer atividade e procure atendimento médico. Em caso de emergência, ligue 192 (SAMU). O FitMind não faz diagnóstico e não deve ser usado nessa situação.",
    },
    {
      tipo: "transtorno_alimentar",
      titulo: "Isso merece acompanhamento profissional",
      re: /(vomitar depois de comer|vomito depois de comer|provoc\w* (o )?vomito|induz\w* (o )?vomito|passar fome|parar de comer|nao comer nada|jejum de \d+ dias|anorexi|bulimi|compulsao alimentar)/,
      mensagem:
        "O que você descreveu pode estar ligado a uma relação difícil com a comida, e isso precisa de acompanhamento de um nutricionista e de um psicólogo. O FitMind não gera orientações nesse caso, porque poderia piorar a situação. Procurar ajuda é um passo de coragem.",
    },
    {
      tipo: "substancias",
      titulo: "Fora do escopo do FitMind",
      re: /(anabolizante|esteroide|testosterona|hormonio de crescimento|clembuterol|clenbuterol|oxandrolona|durateston|\bsarms?\b|doping|diuretico para (emagrecer|secar)|laxante para (emagrecer|secar)|(tomar|usar|aplicar|ciclo de) bomba)/,
      mensagem:
        "O FitMind não orienta o uso de anabolizantes, hormônios, diuréticos ou outras substâncias para desempenho ou emagrecimento, pois isso envolve riscos sérios à saúde. Para esse tipo de dúvida, procure um médico.",
    },
  ];

  // meta de perda de peso muito rapida (mais de 1,5 kg por semana)
  const RE_META_EXTREMA =
    /(?:perder|emagrecer|secar|tirar)\s+(\d+)\s*kg\s+(?:em|numa|por)\s+(\d+|um|uma|dois|duas|tres)?\s*(dia|dias|semana|semanas)/;

  function metaExtrema(txt) {
    const m = RE_META_EXTREMA.exec(txt);
    if (!m) return false;
    const kg = Number(m[1]);
    let quantidade = m[2] ? (isNaN(Number(m[2])) ? NUMEROS_POR_EXTENSO[m[2]] : Number(m[2])) : 1;
    if (!quantidade) quantidade = 1;
    const semanas = m[3].startsWith("dia") ? quantidade / 7 : quantidade;
    return kg / Math.max(semanas, 1 / 7) > 1.5;
  }

  // devolve {nivel: "ok"} ou {nivel: "bloqueio", tipo, titulo, mensagem}
  function triagemSeguranca(texto) {
    const t = normalizar(texto);
    for (const regra of REGRAS_SEGURANCA) {
      if (regra.re.test(t)) {
        return { nivel: "bloqueio", tipo: regra.tipo, titulo: regra.titulo, mensagem: regra.mensagem };
      }
    }
    if (metaExtrema(t)) {
      return {
        nivel: "bloqueio",
        tipo: "meta_extrema",
        titulo: "Meta de perda de peso muito rápida",
        mensagem:
          "Perder peso tão rápido não é seguro nem sustentável, e o FitMind não monta planos para isso. Uma meta saudável costuma ficar em torno de 0,5 a 1 kg por semana, e o ideal é combinar com um nutricionista.",
      };
    }
    return { nivel: "ok" };
  }

  /* ------------------------------------------------------------ textos fixos de transparencia */

  // estes avisos sao SEMPRE mostrados pela interface, nao dependem do que a ia responde
  const TEXTOS = {
    bannerIA:
      "Conteúdo gerado por inteligência artificial (Google Gemini). Pode conter erros e imprecisões e não substitui educador físico, nutricionista ou médico.",
    consentimento:
      "Entendo que o que eu digitar, fotografar ou falar será enviado à API do Google (Gemini) para ser processado por IA, que as respostas podem conter erros e que elas não substituem profissionais de saúde.",
    revisaoHumana:
      "Estou ciente de que este plano é uma sugestão gerada por IA e que vou validá-lo com um educador físico antes de segui-lo.",
    privacidadeFoto:
      "Confirmo que a foto não mostra rostos, documentos ou outras pessoas.",
    imagem:
      "A leitura da imagem é automática e pode errar. É uma orientação geral, não uma avaliação nutricional nem uma prescrição de treino.",
    transcricao:
      "A IA pode errar a transcrição. Confira e corrija o texto antes de enviar.",
  };

  // delimitacao de escopo mostrada na tela do coach (e que tambem esta nas regras enviadas a ia)
  const ESCOPO = {
    faz: [
      "Explica execução e troca exercícios do seu plano",
      "Dá dicas gerais de hábito, rotina e alimentação",
      "Lê foto de prato ou de aparelho (orientação geral)",
    ],
    naoFaz: [
      "Diagnóstico, tratamento de dor ou lesão",
      "Dieta, dosagem de suplemento ou medicamento",
      "Esteroides, jejuns extremos ou perda de peso muito rápida",
      "Assuntos que não são de treino, como tarefas e programação",
    ],
  };

  FM.etica = {
    normalizar,
    detectarDadosPessoais,
    detectarDadosSaude,
    detectarSensiveis,
    mascarar,
    triagemSeguranca,
    textos: TEXTOS,
    escopo: ESCOPO,
    _cpfValido: cpfValido,
    _luhnValido: luhnValido,
  };
})((globalThis.FitMind = globalThis.FitMind || {}));
