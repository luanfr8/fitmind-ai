# Testes executados
- Unitários de `etica.js` (Node): CPF com dígito verificador, telefone, cartão (Luhn), e-mail, CEP, termos de saúde, falsos positivos de treino e triagem de segurança.
- Ponta a ponta (Playwright) com a API do Gemini **simulada** (nenhuma chave real): 155 verificações em sucesso e erro dos 3 serviços (incluindo foto anexada no Coach, botão "Parar de ouvir" e reenvio sem repetir a análise da imagem), privacidade, armazenamento, XSS e mobile 390 px.
- **Pendente (grupo):** rodar o app uma vez com chave real antes da apresentação.

Os scripts estão em `tests/` (ver `tests/LEIA-ME.md`).
