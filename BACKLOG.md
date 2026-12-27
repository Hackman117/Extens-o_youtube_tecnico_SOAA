# Backlog da extensão SOAA

## [Grade curricular e playlists emendadas](GRADE-CURRICULAR.md)

- [ ] Receber a grade do SOAA e pesquisar playlists por disciplina para o canal temático.
- [ ] Emendar listas e vídeos avulsos, preservar a origem e retomar o item 64 de 110. Validar também 100 e 500 vídeos.
- [ ] Avaliar criação privada no YouTube mediante confirmação e manter a fila local em caso de falha.

## P0 · [Aulas do dia e retomada de playlists](AULAS-DO-DIA.md)

- [ ] Associar à matéria somente o vídeo, somente a playlist ou ambos.
- [ ] Acompanhar o vídeo e a última aula de cada playlist com tempo independente por contexto.
- [ ] Listar e selecionar aulas do dia. Oferecer **Continuar aula**, **Continuar playlist** e **Continuar videoaula**.
- [ ] Remover aulas de hoje ou limpar a lista diária com confirmação, sem perder histórico, progresso ou vínculos.

- [x] Evitar a leitura direta de endereços locais de PDF e preservar posição e tinta quando o serviço da extensão não responde.

## Caderno PDF e integração com o SOAA

- [x] Diferenciar extras em verde. Inserir, posicionar, redimensionar, remover e restaurar imagens sob a tinta. Adicionar pauta, grade e saída da página atual.
- [x] Consultar o histórico da extensão e do SOAA por hash, guardar cópia opcional e reabrir na página original.
- [x] Testar a fila e a retomada entre Edge e Chrome com o servidor Rust em porta temporária.
- [ ] Validar com o Desktop pareado. Implementar backup completo, exportação multipágina e edição avançada segundo [PDF-READER.md](PDF-READER.md).

Atualizado junto das duas variantes do pacote. Marque como concluído somente com teste ou evidência descrita.

## Como agentes devem trabalhar

- `firefox/AGENTS.md` e `chromium-edge/AGENTS.md` definem as regras específicas de cada alvo; este arquivo é a fonte única do backlog compartilhado.
- Antes de editar, informe o comportamento atual, o resultado esperado, os arquivos do seu escopo e o teste que vai demonstrar a mudança.
- Um agente por arquivo. Não edite a pasta do outro navegador sem combinar a divisão e não duplique o mesmo item em duas listas.
- Siga TDD: adicione primeiro um teste que falha pelo motivo esperado; depois implemente e rode os testes da variante afetada.
- Para código novo/alterado, aceite exige teste comportamental e 100% de cobertura nas métricas que o runner realmente fornece. Registre statements como **não medidos** quando a ferramenta não os reportar.
- Só marque uma tarefa `[x]` com comando/versão/resultado ou evidência manual reproduzível. Mocks não contam como validação em browser real.
- Preserve alterações locais. Commit e push exigem pedido explícito.

## Próximas tarefas por prioridade

### P0 — fechar o primeiro marco com evidência

- [ ] Reexecutar cobertura focada do painel em Firefox e Chromium/Edge após sincronizar as duas cópias; registrar statements, linhas, funções e branches separadamente e marcar métricas não disponíveis como não medidas.
- [ ] Executar testes focados e suítes completas de cada variante em processos separados; registrar comandos e contagem real, sem misturar estado global dos harnesses.
  - 2026-03-26 (agente Codex/OpenCode): baseline antes de correções — Firefox `node --test --test-concurrency=1 firefox/tests/*.test.cjs`: 340 pass / 2 fail (342 testes, 24 suites). Falhas: `firefox/tests/content-pdf-gaps-otaia.test.cjs` (falha no teste, detalhe não capturado no tail) e `firefox/tests/popup.test.cjs` "abre páginas internas..." (TypeError por janela fechada). Chromium `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs`: falhou com `firefox/tests/store.test.cjs` importado pelo wrapper (default silo `Perfil Chrome/Edge` vs esperado `conta Técnica` por detecção de path). Correções aplicadas nesta sessão: `firefox/tests/store.test.cjs` (detecção `/chromium/i`) e `firefox/tests/popup.test.cjs` (separar instância após `window.close()`); confirmados: store Firefox 8/8, store Chromium 8/8, popup Firefox 56/56. Suítes completas **não reexecutadas** após as correções (pendente).
- [ ] Compilar e testar a ponte Rust do SOAA para os comandos de foco, endpoints locais e próximo compromisso; registrar a versão do toolchain e não tratar mocks como execução do backend.
- [ ] Fazer smoke test manual em Firefox e Edge: abrir/fechar painel, estado conectado/offline/demo, Brain Dump, iniciar/pausar/retomar Pomodoro e Deep Focus, retomar vídeo por clique e navegar para fora do vídeo.

### P1 — completar o fluxo no painel

- [x] Adicionar seletor de curso e matéria no painel, carregado da lista do SOAA; permitir associar vídeo/playlist e confirmar visualmente o vínculo salvo. (Evidência de testes e cobertura em “Em andamento / precisa de verificação final”.)
- [x] Adicionar campo opcional “por que parei”, relacionado à aula e ao foco atual, com persistência local e erro visível quando a ponte estiver indisponível. (Evidências de testes e cobertura em “Verificação final do campo por que parei”.)
- [ ] Exibir próxima tarefa do planejamento com horário e contexto, evitando alertas duplicados com o SOAA Desktop.
- [ ] Mostrar quantidade de registros offline e permitir reconciliar/retransmitir a fila com resultado visível; cobrir fila cheia, payload inválido e falha repetida.

### P2 — desempenho, distribuição e manutenção

- [ ] Medir memória em navegador real antes/depois de pelo menos 50 navegações SPA e verificar que listeners, timers e hosts do painel não se acumulam.
- [ ] Criar roteiro E2E cross-browser repetível e guardar versões do Firefox, Edge, SOAA e sistema operacional usadas na validação.
- [ ] Auditar licenças, dependências e avisos do pacote separado antes da publicação; manter GPL-3.0-only da extensão separada e MIT do app principal claramente documentadas.
- [ ] Preparar cópias sincronizadas de Firefox e Chromium/Edge e validar que manifestos, scripts e testes correspondem à mesma revisão antes de release.

## Concluído nesta rodada

- [x] Criar painel discreto dentro da página de vídeo do YouTube, com isolamento visual via Shadow DOM.
- [x] Mostrar curso, matéria, aula, progresso, checkpoint, foco e compromisso disponível.
- [x] Adicionar retomada explícita, Brain Dump contextual e controles Pomodoro/Deep Focus.
- [x] Criar mensagens de background para estado agregado e comandos locais de foco.
- [x] Criar contrato Rust da ponte: validar comando e manter snapshot volátil do timer, sem persistir estado transitório no SQLite.
- [x] Adicionar listener de eventos Tauri e integração dos temporizadores Pomodoro/Deep Work.
- [x] Limitar polling do painel ao estado aberto e limpar polling ao fechar, sair da rota ou pagehide.
- [x] Configurar conteúdo do painel nos manifests Firefox e Chromium/Edge.
- [x] Criar testes automatizados de comportamento, demo, falhas, navegação SPA e lifecycle.
- [x] Encerrar o observer, listeners e timer do rastreamento PDF no `pagehide`, depois de disparar o checkpoint final; cobrir com teste de ciclo de vida.
- [x] Corrigir a exportação da Conta Semente para incluir `seedVersion: 1`, conforme o contrato verificado pelos testes.
- [x] Separar uma pasta para as extensões e documentar regras dos agentes.
- [x] Definir GPL-3.0-only para o pacote separado; manter a licença MIT do app principal.

## Em andamento / precisa de verificação final

- [x] Fechar 100% statements/linhas/funções/branches do painel novo no recorte instrumentado e registrar número final por navegador. (Lines/branches/funcs 100% nas duas variantes; statements **não medido** pelo runner Node, portanto não declarado.)
  - 2026-03-26 (agente Codex/OpenCode, sessão atual): executado `node --test --experimental-test-coverage --test-concurrency=1 firefox/tests/content-youtube-panel.test.cjs` → 20/20 pass; cobertura do `firefox/content-youtube-panel.js`: lines 100.00%, branches 99.40%, funcs 100.00%, statements **não medido** (runner Node não reporta). Executado `node --test --experimental-test-coverage --test-concurrency=1 chromium-edge/tests/content-youtube-panel.test.cjs` → 20/20 pass; cobertura do `chromium-edge/content-youtube-panel.js`: lines 100.00%, branches 98.80%, funcs 100.00%, statements **não medido**. Observação: cópias do painel divergem (firefox sem guardas `if (opened)`/`if (!polling)` presentes no chromium-edge) — sincronização ainda pendente.
  - 2026-03-26 (continuação, mesmo agente): tarefa assumida — fechar branch restante do painel (`playlistTitle`) em `firefox/tests/content-youtube-panel.test.cjs` e sincronizar `chromium-edge/content-youtube-panel.js` com `firefox/content-youtube-panel.js` (remover guardas mortas/inalcançáveis via UI que impediam 100% de branches). Também diagnosticar `firefox/tests/content-pdf-gaps-otaia.test.cjs`, que passou 22/22 isolado (falha anterior na suíte completa a reproduzir).
  - 2026-03-26 (conclusão): seletor de curso/matéria entregue nas duas variantes; catálogos vêm de `soaa:study:panel-state`, associação é salva localmente antes do POST e confirmada na UI (salva, fila offline, demo ou erro). Cópias do painel sincronizadas. `node --test --experimental-test-coverage --test-concurrency=1 firefox/tests/content-youtube-panel.test.cjs` → **25/25 pass** (lines 100.00%, branches 100.00%, funcs 100.00%); `node --test --experimental-test-coverage --test-concurrency=1 chromium-edge/tests/content-youtube-panel.test.cjs` → **25/25 pass** (lines 100.00%, branches 100.00%, funcs 100.00%); statements **não medido** pelo Node.
  - Cobertura do background novo/alterado com os testes de background completos em processos separados: Firefox (`firefox/tests/background.test.cjs` + `background-gaps-otaia.test.cjs`) → **75/75 pass**; recorte `saveLocalAssociation`, chamada de associação em `studySend`, guarda `payload?.sourceUrl` e `panelState`: lines 60/60 (100.00%), branches 68/68 (100.00%), funcs 100%. Chromium (`background.test.cjs` + `background-mv3.test.cjs` + `background-gaps-otaia.test.cjs`) → **82/82 pass**; recorte: lines 46/46 (100.00%), branches 61/61 (100.00%), funcs 100%. Statements **não medido**. No arquivo `background.js` inteiro, linhas e funções ficaram em 100% nesta rodada (Firefox 883/883 lines, 63/63 funcs; Chromium 871/871 lines, 68/68 funcs), mas restam branches fora do recorte em código pré-existente/paralelo (`focusCommand` e deduplicação de leitura): Firefox 557/563 (98.93%) e Chromium 554/561 (98.75%).
  - Conflito de edição concorrente: durante a tarefa, `firefox/background.js` e `chromium-edge/background.js` receberam alteração paralela de deduplicação de leitura; o teste de associação sem payload expôs `payload.sourceUrl` sobre `undefined`. Ajuste mínimo para `payload?.sourceUrl || payload?.url` nas duas variantes restaurou os testes; a linha da deduplicação permanece com 1 branch opcional fora do recorte desta tarefa.
- [x] Confirmar cobertura de todos os comandos e ramos novos do background sem misturar execução concorrente dos harnesses Firefox/Chromium. (Recorte novo/alterado 100% nas duas variantes em processos separados; permanecem apenas branches fora do recorte, registrados acima.)
- [ ] Compilar e executar testes Rust do backend. O ambiente atual não encontrou `cl.exe`; registrar validação quando toolchain MSVC estiver disponível.
- [ ] Executar teste real de OAuth/token e dos endpoints HTTP com SOAA desktop em execução; mocks não substituem integração real.
- [ ] Carregar temporariamente no Firefox e Edge e testar: abrir, iniciar, pausar, retomar, anotar, desconectar/reconectar e navegar para fora do vídeo.
- [ ] Medir uso de memória do browser antes/depois de 50 navegações SPA e confirmar ausência de timer/listener acumulado.
- [ ] Atualizar as cópias nesta pasta após cada alteração feita no monorepo, antes de release.

## Próximas melhorias

- [x] Exibir seletor contextual de curso/matéria no painel, com consulta à lista local e associação para vídeo/playlist sem navegar ao popup. (Implementado nas duas variantes; evidências em “Em andamento / precisa de verificação final”.)
- [x] Adicionar captura de “por que parei” e vincular a comentário da aula, matéria e foco ativo. (Implementado nas duas variantes; evidências em “Verificação final do campo por que parei”.)
- [ ] Mostrar próxima tarefa do planejamento semanal com horário e alerta contextual, sem notificação duplicada do desktop.
- [ ] Adicionar reconciliação explícita de fila offline e indicador de quantidade pendente no painel.
- [ ] Fazer auditoria da licença e dependências antes de publicar a pasta separada no GitHub.
- [ ] Fazer teste E2E real cross-browser e registrar versões do Firefox/Edge e SOAA usadas.

## Decisão open source

TrackMyCourse · primeira integração entregue com backup v1, conclusão por playlist e retomada local. Pendente validar a ida e volta com uma instalação real do TrackMyCourse e conferir o contador em playlists privadas e embaralhadas.

## Conta Semente · integração com o SOAA

- [x] Montar uma prévia na Biblioteca das duas variantes, seguindo a ordem de seleção e mantendo a primeira ocorrência de cada vídeo.
- [x] Exportar um JSON com uma trilha, IDs das playlists de origem e progresso zerado, sem modificar as listas existentes. A operação é local e não publica playlists no YouTube.
- [x] Executar os testes simulados de biblioteca e Conta Semente (52 aprovados). O recorte dos dois arquivos seed.js teve 100% de linhas, funções e ramificações com Node. A suíte de Conta Semente fica em firefox/tests/seed.test.cjs e exercita as duas variantes.
- [x] Testar a Biblioteca com dados sintéticos em perfis temporários do Firefox 162.0.2, Chrome 159.0.8154.113 e Edge 159.0.4402.78. Três vídeos únicos, uma repetição removida e ID estável ao reabrir. O teste capturou o JSON antes do diálogo de download.
- [x] Validar no importador do SOAA o exemplo JSON obtido no Chrome. Testar em SQLite a atualização de 40/100 para 40/130, arquivamento para 39/129, restauração e reversão após erro.
- [ ] Fazer uma sessão contínua com download em disco e importação pelo seletor de arquivos no SOAA Desktop instalado.
- [x] Incluir a Biblioteca, scripts e testes de ambos os navegadores no pacote fonte.

## Verificação registrada nesta revisão

- `npm.cmd run test:firefox` — **342/342 passaram**.
- `npm.cmd run test:chromium` — **347/347 passaram** (inclui as suítes compartilhadas executadas contra o pacote Chromium/Edge).
- `npm.cmd run test:panel` — **40/40 passaram** na execução focada anterior; o código do painel não foi alterado nesta correção.
- `node --test --experimental-test-coverage --test-concurrency=1 firefox/tests/content-pdf.test.cjs firefox/tests/content-pdf-gaps-otaia.test.cjs` — **32/32 passaram**; o runner reportou 100% linhas, 100% branches e 80% funções para `content-pdf.js`. Statements não são reportados por esta ferramenta.
- Não foram executados smoke tests em Firefox/Edge reais, perfil de memória real, OAuth real ou integração desktop real nesta revisão. Esses itens continuam pendentes acima.

## Verificação da integração da Conta Semente

- Node 26.13.0, processos separados. Firefox passou em 343 de 343 testes e Chromium em 348 de 348. A execução conjunta também passou em 691 de 691.
- O recorte de seed.js em cada navegador atingiu 100% das linhas, funções e ramificações. O runner Node não mediu statements.
- O SOAA passou em 22 testes de interface e importação e 3 testes Rust com SQLite. O TypeScript passou sem erros. A cobertura Rust não foi medida.
- Consulte o [histórico](CHANGELOG.md) para identificar a versão compatível do aplicativo.

## Leitura de PDFs locais e sites

- [x] Chrome 159 e Edge 159 em perfis temporários. Abrir PDF sintético de 413 páginas, digitar 33, avançar pela roda do mouse e reabrir na 34. Conferir a fila offline apenas com a última posição e sem gravação inicial da página 1.
- [x] Nos mesmos navegadores, simular o envio ao SOAA em páginas com rolagem da janela e painel interno. Conferir barra em 50%, marcação em 800 px, topo e retomada em 600 px.
- [x] Suíte conjunta com 697 testes aprovados e caso adicional do leitor aprovado separadamente, incluindo página inválida, falha de renderização e modo demo.
- [x] Corrigir a camada de tinta que encobria a página PDF com fundo branco e manter o cabeçalho acima da página durante a rolagem. Testes focados do leitor e tinta → 9/9; a camada é transparente e o cabeçalho tem z-index explícito.
- [x] Habilitar a captura de ponteiro, selecionar **Caneta** ou **Marca-texto** e escolher a cor; salvar/restaurar traços por página. Cobertura focada de `pdf-ink.js`: 100% linhas, funções e branches; statements não reportados pelo Node.
- [x] Executar `node --test --test-concurrency=1 qa/ink.test.cjs` no Chromium/Edge headless: **2/2 passaram**. O cenário exercita pixels do canvas, pressão, toque sintético, borracha, desfazer/refazer e isolamento por página; não valida a mesa digitalizadora física.
- [ ] Confirmar o envio para o SOAA Desktop conectado com o documento do usuário. O teste local usou dados sintéticos.
- [ ] Recarregar a versão corrigida da extensão no Edge e confirmar visualmente a renderização e a rolagem do PDF real do usuário. O teste automatizado verifica o CSS calculado; a sessão Edge aberta não foi atualizada com estes arquivos.
- [x] **Adicionar página** entre duas páginas. Questões na página 1, resolução na folha 2 e página original 2 na posição 3. Ver [critérios do caderno](PDF-READER.md).
- [x] **Preencher largura** ocupa 100% da área livre e acompanha o recolhimento das laterais.
- [x] Mover e excluir folhas de resposta com confirmação e recuperação local na sessão, preservando tinta, nota e imagens pelo mesmo identificador. Evidências em “Leitor PDF · mover, excluir e recuperar folhas extras”.
- [ ] Personalizar títulos das folhas de resposta.
- [ ] Avaliar exportação/importação de anotações para OneNote e Notion usando seus fluxos oficiais. Definir autenticação e consentimento antes de enviar qualquer conteúdo; não presumir credenciais nem sincronizar anotações para a nuvem por padrão.
- [ ] Validar pressão e mapeamento da Zinnia MT500 física conforme [roteiro do leitor](PDF-READER.md).
- [ ] Concluir os itens restantes do caderno PDF e a validação real do Modo prova conforme [`PDF-READER.md`](PDF-READER.md) (o Modo prova está implementado e coberto por testes simulados; ver seção “Leitor PDF · Modo prova flutuante”).

## Verificação final do seletor de curso/matéria e background

- Node v26.13.0. Processos separados, após todas as mudanças desta tarefa:
  - `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **353/353 pass** (24 suites).
  - `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **361/361 pass** (25 suites).
  - `node --test --experimental-test-coverage --test-concurrency=1 firefox/tests/content-youtube-panel.test.cjs` → **25/25 pass**; painel Firefox lines 100.00%, branches 100.00%, funcs 100.00%.
  - `node --test --experimental-test-coverage --test-concurrency=1 chromium-edge/tests/content-youtube-panel.test.cjs` → **25/25 pass**; painel Chromium lines 100.00%, branches 100.00%, funcs 100.00%.
  - Background: Firefox 75/75 e Chromium 82/82 nos arquivos de background; recorte alterado com lines/branches/funcs 100%, conforme detalhado acima. Statements **não medido** pelo Node.
- Validação manual em Firefox/Edge reais, compilação/testes Rust/Tauri, OAuth e endpoints SOAA reais e perfil de memória do navegador **não foram executados** nesta etapa; permanecem pendentes nos itens acima.

## Leitor PDF · mover, excluir e recuperar folhas extras

- [x] Mover folha extra para cima/baixo no caderno (inclusive antes da primeira página e depois da última), excluir com confirmação e restaurar na posição original com o mesmo identificador. A tinta (`pdf-answer-ink:…`), a nota e as imagens locais não são apagadas pela exclusão e voltam com a folha restaurada. Em modo demo, mover, excluir e restaurar ficam restritos à sessão.
- [x] Cobrir limites, confirmação recusada, falha de armazenamento, mudança para modo demo, ações sem folha, pendência e saída bloqueada em `pdf-sheet-actions.test.cjs` nas duas variantes. `pdf-pages.js` (helpers novos) com 100% de linhas, branches e funções; statements **não medidos** pelo Node.
- Node v26.13.0, processos separados por variante, após todas as mudanças desta tarefa:
  - `node --test --experimental-test-coverage --test-concurrency=1 firefox/tests/pdf-pages.test.cjs firefox/tests/pdf-sheet-actions.test.cjs` → **11/11 pass**; `pdf-pages.js` lines 100,00%, branches 100,00%, funcs 100,00%. `pdf-reader.js` no arquivo inteiro: lines 60,91%, branches 75,84%, funcs 45,00% (o harness jsdom não carrega os módulos de histórico/notas/imagens); o recorte novo das ações de folha (mover, excluir e restaurar) não tem linhas, blocos ou funções descobertos na inspeção V8. Statements **não medidos** pelo Node.
  - Repetido em `chromium-edge/tests/pdf-pages.test.cjs` e `chromium-edge/tests/pdf-sheet-actions.test.cjs` → **11/11 pass** com os mesmos percentuais.
  - Suítes completas: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **421/421 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **425/425 pass** (25 suítes).
- [ ] Confirmar visualmente em Firefox e Edge/Chrome reais os botões **Mover ↑/↓**, **Excluir folha** e **Desfazer exclusão** com teclado e leitor de tela; a validação desta rodada usou jsdom e Node.

## Verificação final do campo “por que parei”

- [x] Campo opcional “Por que parei? (opcional)” no painel, com rótulo acessível, limite de 240 caracteres, validação de vazio, limpeza após sucesso e manutenção do texto em falha. Envia `soaa:study:note` com aula, URL, título, vídeo, playlist, tempo, matéria, curso e snapshot do foco (`mode`, `status`, `remainingSeconds`).
- [x] Background grava o motivo em `browser.storage.local` na chave `stopReasonHistory` (mais recente primeiro, limite de 100 registros), antes de sincronizar e também quando fica na fila offline; no modo demo retorna sem persistir nem enviar.
- [x] Em indisponibilidade da ponte, o status do painel prioriza a classe de erro e exibe mensagem com “offline”, preservando o texto digitado. Cobre fila offline, recusa, resposta vazia, exceção e fallback sem mensagem.
- Node v26.13.0, processos separados, após as últimas alterações:
  - `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **366/366 pass** (24 suites).
  - `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **384/384 pass** (25 suites).
  - `node --test --experimental-test-coverage --test-concurrency=1 firefox/tests/content-youtube-panel.test.cjs` → **29/29 pass**; painel Firefox lines 100,00%, branches 100,00%, funcs 100,00%; statements **não medido**.
  - `node --test --experimental-test-coverage --test-concurrency=1 chromium-edge/tests/content-youtube-panel.test.cjs` → **29/29 pass**; painel Chromium lines 100,00%, branches 100,00%, funcs 100,00%; statements **não medido**.
  - Background Firefox (`firefox/tests/background.test.cjs` + `firefox/tests/background-gaps-otaia.test.cjs`) → **76/76 pass**; recorte alterado (`saveLocalStopReason` e chamada em `studySend`, linhas 42–48 e 53) com lines 8/8, branches 8/8 e funcs 1/1 (100,00%). No arquivo inteiro: lines 891/891, funcs 64/64, branches 568/574 (98,95%), com branches restantes fora do recorte. Statements **não medido** (o runner Node não expõe essa métrica).
  - Background Chromium (`chromium-edge/tests/background.test.cjs` + `background-mv3.test.cjs` + `background-gaps-otaia.test.cjs`) → **83/83 pass**; recorte alterado (linhas 45–51 e 56) com lines 8/8, branches 8/8 e funcs 1/1 (100,00%). No arquivo inteiro: lines 879/879, funcs 69/69, branches 565/572 (98,78%), com branches restantes fora do recorte. Statements **não medido**.
- Validação manual em Firefox/Edge reais, integração com SOAA Desktop real (`/api/extension/quick-note`) e perfil de memória do navegador **não executados** nesta etapa; permanecem pendentes nos itens acima.

## Leitor PDF · preferência por arquivo

- [x] Lembrar a ferramenta de desenho e a cor por PDF ao reabrir o leitor; o modo demo mantém a preferência só na sessão. `chromium-edge/tests/pdf-tool-settings.test.cjs` → 2/2; módulo novo: 100% de linhas, funções e branches. Teste de interface no `chromium-edge/tests/local-pdf.test.cjs`; suíte Chromium/Edge: 393/393.
- [ ] Validar a preferência em Edge real com a extensão recarregada. O teste E2E de PDFs ficou bloqueado por mudanças paralelas no leitor que referenciam `pdf-media.js`, ausente no worktree; não atribuir essa falha às preferências sem concluir o diagnóstico.

## Leitor PDF · Modo prova flutuante

- [x] Implementar botão **Modo prova** e painel flutuante movível por alça, limitado à janela, com restauração da posição padrão, campos de identificação, duração validada e cronômetro com iniciar, pausar, retomar, finalizar e expirar.
- [x] Persistir prova e painel localmente por hash do documento, restaurar ao reabrir e isolar o modo demo na sessão; registrar notas rápidas com documento, página física e sessão de prova pela ponte local, preservando o texto em fila offline, demo e falha de conexão.
- [x] Integrar os módulos ao leitor (`chromium-edge/pdf-reader.html`, `pdf-reader.js`, `pdf-reader.css`) e cobrir roteamento, acessibilidade do painel, arraste, limites, restauração, expiração, demo, notas e falhas.
- Node v26.13.0, após a integração e os testes:
  - `node --test --test-concurrency=1 --experimental-test-coverage chromium-edge/tests/pdf-exam.test.cjs chromium-edge/tests/pdf-exam-ui.test.cjs` → **17/17 pass**; `pdf-exam.js` e `pdf-exam-ui.js`: lines 100.00%, branches 100.00%, funcs 100.00%; statements **não medido** (o runner Node não expõe essa métrica).
  - `node --test --test-concurrency=1 chromium-edge/tests/pdf-exam-reader.test.cjs` → **1/1 pass** em jsdom: ordem dos scripts, botão desabilitado sem PDF, painel/toggle, página da nota atualizada ao navegar, chave de armazenamento por hash e registro de leitura existente preservado.
  - `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **406/406 pass** (25 suites). A regex que remove imports no harness `local-pdf.test.cjs` foi ajustada para remover as duas linhas `import` introduzidas em paralelo no leitor.
  - `node --test --test-concurrency=1 qa/pdf-exam.test.cjs` → **2/2 pass** com Playwright headless carregando a extensão real: Edge 159.0.4402.78 (Edg/159.0.0.0) e Chrome 159.0.8154.113. O fluxo cobre validação de duração, iniciar/pausar/retomar, persistência do painel/prova, arraste limitado à janela, restauração da posição, troca de página com a página física na nota, fila offline de `/pdf/annotation`, reabertura após recarregar e finalização. `node --test --test-concurrency=1 qa/pdf.test.cjs` → **2/2 pass** nos mesmos canais, sem regressão no fluxo existente do leitor.
- Backend SOAA Desktop (`App-de-estudos-SOAA-main`), 27/12/2026, Rust/Cargo 1.99.1 e cargo-llvm-cov 0.9.4:
  - `scripts\cargo-msvc.cmd test --manifest-path src-tauri/Cargo.toml` → **147/147 pass** (0 falhas, 2 ignorados de navegador; a contagem inclui testes paralelos de outros recortes), incluindo a migração v24→v25, a validação do contrato e a persistência dos metadados da prova.
  - Cobertura do recorte novo (`/api/extension/pdf/annotation`, parser e `insert_pdf_annotation`) → **100% de linhas, regiões e funções**; branches **não medidos** (`0/0`; `--branch` exige toolchain nightly, indisponível) e statements não expostos pelo `llvm-cov`.
  - Endpoint HTTP real: `scripts\cargo-msvc.cmd build --manifest-path src-tauri/Cargo.toml` recompilou o binário debug; executado com `SOAA_DEV_DATA_DIR` temporário (o banco real do usuário não foi tocado) e token obtido pelo comando Tauri `get_extension_pairing_token` via CDP do WebView2. Por HTTP em `127.0.0.1:3333`, **15/15 verificações passaram**: registro de PDF, anotação `exam-quick-note` por `pdfId` e por URL sem `pdfId`, nota comum compatível, resposta `{"ok": true}` com CORS da origem, 400 para tipo inválido/metadado em nota comum/sessão ausente/página ausente/PDF não sincronizado, 401 sem token, 403 origem não autorizada e OPTIONS 204; o SQLite temporário confirmou `user_version` 25 e as 3 linhas persistidas com os campos corretos.
  - E2E integrado (extensão real + ponte real): `qa/pdf-exam-bridge.cjs` carrega a extensão no Edge 159 e no Chrome 159 (Playwright headless), pareia com o token do teste e salva a nota do Modo prova pela interface; o teste Rust ignorado `pdf_exam_bridge_browser_roundtrip` (`src-tauri/src/pdf_exam_bridge_tests.rs`; `SOAA_EXTENSION_REPO=<extensão> cargo test --manifest-path src-tauri/Cargo.toml --lib pdf_exam_bridge_browser_roundtrip -- --ignored --nocapture`) sobe a ponte real em porta livre com SQLite temporário. Resultado: **1/1 pass**; o banco confirmou `pdf_materials` na página 2 com hash `sha256:` e duas linhas `exam-quick-note` (uma por navegador) com página 2, conteúdo normalizado, `examName`/`examSubject` e `examSessionId` distintos; `studyRetryQueue` ficou vazio nos dois canais.
- [x] Persistir o contrato do Modo prova no backend: `pdf_annotations` (schema 25) recebe `kind`, `examSessionId`, `examName` e `examSubject`; `/api/extension/pdf/annotation` valida tipo, limites, caracteres de controle, origem/URL e PDF sincronizado, mantendo `content`/`note`, `sourceUrl`/`url` e `pdfId`/`id` compatíveis. `documentKey` permanece apenas no cliente.
- [ ] Confirmar manualmente/visualmente em Edge e Chrome reais o painel, o arraste pela alça, o foco/teclado e a reabertura do leitor; os E2E acima usam os navegadores reais em modo headless e os testes de unidade usam jsdom e timers simulados.
- [ ] Confirmar manualmente/visualmente o fluxo em Edge/Chrome não-headless com o SOAA Desktop instalado, inclusive o pareamento pela tela de opções; o E2E integrado já salvou notas pela extensão real contra a ponte real com banco temporário.
- [ ] Medir memória e timers reais após ciclos repetidos de abrir/fechar o painel e trocar de página no navegador; em Node foram verificados stubs de `setInterval`/`clearInterval`.

## Paridade do leitor de PDF no Firefox e botão na barra

- [x] Portar o leitor de PDF para `firefox/` (`pdf-reader.html`, `pdf-reader.css`, `pdf-reader.js`, `pdf-pages.js`, `pdf-shelf.js`, `pdf-recent.js`, `pdf-media.js`, `pdf-notebook.js`, `pdf-ink.js`, `pdf-exam.js`, `pdf-exam-ui.js`, `pdf-tool-settings.js` e `vendor/pdfjs/{LICENSE,pdf.min.mjs,pdf.worker.min.mjs}`), sem `compat.js`; o HTML e o popup Firefox diferem do Chromium apenas por não carregarem o adapter.
- [x] Sincronizar `firefox/popup.js` com o Chromium/Edge: abrir leitor de PDF local, encaminhar recentes `file:` para `pdf-reader.html#recent`, abrir PDF local via `#tab=<id>` sem pedir permissão `file://` nem injetar script, e tratar falhas de leitura, retomada, salvamento, nota, abertura de páginas e inicialização/demo. `firefox/content-pdf.js` ignora a janela do visualizador nativo de PDF local (`file:`) para não tratá-la como página 1.
- [x] TDD do botão no Firefox: o teste de contrato exigindo `action.default_area === "navbar"` falhou primeiro (`undefined`) e passou após adicionar a chave ao `firefox/manifest.json`; o Chromium continua sem essa chave exclusiva do Firefox.
- Node v26.13.0, após a alteração do manifesto:
  - `npm.cmd run test:firefox` → **414/414 pass** (24 suítes).
  - `npm.cmd run test:chromium` → **418/418 pass** (25 suítes).
  - Cobertura focada (164/164 pass): `popup.js` 100% linhas/branches/funções; `pdf-exam.js`, `pdf-exam-ui.js`, `pdf-ink.js`, `pdf-pages.js` e `pdf-tool-settings.js` 100% nas três métricas; `content-pdf.js` 100% linhas/branches e 80% funções (lacuna pré-existente de funções não instrumentadas no arquivo inteiro, com o novo ramo de guarda `file:` coberto); `pdf-reader.js` 51,79% linhas / 48,75% branches / 40% funções com o mesmo conjunto jsdom do Chromium (os módulos `pdf-recent/shelf/media/notebook` não são carregados por esses testes). Statements **não medidos** pelo runner Node; branches Rust não medidos (exigem nightly).
- Validação no Firefox **162.0.2 headless real**, perfil temporário novo e XPI temporário (sonda com geckodriver/Selenium): `CustomizableUI.getPlacementOfWidget("youtube-tecnico-soaa_soaa_local-browser-action")` em `nav-bar` (posição 12), botão visível com `listStyleImage` apontando para `moz-extension://…/icons/icon-48.png`, popup em `moz-extension://` com abas e botão do leitor, e leitor carregando pdf.js e worker com HTTP 200 e renderizando um PDF sintético de 1 página (canvas 500×500, `PDF 1 de 1`). A conexão com o SOAA ficou offline no perfil de teste, como esperado.
- Validação estendida no Firefox 162.0.2 headless real (PDF sintético de 2 páginas): seleção do arquivo, navegação para a página 2, **Marcar leitura** gravou `pdf-page:<hash>` = 2 e enfileirou o envio offline, com status de aguardo do SOAA; **PDFs recentes** listou título e `Página 2 de 2`, **Guardar cópia** gravou no IndexedDB e **Retomar** reabriu na página 2 após recarregar a página; **Modo prova** exibiu a página 2, iniciou com 10:00, pausou, retomou e finalizou.
- Caveat do `default_area` **confirmado em sonda real**: XPI antigo sem `default_area` colocou o botão em `unified-extensions-area`; após desinstalar e reinstalar o XPI novo com o mesmo ID no mesmo perfil, o botão permaneceu em `unified-extensions-area`. Fixe manualmente pelo menu de Extensões em perfis existentes (ou avalie trocar o ID, decisão ainda não tomada). O botão aparece automaticamente na `nav-bar` em instalações novas.
- [ ] Confirmar visualmente o fluxo completo do leitor no Firefox não-headless e com o SOAA Desktop instalado/pareado (seletor de arquivo, recentes, notas, tinta, Modo prova e envio real à ponte); as sondas reais headless cobriram carga, ícone, popup, recursos do leitor, renderização, persistência/retomada, cópia local e Modo prova com envio enfileirado offline.
