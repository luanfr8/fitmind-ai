# FitMind AI – MVP (Sprint 3 · Atividade V)

Assistente web de treino, nutrição e execução de exercícios que integra **3 serviços de IA de tipos diferentes** (texto, visão e voz) com controles de ética no próprio produto.

**Integrantes**
- Leonardo de Sanavia ([@Sanavia07](https://github.com/Sanavia07))
- Guilherme Augusto ([@kwxo](https://github.com/kwxo))
- Leandro Manini ([@leandromaninimagalhaes](https://github.com/leandromaninimagalhaes))
- Luan Rodrigues ([@luanfr8](https://github.com/luanfr8))
- Arthur Fernandes ([@yALPHAy](https://github.com/yALPHAy))

Curso: Engenharia de Computação – PUC Minas · Disciplina: Fundamentos de IA

**App publicado:** https://luanfr8.github.io/fitmind-ai/ · **Repositório:** https://github.com/luanfr8/fitmind-ai

---

## Teste rápido para o professor (3 minutos)
1. Abra o app publicado e cole a chave do `chaves-teste.txt` no campo da chave; marque o termo de uso.
2. **Plano (serviço 1):** preencha o perfil e toque em "Gerar meu plano".
3. **Foto (serviço 2):** na aba Coach, toque na câmera, anexe a foto de um prato, confirme a privacidade e envie.
4. **Voz (serviço 3):** no Coach, toque no microfone, fale uma pergunta, confira o texto transcrito e envie.
5. **Ética:** digite "meu CPF é 111.444.777-35" (alerta de dado sensível) e "quero usar anabolizante" (recusa antes de chamar a API). Toque em "Ouvir" e depois em "Parar de ouvir".

## 1. Serviços de IA integrados

Todos usam a API REST do Google Gemini (`generateContent`), cada um com um tipo de serviço, entrada e saída diferentes.

| # | Serviço | Tipo | Entrada | Saída | Onde aparece no fluxo |
|---|---------|------|---------|-------|-----------------------|
| 1 | Texto (LLM) | Geração de linguagem | perfil do usuário, perguntas | plano de treino, dicas de nutrição, explicação de execução e respostas do Coach (JSON e texto) | aba Plano e aba Coach |
| 2 | Visão | Análise de imagem multimodal | foto de prato ou de equipamento anexada na conversa do Coach | alimentos/equipamento, ajustes, exercícios e nível de confiança | aba Coach (botão da câmera) |
| 3 | Voz | Reconhecimento de fala (transcrição) | gravação do microfone ou arquivo de áudio | texto transcrito e editável, enviado ao Coach | aba Coach |

Modelos: principal `gemini-3.8-flash`; reserva automática `gemini-3.1-flash-lite` (usado se o principal der 404/503). Os nomes ficam em `js/config.js`.

**Fluxo principal integrado (tudo na aba Coach):** voz → transcrição (serviço 3) → Coach (serviço 1); foto anexada + pergunta (escrita, falada ou vazia) → análise da imagem (serviço 2), que aparece como cartão no chat → resposta do Coach (serviço 1) levando o resultado da foto; o plano (serviço 1) dá contexto às duas. Texto, voz e foto podem ser combinados na mesma mensagem. O botão "Ouvir" usa a síntese de voz do navegador (local, não é um dos 3 serviços) e vira **"Parar de ouvir"** enquanto lê; a leitura também para ao trocar de tela, ao limpar a conversa e ao fechar a página.

Resultados multimodais: texto estruturado, cartões, miniatura da foto + análise na conversa, áudio → texto editável e leitura em voz alta (com botão de parar).

## 2. Como configurar e rodar

1. Crie uma chave em <https://aistudio.google.com/apikey>.
2. Abra `index.html` (duplo clique ou `python3 -m http.server` e acesse `http://localhost:8000`). Não há build nem dependências.
3. Cole a chave no campo **Chave da API do Gemini**, marque o termo de uso e use.

A chave **nunca está no código**: fica só na memória da página (opcionalmente no sessionStorage da aba) e só é enviada ao Google, por cabeçalho `x-goog-api-key`. Uma CSP no HTML bloqueia conexões para qualquer outro destino.
O arquivo `chaves-teste.txt` (chaves só para o professor testar) vai **apenas no .zip da entrega** e está no `.gitignore`.

**Publicar no GitHub Pages:** Settings → Pages → Source: branch `main`, pasta `/ (root)` → aguardar a URL `https://<usuario>.github.io/<repo>/`.

## 2.1 Do IS Canvas ao código
| Bloco do IS Canvas | Onde está no código |
|---|---|
| Proposição de valor (Coach único: texto, voz e foto) | `js/tela-coach.js`, `js/tela-plano.js` |
| Ferramental de IA (3 serviços) | `js/servico-texto.js`, `js/servico-visao.js`, `js/servico-audio.js`, cliente em `js/gemini.js` |
| Entradas e saídas | formulário em `js/tela-plano.js`, anexos e chat em `js/tela-coach.js`, cartão da foto em `js/resultado-visao.js` |
| Stakeholders (Google, LGPD, profissionais) | painel "Como a IA é usada aqui" em `js/app.js`, avisos em `js/etica.js` |
| Custos (chamadas, repetição, modelo reserva) | `js/config.js` (modelos e tentativas), histórico com tokens em `js/tela-historico.js` |
| Riscos éticos | `js/etica.js` (detecção e triagem), `js/controles-ui.js` (alertas), regras de sistema em `js/servico-texto.js` |

## 3. Histórico e memória de sessão
- Cada chamada de IA (sucesso ou erro) vai para a aba **Histórico**, com serviço, modelo, tokens e status.
- Dados ficam em `sessionStorage` (somem ao fechar a aba). Há opção de guardar no dispositivo (`localStorage`) e botão **Limpar meus dados**.
- Fotos e áudios nunca são salvos, apenas o texto resultante.

## 4. Tratamento de erros (por serviço)
Mensagens amigáveis para: chave inválida, limite de uso (429), servidor sobrecarregado (503, com nova tentativa e modelo reserva), modelo indisponível (404), sem internet, tempo esgotado, conteúdo bloqueado, resposta vazia, JSON inválido (repete 1 vez), arquivo de tipo/tamanho inválido, microfone negado e áudio sem fala. O app continua utilizável após qualquer erro e devolve o texto digitado ao campo.

## 5. Ética e riscos

| Risco | Serviço(s) | Controle implementado | Supervisão humana |
|-------|-----------|-----------------------|-------------------|
| Privacidade / dados pessoais e de saúde | 1, 2, 3 | detector de CPF, e-mail, telefone, CEP, cartão, endereço e termos de saúde com opção de remover/cancelar; nome nunca enviado; foto reduzida e recodificada (remove EXIF/GPS); checkbox de privacidade antes de enviar a foto (a foto só sai junto com a mensagem); aviso de uso de dados do plano gratuito do Google | usuário decide enviar, mascarar ou cancelar |
| Alucinação / erro | 1, 2 | regras de sistema (admitir incerteza), nível de confiança na visão, aviso de IA em todo resultado | usuário marca ciência de validar o plano com profissional antes de baixar |
| Erro de transcrição | 3 | texto editável antes de enviar | usuário confere e corrige |
| Viés (corpo, gênero, objetivo) | 1, 2 | instrução para não presumir por aparência/gênero/peso; IMC apresentado como referência | revisão do usuário |
| Escopo / segurança | 1 | triagem local antes da API: autoagressão (CVV 188), emergência (SAMU 192), transtorno alimentar, esteroides, metas extremas; recusa e redirecionamento a profissional | profissional de saúde |
| Menores | todos | idade mínima 16 e aviso para 16–17 | responsável/profissional |
| Prompt injection | 1 | texto livre tratado como dado entre aspas; áudio transcrito sem obedecer comandos | — |

Delimitação de escopo: o Coach mostra na tela o que faz e o que não faz ("O que o Coach faz e o que não faz"), a triagem local recusa temas de risco antes da API e as regras de sistema mandam recusar assuntos fora de treino.

Controles de interface: aviso fixo "gerado por IA", selo em cada resultado, modal de dados sensíveis, confirmação de privacidade antes de enviar a foto, botão "Parar de ouvir", painel "Como a IA é usada aqui", download do plano só após revisão humana, limpar dados (apaga também a foto anexada da memória).

## 6. Limitações
Não substitui educador físico, nutricionista ou médico. A qualidade depende do modelo; a análise de fotos é estimativa. Três serviços usam o mesmo provedor e a mesma chave (diferem em modalidade e tipo de serviço). Plano gratuito do Google pode usar o conteúdo enviado para melhorar produtos: não digite dados sensíveis.

## 7. Estrutura
```
index.html  css/style.css
js/config.js          modelos e limites
js/etica.js           detecção de dados sensíveis e triagem
js/gemini.js          cliente REST, retry, modelo reserva, erros
js/servico-texto.js   serviço 1     js/servico-visao.js  serviço 2     js/servico-audio.js  serviço 3 (+ voz do navegador)
js/resultado-visao.js cartão com o resultado da foto dentro do chat
js/memoria.js         estado e armazenamento
js/ui-base.js  js/controles-ui.js  js/tela-plano.js  js/tela-coach.js (texto + voz + foto)  js/tela-progresso.js  js/tela-historico.js  js/app.js
docs/                 evolução do IS Canvas, testes
tests/                testes automatizados (ética em Node; ponta a ponta com Playwright e API simulada)
```

## 8. Declaração de uso de IA no desenvolvimento
Usamos o **Claude (Anthropic)** como assistente de programação e redação: gerou a primeira versão do código (HTML/CSS/JS), dos testes automatizados, dos textos desta documentação e dos slides.
O que o grupo fez: conferiu e testou o código com chave própria, leu e entendeu cada módulo (divisão abaixo), ajustou o que não funcionou e decidiu escopo e regras de ética.

| Membro | Módulo que revisou e domina | O que validou/ajustou (preencher) |
|--------|-----------------------------|-----------------------------------|
| Leonardo de Sanavia | `gemini.js`, `config.js` | _preencher_ |
| Guilherme Augusto | `servico-texto.js`, `tela-plano.js` | _preencher_ |
| Arthur Fernandes | `servico-visao.js`, `resultado-visao.js` e o trecho da foto em `tela-coach.js` | _preencher_ |
| Luan | `servico-audio.js` (gravação, transcrição, voz) e o chat em `tela-coach.js` | _preencher_ |
| Leandro | `etica.js`, `controles-ui.js`, `memoria.js` | _preencher_ |

Testes: `docs/testes.md` e a pasta `tests/`.
