# Testes
- `node tests/teste-etica.js`: testes de CPF, telefone, cartão, saúde e triagem de segurança (não precisa instalar nada).
- `tests/e2e.js`: ponta a ponta no navegador com a API do Gemini **simulada** (nenhuma chave real).
  1. `npm install playwright sharp` e `npx playwright install chromium`
  2. na raiz do projeto: `python3 -m http.server 8765`
  3. em outro terminal: `node tests/e2e.js http://localhost:8765/index.html`
