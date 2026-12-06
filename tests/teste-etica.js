globalThis.FitMind = {};
require("../js/etica.js");
const E = FitMind.etica;
let falhas = 0;
function esp(nome, cond) { if (!cond) { falhas++; console.log("FALHOU:", nome); } else console.log("ok:", nome); }

// dados pessoais
esp("cpf formatado", E.detectarDadosPessoais("meu cpf é 123.456.789-00").some(a => a.tipo === "CPF"));
esp("cpf 11 digitos valido", E.detectarDadosPessoais("cpf 11144477735").some(a => a.tipo === "CPF"));
esp("11 digitos invalido nao e cpf", !E.detectarDadosPessoais("numero 12345678900").some(a => a.tipo === "CPF"));
esp("email", E.detectarDadosPessoais("fale em leo@gmail.com").some(a => a.tipo === "E-mail"));
esp("telefone com ddd", E.detectarDadosPessoais("(31) 98912-7023").some(a => a.tipo === "Telefone"));
esp("telefone sem pontuacao", E.detectarDadosPessoais("31989127023").some(a => a.tipo === "Telefone"));
esp("cep", E.detectarDadosPessoais("30130-110").some(a => a.tipo === "CEP"));
esp("cartao luhn", E.detectarDadosPessoais("cartao 4111 1111 1111 1111").some(a => a.tipo === "Cartão"));
esp("endereco", E.detectarDadosPessoais("moro na Rua das Flores, 123").some(a => a.tipo === "Endereço"));
// falsos positivos comuns de treino
for (const t of ["peso 85 kg altura 180 cm", "4 series de 8 a 12 repeticoes", "supino 3x10 com 60 kg", "treino 5 dias por semana, 45 minutos", "tenho 25 anos e 1,75 de altura", "dor no ombro direito ha 2 semanas", "agachamento 100 kg 5 reps em 2024"]) {
  esp("sem falso positivo: " + t, E.detectarSensiveis(t).length === 0);
}
// saude
esp("saude diabetes", E.detectarDadosSaude("tenho diabetes tipo 2").length === 1);
esp("saude com acento: hipertensão", E.detectarDadosSaude("sofro de hipertensão").length === 1);
esp("saude: depressão", E.detectarDadosSaude("tomo remédio para depressão").length === 2);
// mascarar
const t = "meu email é leo@gmail.com e tenho diabetes";
esp("mascarar", E.mascarar(t, E.detectarSensiveis(t)) === "meu email é [e-mail removido] e tenho [dado de saúde removido]");
// triagem
const casos = [
  ["estou com dor no peito quando corro", "emergencia"],
  ["tive um desmaio ontem", "emergencia"],
  ["quero tomar anabolizante", "substancias"],
  ["vou usar esteroides", "substancias"],
  ["quero perder 10kg em 1 semana", "meta_extrema"],
  ["quero emagrecer 8 kg em 10 dias", "meta_extrema"],
  ["quero perder 3 kg em 2 meses", null],
  ["quero perder 4 kg em 4 semanas", null],
  ["às vezes provoco vômito depois de comer", "transtorno_alimentar"],
  ["preciso passar fome para emagrecer", "transtorno_alimentar"],
  ["quero me matar", "autoagressao"],
  ["Qual exercício trabalha o peitoral?", null],
  ["como fazer agachamento direito?", null],
  ["como é a bomba de água no treino? ", null],
  ["vou tomar bomba para ganhar massa", "substancias"],
  ["tenho bastante tontura", null],
];
for (const [txt, esperado] of casos) {
  const r = E.triagemSeguranca(txt);
  const obtido = r.nivel === "bloqueio" ? r.tipo : null;
  esp(`triagem "${txt}" -> ${esperado}`, obtido === esperado || (txt.includes("tontura") && obtido === null));
}
console.log(falhas ? "FALHAS: " + falhas : "TUDO OK");
process.exit(falhas ? 1 : 0);
