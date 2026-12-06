# Evolução do IS Canvas (Atividade I → Sprint 3)
| Bloco | Atividade I | Sprint 3 |
|---|---|---|
| Proposta de valor | plano de treino e nutrição com 1 IA de texto | plano + Coach único que recebe texto, voz e foto, com controles de ética |
| Entradas | perfil (idade, peso, altura, objetivo, nível, dias, local) | + foto de prato/equipamento, + áudio |
| Saídas | plano, dicas, execução | + análise visual com confiança, transcrição editável, histórico |
| Arquitetura | 1 serviço (LLM texto) | 3 serviços: texto, visão, voz (Gemini), orquestrados no navegador |
| Riscos | não mapeados | privacidade, viés, alucinação, escopo, supervisão (ver README §5) |

## Relação entre o canvas e a execução
Ver a tabela "Do IS Canvas ao código" no README. Os três serviços são de tipos diferentes (geração de texto, análise de imagem multimodal e reconhecimento de fala) e usam o mesmo provedor (Google Gemini) e a mesma chave, o que simplifica o teste; cada um tem prompt, validação e tratamento de erro próprios.
