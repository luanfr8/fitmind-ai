// tela-progresso.js
// pontos, sequencia, patentes e conquistas. isto NAO e inteligencia artificial:
// e logica deterministica (contas simples), igual ao sistema de pontuacao definido no IS Canvas.
(function (FM) {
  "use strict";

  const { h, limpar, icone } = FM.ui;

  let raiz = null;

  /* ------------------------------------------------------------ datas */

  // data local no formato aaaa-mm-dd
  function paraISO(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  const hojeISO = () => paraISO(new Date());

  // diferenca em dias entre duas datas aaaa-mm-dd
  function diffDias(a, b) {
    return Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
  }

  // segunda-feira da semana da data
  function inicioDaSemana(iso) {
    const d = new Date(iso + "T00:00:00");
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return paraISO(d);
  }

  /* ------------------------------------------------------------ pontuacao */

  // cada treino = 10 pontos; dias seguidos dao bonus (ate +10); semana com a meta cumprida = +25
  function calcular(checkins, meta) {
    const dias = Array.from(new Set(checkins)).sort();
    let xp = 0;
    let sequencia = 0;
    let melhorSequencia = 0;

    dias.forEach((dia, i) => {
      xp += 10;
      sequencia = i > 0 && diffDias(dias[i - 1], dia) === 1 ? sequencia + 1 : 1;
      melhorSequencia = Math.max(melhorSequencia, sequencia);
      xp += Math.min(sequencia - 1, 5) * 2;
    });

    const porSemana = {};
    dias.forEach((dia) => {
      const s = inicioDaSemana(dia);
      porSemana[s] = (porSemana[s] || 0) + 1;
    });
    const semanasCompletas = Object.values(porSemana).filter((n) => n >= meta).length;
    xp += semanasCompletas * 25;

    const ultimo = dias[dias.length - 1];
    const sequenciaAtual = ultimo && diffDias(ultimo, hojeISO()) <= 1 ? sequencia : 0;
    const semanaAtual = porSemana[inicioDaSemana(hojeISO())] || 0;

    const patentes = FM.config.patentes;
    let patente = patentes[0];
    let proxima = null;
    patentes.forEach((p, i) => {
      if (xp >= p.min) {
        patente = p;
        proxima = patentes[i + 1] || null;
      }
    });
    const faixa = proxima ? proxima.min - patente.min : 1;
    const pctNivel = proxima ? Math.min(100, Math.round(((xp - patente.min) / faixa) * 100)) : 100;

    return {
      xp, total: dias.length, sequenciaAtual, melhorSequencia, semanaAtual, semanasCompletas,
      patente, proxima, pctNivel, faltaProxima: proxima ? proxima.min - xp : 0,
    };
  }

  function conquistas(s, meta) {
    return [
      { nome: "Primeiro treino", nota: "Registre 1 treino", ok: s.total >= 1 },
      { nome: "Semana cheia", nota: "Bata a meta de " + meta + "x numa semana", ok: s.semanasCompletas >= 1 },
      { nome: "Dez na conta", nota: "10 treinos registrados", ok: s.total >= 10 },
      { nome: "Pega fogo", nota: "5 dias seguidos", ok: s.melhorSequencia >= 5 },
      { nome: "Mês redondo", nota: "4 semanas batendo a meta", ok: s.semanasCompletas >= 4 },
      { nome: "Cinquentão", nota: "50 treinos registrados", ok: s.total >= 50 },
    ];
  }

  /* ------------------------------------------------------------ tela */

  function montar(elemento) {
    raiz = elemento;
    render();
  }

  function metrica(rotulo, valor) {
    return h("div", { class: "metrica" }, h("span", { class: "metrica-rotulo", texto: rotulo }), h("span", { class: "metrica-valor", texto: String(valor) }));
  }

  function registrar(dia) {
    if (!FM.estado.checkins.includes(dia)) FM.estado.checkins.push(dia);
    FM.memoria.salvar();
    render();
  }

  function desfazer(dia) {
    FM.estado.checkins = FM.estado.checkins.filter((d) => d !== dia);
    FM.memoria.salvar();
    render();
  }

  function render() {
    if (!raiz) return;
    limpar(raiz);

    const perfil = FM.estado.registro ? FM.estado.registro.perfil : FM.estado.perfil;
    const meta = perfil.dias || 3;
    const checkins = FM.estado.checkins;
    const score = calcular(checkins, meta);
    const hoje = hojeISO();
    const feitoHoje = checkins.includes(hoje);

    // ultimos 7 dias
    const ultimos7 = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = paraISO(d);
      ultimos7.push({ iso, letra: ["D", "S", "T", "Q", "Q", "S", "S"][d.getDay()], numero: d.getDate(), feito: checkins.includes(iso) });
    }

    raiz.appendChild(
      h("div", { class: "pilha-grande" },
        h("div", {},
          h("h2", { class: "titulo-tela", texto: "Progresso" }),
          h("p", { class: "nota grande", texto: "Cada treino registrado vale 10 pontos. Dias seguidos e semanas com a meta batida valem bônus. É um cálculo local, sem IA." })
        ),
        h("div", { class: "cartao pilha" },
          h("div", { class: "linha-entre" },
            h("div", {}, h("span", { class: "metrica-rotulo", texto: "Score total" }), h("span", { class: "score", id: "score-total", texto: String(score.xp) })),
            h("span", { class: "patente", id: "patente" }, icone("trofeu", 16), score.patente.nome)
          ),
          h("div", { class: "barra", role: "progressbar", "aria-valuenow": String(score.pctNivel), "aria-valuemin": "0", "aria-valuemax": "100" }, h("div", { class: "barra-preenchida", style: "width:" + score.pctNivel + "%" })),
          h("p", { class: "nota", texto: score.proxima ? "Faltam " + score.faltaProxima + " pts para " + score.proxima.nome : "Patente máxima alcançada" }),
          h("div", { class: "metricas" },
            metrica("Treinos", score.total), metrica("Sequência", score.sequenciaAtual + "d"),
            metrica("Recorde", score.melhorSequencia + "d"), metrica("Semana", score.semanaAtual + "/" + meta))
        ),
        h("div", { class: "cartao pilha" },
          h("span", { class: "rotulo", texto: "Últimos 7 dias" }),
          h("div", { class: "dias7" },
            ultimos7.map((d) => h("div", { class: "dia7" }, h("span", { class: "nota", texto: d.letra }), h("div", { class: "dia7-caixa" + (d.feito ? " feito" : ""), texto: d.feito ? "✓" : String(d.numero) })))
          ),
          feitoHoje
            ? h("div", { class: "alerta sucesso" }, icone("fogo"), h("div", { class: "alerta-texto" }, h("span", { texto: "Treino de hoje registrado" })),
                h("button", { type: "button", class: "botao fantasma pequeno", id: "btn-desfazer", onClick: () => desfazer(hoje) }, icone("lixeira", 14), "desfazer"))
            : h("button", { type: "button", class: "botao primario grande", id: "btn-checkin", onClick: () => registrar(hoje) }, "Registrar treino de hoje · +10 pts")
        ),
        h("div", { class: "pilha" },
          h("span", { class: "rotulo", texto: "Conquistas" }),
          h("div", { class: "conquistas" },
            conquistas(score, meta).map((c) =>
              h("div", { class: "conquista" + (c.ok ? " ok" : "") },
                h("strong", {}, icone(c.ok ? "trofeu" : "cadeado", 14), " " + c.nome), h("span", { class: "nota", texto: c.nota }))
            )
          )
        )
      )
    );
  }

  FM.progresso = { calcular, conquistas };
  FM.telaProgresso = { montar, render };
})((globalThis.FitMind = globalThis.FitMind || {}));
