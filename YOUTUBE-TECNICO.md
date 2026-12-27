# YouTube Técnico · memória do projeto

O objetivo é conseguir abrir uma matéria, encontrar uma boa aula, estudar no contexto certo e voltar sabendo onde parou e o que precisa praticar. A recomendação do YouTube pode ajudar na descoberta. A continuidade do estudo depende da biblioteca e dos registros do SOAA.

## O que mudou entre os estudos

**Janeiro e fevereiro de 2026 — organizar interesses.** Os estudos D2, D3, D4 e D9 a D11 exploram contas, canais, especialização do histórico e o custo de administrar muitos perfis. D8 propõe cinco áreas amplas. D7 e D8 têm o mesmo título e conteúdos diferentes. A decisão sugerida é permitir várias disciplinas dentro de uma área, sem exigir uma conta por disciplina. As explicações dos relatórios sobre pesos do algoritmo, limites de contas e efeitos de engajamento são hipóteses externas. Não servem como parâmetros do software.

**Estudar além do vídeo.** D5, D7 e D8 aproximam aulas, livros e prática. D6 compara a descoberta pelo YouTube com a seleção local de fontes. A combinação útil é guardar a origem, permitir uma fila escolhida e associar o vídeo ao trecho de documentação, PDF ou exercício correspondente. Uma nota pode registrar uma dúvida que a próxima sessão deve resolver.

**Julho de 2026 — separar sessão e identidade.** D1 trata de perfis, contêineres e recuperação de abas. N1 e N2 descrevem o Nexo Curado, projeto anterior encontrado em Ex-Youtube-tecnico. Ele distingue a conta esperada do contêiner usado, permite escolha manual e separa a revisão em lote da sessão de uma aula por vez. Sua política menciona ausência de scripts de conteúdo. A extensão SOAA atual usa esses scripts para medir progresso e capturar trechos. Copiar integralmente aquela política descreveria o produto errado.

## Tarboll e as contas satélites

No estudo D2, a conta central aparece como “Tarbol”. Neste projeto usamos **Tarboll**. É a conta escolhida para reunir referências e revisar o que foi aprendido em áreas diferentes. O termo “conta cofre” descreve esse papel de curadoria. Não se destina a guardar senhas, tokens ou códigos de outras contas.

Uma **conta satélite** é uma conta dedicada a um campo amplo. A intenção é facilitar a escolha do que assistir e reduzir a mistura de temas nas inscrições e no histórico. Os resultados das recomendações podem variar. Comece com uma única conta e use áreas na biblioteca. Separe uma nova conta quando a mistura de interesses atrapalhar mais do que o trabalho de alternar sessões.

| Papel | Exemplo de uso | O que levar para a revisão |
|---|---|---|
| Satélite de software | Estudar Java e testes de integração | Aula, minuto da dúvida e exemplo de teste |
| Satélite de infraestrutura | Acompanhar Linux, AWS e implantação | Guia consultado e etapa a reproduzir |
| Satélite de eletrônica | Estudar sensores e circuitos | Esquema, página do manual e exercício |
| Tarboll | Revisar um projeto que liga um sensor a uma API Java | Síntese das três fontes e próxima tarefa prática |

### Como usar na prática

1. Escolha a conta temática no YouTube e confira o canal ativo. Uma conta Google pode ter vários canais. Um canal diferente não equivale a outro login.
2. Na extensão, registre a matéria e o vínculo da aula. O silo é um rótulo de organização. Um contêiner do Firefox ou um perfil do Chromium separa sessões de navegação, mas seu nome não comprova a identidade conectada.
3. Durante o estudo, registre pontos de retomada e notas no SOAA. Ao final, escolha os links e as dúvidas úteis para uma revisão conjunta.
4. Na sessão Tarboll, reúna manualmente as referências selecionadas. Se usar uma IA para sintetizar, forneça apenas o material que pretende compartilhar. Registre a conclusão e o próximo exercício no SOAA.

Tarboll não recebe acesso automático aos históricos, playlists privadas ou credenciais das satélites. O SOAA mantém o registro de estudo local. A extensão não cria contas, não transfere inscrições e não exige Tarboll para funcionar.

## Como organizar a biblioteca

O planejamento do SOAA sugere três categorias personalizáveis. A interpretação abaixo serve para orientar a interface e pode ser alterada pelo usuário.

| Categoria | Pergunta de seleção | Exemplo |
|---|---|---|
| Normal | Quero explorar sem incluir na trilha? | Entrevista sem vínculo curricular |
| Técnico | O que preciso aprender para a próxima tarefa? | Aula sobre testes de integração em Java |
| Especialista | Que fonte aprofunda um problema específico? | Seminário sobre consistência distribuída |

Categoria, área temática, nível e identidade são campos independentes. Como ponto de partida editável, D8 sugere software e Java, infraestrutura e nuvem, fundamentos de matemática e ciências, formação humana e filosofia, idiomas e carreira. Para mecatrônica, uma disciplina como eletrônica pode ligar circuitos, cálculo e programação sem duplicar o vídeo. Permitir outras áreas e registros sem classificação.

## Exemplo de uma sessão proposta

1. Em Eletrônica, escolher a etapa de circuitos e procurar o curso 6.002 do MIT, presente no catálogo local. Conferir instituição, idioma, nível e link de origem antes de importar.
2. Abrir uma aula no contexto escolhido. Assistir aos primeiros 10 minutos em velocidade 2× e rever os últimos 2 em velocidade normal. Sem pausas, são 7 minutos de reprodução real, 10 minutos distintos de conteúdo e posição final em 10 min.
3. Criar uma nota aos 8 min com a dúvida sobre a lei de Kirchhoff. Associar a página do PDF e registrar como próxima tarefa resolver o circuito sem consultar a solução.
4. Ao reabrir, mostrar aula, posição, dúvida e tarefa. Permitir marcar a aula como vista sem declarar domínio da matéria. Se o SOAA estiver fechado, indicar o que ainda aguarda envio.

## Evidência local e lacunas

| Evidência inspecionada | Consequência para a extensão |
|---|---|
| [Prioridades do SOAA](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado./blob/main/docs/PRIORIDADES.md) trata catálogo e vínculo a etapas como P0. O [planejamento acadêmico](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado./blob/main/docs/backlog/SOAA_ACADEMIC_CENTER.md) lista os épicos 09 e 10 como P1. | Priorizar a jornada de pesquisa até a etapa. Categorias, feeds e cursos compostos continuam propostas até validação. |
| Catálogo (`chromium-edge/course-catalog.js`) e biblioteca (`firefox/library.js`) dão base para descoberta e importação. | Validar origem, escolha explícita e associação visível no aplicativo antes de ampliar o catálogo. |
| Os dois arquivos lib/store.js em savePlaylists substituem o registro com o mesmo ID. | Reimportar em outra área pode sobrescrever metadados. Separar o material de seus vínculos e testar migração antes de alterar a chave. |
| Firefox (`firefox/background.js`) e Chromium (`chromium-edge/background.js`) incluem roadmapId e roadmapNodeId e limitam a fila aos últimos 500 itens. | O envio 501 pode descartar o primeiro. Proteger notas e testar conflitos entre abas, retomada e reenvio fora de ordem. |
| O [servidor do SOAA](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado./blob/main/src-tauri/src/lib.rs) tem rotas para associações, progresso, notas, contexto e foco. | A presença da rota não comprova que a interface salvou no destino certo. Conferir no aplicativo com dois cursos e duas abas. |

A pasta irmã do SOAA também tem cópias das extensões em extensions/. Esta revisão vale para a pasta independente Extens-o_youtube_tecnico_SOAA.  A execução anterior registrou 645 testes aprovados e 10 falhas. Não houve validação em navegador nesta revisão documental.

## Fontes consultadas no Google Drive

A seleção é temática. Os documentos registram estudos e propostas pessoais, sem validação independente das afirmações sobre serviços externos.

- D1 · Otimização do Firefox para Estudos Técnicos - O Ecossistema Firefox como Infraestrutura Definitiva para o YouTube Técnico e Estudos de Alta Performance
- D2 · Otimização YouTube: Estratégia de Contas
- D3 · YouTube Silos: Vulnerabilidades e Estratégia
- D4 · Gemini, YouTube e Contas: Análise Integrada
- D5 · YouTube vs. Livros: Qual Aprender?
- D6 · Comparativo Detalhado FreeTube vs. YouTube
- D7 · Sistema de Estudo Integrado e YouTube Técnico
- D8 · Sistema de Estudo Integrado e YouTube Técnico
- D9 · YouTube Técnico: Arquitetura e Algoritmo
- D10 · Gestão e Consolidação de Canais YouTube
- D11 · Otimização de Canais e Algoritmo YouTube
- N1 · Nexo Curado / README.md
- N2 · Nexo Curado / PRIVACY.md
