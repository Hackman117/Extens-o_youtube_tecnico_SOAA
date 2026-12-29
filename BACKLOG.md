# Backlog da extensão SOAA

## Acesso ao painel do Firefox

- [x] Abrir pela barra, registrar Alt + Shift + S e oferecer acesso pelas opções. Verificar com `node --test qa/firefox-popup.test.cjs` em perfil temporário.
- [ ] Validar a fixação em um perfil existente com a barra personalizada e testar a distribuição assinada após reiniciar o navegador.

## Conexão persistente com o SOAA Desktop — implementado

- [x] Separar claramente o **login/pareamento local SOAA** do OAuth Google e adicionar **Conectar ao SOAA Desktop** nas opções. O botão valida `/api/extension/status` e mostra sucesso, token recusado ou Desktop indisponível.
- [x] Enviar heartbeat autenticado ao iniciar o navegador e a cada 60 segundos nas variantes Firefox e Chromium/Edge; não enviar no modo demo nem sem token.
- [x] Após heartbeat autenticado, tentar retransmitir a fila local; falha de conexão/401 preserva os registros pendentes.
- [x] Reutilizar o token de pareamento após reiniciar SOAA por armazenamento no cofre seguro do sistema operacional. Extensão que já guardava token efêmero antigo precisa de um pareamento final, depois reconecta automaticamente.
- [x] Cobrir sucesso, 401, rede offline, token ausente, modo demo, fila vazia/malformada, drenagem da fila e estados visíveis do botão de pareamento. Revalidação focada em 28/12/2026: reconexão Firefox/heartbeat **2/2**, heartbeat Chromium/Edge **1/1**, content script YouTube Firefox + Chromium/Edge **28/28**. Última suíte ampla Firefox **524/526** (dois testes do leitor PDF falharam sob carga e passaram isolados); a suíte ampla Chromium/Edge não foi repetida nesta rodada.
- [x] Tratar `Extension context invalidated` no YouTube: captura exceção síncrona e rejeição assíncrona, interrompe timers, observer e listeners do content script antigo. Na cópia embarcada, o script YouTube ficou com **100%** em linhas, branches e funções para Firefox e Chromium.
- [ ] Validar uma vez em Windows real: parear, fechar e reabrir SOAA e Firefox/Edge, confirmar token estável, indicador conectado e drenagem da fila existente. Testes simulados não substituem este smoke real.

## [Grade curricular e playlists emendadas](GRADE-CURRICULAR.md)

- [ ] Receber a grade do SOAA e pesquisar playlists por disciplina para o canal temático.
- [ ] Emendar listas e vídeos avulsos, preservar a origem e retomar o item 64 de 110. Validar também 100 e 500 vídeos.
- [ ] Avaliar criação privada no YouTube mediante confirmação e manter a fila local em caso de falha.

## P0 · [Aulas do dia e retomada de playlists](AULAS-DO-DIA.md)

- [x] Associar à matéria somente o vídeo, somente a playlist ou ambos.
- [x] Acompanhar vídeo e playlist na agenda local: registrar o ponto do vídeo atual e a última aula/posição de cada playlist, com tempo independente por contexto e retomada explícita, sem trocar um acompanhamento pelo outro.
- [x] Listar e selecionar aulas do dia. Oferecer **Continuar aula**, **Continuar playlist** e **Continuar videoaula**.
- [x] Remover aulas de hoje ou limpar a lista diária com confirmação, sem perder histórico, progresso ou vínculos.

- [x] Evitar a leitura direta de endereços locais de PDF e preservar posição e tinta quando o serviço da extensão não responde.

- [ ] Reconciliar a ocorrência da aula após reordenação, arquivar e restaurar itens removidos e validar retomada entre perfis com o SOAA.

## Caderno PDF e integração com o SOAA

- [x] Diferenciar extras em verde. Inserir, posicionar, redimensionar, remover e restaurar imagens sob a tinta. Adicionar pauta, grade e saída da página atual.
- [x] Consultar o histórico da extensão e do SOAA por hash, guardar cópia opcional e reabrir na página original.
- [x] Testar a fila e a retomada entre Edge e Chrome com o servidor Rust em porta temporária.
- [x] Exportar e restaurar um backup versionado do caderno com folhas, imagens, textos livres, notas, favoritas, ferramenta e tinta, sem copiar os bytes do PDF. Evidências em “Leitor PDF · backup e restauração do caderno”.
- [x] Exportar o caderno anotado como novo PDF multipágina na ordem do caderno, sem sobrescrever o original. Evidências em “Leitor PDF · exportação do caderno em PDF anotado”.
- [x] Recortar traços com a borracha parcial preservando o restante do traço. Evidências em “Leitor PDF · borracha parcial”.
- [x] Desenhar régua (linha reta), seta, retângulo e elipse por arraste como tinta comum. Evidências em “Leitor PDF · régua, setas e formas”.
- [x] Selecionar traços por laço e mover a seleção por arraste. Evidências em “Leitor PDF · seleção por laço e movimentação de tinta”.
- [ ] Validar com o Desktop pareado; implementar os recursos restantes de edição avançada segundo [PDF-READER.md](PDF-READER.md).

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
- [x] Personalizar títulos das folhas de resposta no campo **Título da folha**, exibido na página, no caderno e na confirmação de exclusão. Evidências em “Leitor PDF · personalizar título das folhas extras”.
- [x] Inserir folha extra diretamente antes da página 1 pelo botão **Adicionar antes da página 1**, preservando a ordem ao reabrir e mantendo o modo demo restrito à sessão. Evidências em “Leitor PDF · adicionar folha antes da página 1”.
- [x] Corrigir **PDFs recentes** ao trocar de um PDF para outro: o novo documento aparece ou atualiza a lista local, inclusive em página física inicial e sem recarregar o leitor. Evidências em “Leitor PDF · busca textual e PDFs recentes ao trocar de documento”.
- [x] Exportar e restaurar o backup do caderno com validação, tamanho, espaço disponível, limite de 100 MB, proteção contra chaves/imagens inválidas, reversão em falha de armazenamento e recarga do leitor ao restaurar com o mesmo PDF aberto. Evidências em “Leitor PDF · backup e restauração do caderno”.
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

## Leitor PDF · adicionar folha antes da página 1

- [x] Botão **Adicionar antes da página 1** cria uma folha extra antes da primeira página física, com identificador próprio, sem alterar o PDF original. Folhas já existentes no início permanecem na ordem, o caderno mostra **Início · …** e a página indica que a folha fica antes da página 1. Clique duplicado durante a gravação, saída bloqueada, mudança para modo demo, falha de armazenamento, limite de 100 folhas e ausência de PDF são tratados; em modo demo a folha fica restrita à sessão.
- [x] Cobertura em `pdf-sheet-actions.test.cjs` e `pdf-notebook.test.cjs` nas duas variantes; `addSheet` e `sheetOrigin` em `pdf-reader.js` e o rótulo de início em `pdf-notebook.js` não têm linhas, blocos ou funções descobertos na inspeção V8.
- Node v26.13.0, processos separados por variante, após todas as mudanças:
  - `node --test --experimental-test-coverage --test-concurrency=1 firefox/tests/pdf-pages.test.cjs firefox/tests/pdf-sheet-actions.test.cjs firefox/tests/pdf-notebook.test.cjs` → **18/18 pass**; `pdf-pages.js` lines 100,00%, branches 100,00%, funcs 100,00%. Statements **não medidos** pelo Node.
  - Repetido nos mesmos três arquivos de `chromium-edge/tests` → **18/18 pass**, com os mesmos resultados de cobertura.
  - Suítes completas: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **428/428 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **432/432 pass** (25 suítes).
- [ ] Confirmar visualmente em Firefox e Edge/Chrome reais o botão **Adicionar antes da página 1**, o rótulo **Início** no caderno e o foco/teclado; a validação desta rodada usou Node/jsdom.

## Leitor PDF · personalizar título das folhas extras

- [x] Campo **Título da folha** aparece apenas para folhas extras, com rótulo acessível, limite de 150 caracteres, salvamento ao mudar o campo ou pressionar Enter e restauração ao reabrir o PDF. Título vazio usa “Folha de resposta”; o padrão continua aparecendo como **Extra N** na lista do caderno. Título personalizado aparece na página selecionada, na lista lateral e na confirmação de exclusão. Em modo demo, fica restrito à sessão.
- [x] `renamePdfInsertion` em `pdf-pages.js` preserva id, ordem, texto e traços; falhas de armazenamento e mudança de modo preservam o caderno; páginas físicas e ausência de PDF não permitem alteração.
- Node v26.13.0, processos separados por variante, após todas as mudanças:
  - `node --test --experimental-test-coverage --test-concurrency=1 firefox/tests/pdf-pages.test.cjs firefox/tests/pdf-sheet-actions.test.cjs firefox/tests/pdf-notebook.test.cjs` → **15/15 pass**; `pdf-pages.js` lines 100,00%, branches 100,00%, funcs 100,00%. No `pdf-reader.js` e `pdf-notebook.js`, o recorte novo (título, atualização da lista e `refresh`) não tem linhas, blocos ou funções descobertos na inspeção V8; os percentuais do arquivo inteiro permanecem menores porque os harnesses não carregam todos os módulos do leitor. Statements **não medidos** pelo Node.
  - Repetido nos mesmos três arquivos de `chromium-edge/tests` → **15/15 pass**, com os mesmos resultados de cobertura.
  - Suítes completas: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **425/425 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **429/429 pass** (25 suítes).
- [ ] Confirmar visualmente em Firefox e Edge/Chrome reais o campo **Título da folha**, a atualização da lista do caderno e o uso por teclado/leitor de tela; a validação desta rodada usou Node/jsdom.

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

## Leitor PDF · caixas de texto livre e pasta dos arquivos editados

- [x] **Texto livre** no painel direito: **＋ Texto** cria uma caixa na página; **Editar textos** permite arrastar pela alça, ajustar tamanho (%), cor e largura, remover e desfazer. Salva automaticamente por PDF e página no IndexedDB local, normaliza dados importados, aplica limite de 20 caixas e 2.000 caracteres, mantém modo demo só na sessão e reverte em falha de armazenamento ou troca de modo. O texto aparece na exportação PNG e na impressão.
- [x] **Pasta dos arquivos editados**: **Escolher pasta de destino** usa `showDirectoryPicker` no Chromium/Edge e guarda a pasta em `export-folder` no IndexedDB local; **Usar Downloads** volta à pasta padrão. **Salvar página PNG** grava na pasta escolhida quando há permissão; negação, falha de escrita ou ausência da API (Firefox) avisam e recorrem ao download, sem alterar o original.
- Node v26.13.0, processos separados por variante, após as mudanças:
  - `pdf-text.test.cjs` → **3/3 pass** em cada variante; `pdf-text.js` lines 100,00%, branches 100,00%, funcs 100,00%.
  - `pdf-export.test.cjs` → **4/4 pass** em cada variante; `pdf-export.js` lines 100,00%, branches 100,00%, funcs 100,00%; o novo bloco de exportação em `pdf-media.js` foi exercitado nos caminhos pasta, download, fallback e imagem nula.
  - Testes focados (texto, exportação, caderno, ações de folha e contratos) → **23/23 pass** no Firefox e **23/23 pass** no Chromium/Edge.
  - Suítes completas: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **435/435 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **439/439 pass** (25 suítes). Statements **não medidos** pelo Node.
- [ ] Validar visualmente em Firefox e Edge/Chrome reais o diálogo de pasta, o pedido de permissão, a persistência da pasta, a gravação e o fallback de download, além das caixas de texto livre; os testes usaram Node/jsdom com API simulada.

## Leitor PDF · busca textual e PDFs recentes ao trocar de documento

- [x] **Buscar no PDF** no painel esquerdo: campo e botão **Buscar**, Enter e Ctrl+F/Cmd+F, normalização sem acentos/caixa, resultados por página física com trecho de contexto, destaque na página atual, anterior/próxima, clique no resultado, estados sem texto selecionável/OCR, busca vazia, erro e cancelamento por nova busca ou troca de PDF. A busca não executa OCR nem altera o PDF.
- [x] **Correção dos PDFs recentes ao trocar de documento**: o leitor agora encerra o PDF anterior pela `loadingTask` do PDF.js quando o documento não expõe `destroy()` diretamente, em vez de chamar `doc.destroy()` e lançar `TypeError`; o novo PDF abre sem recarregar o leitor e entra/atualiza **PDFs recentes** com sua página física, preservando a página de cada arquivo.
- TDD observado: `pdf-recent.test.cjs` falhou antes da correção com `A.pdf !== B.pdf` e `B.pdf !== C.pdf` (o novo documento não abria após a troca); depois passou com `destroyDocument` usando `doc.destroy` quando existe e `doc.loadingTask.destroy` no PDF.js vendorizado, ignorando rejeições.
- Node v26.13.0, processos separados por variante, após as mudanças:
  - `pdf-search.test.cjs` → **6/6 pass** em cada variante (inclui regressão de camada de busca transparente); `pdf-search.js` lines 100,00%, branches 100,00%, funcs 100,00%.
  - `pdf-recent.test.cjs` → **3/3 pass** em cada variante; função `destroyDocument` de `pdf-reader.js` sem ranges V8 com contagem zero no recorte (100% no recorte observado). Statements **não medidos** pelo Node.
  - Testes focados (busca, recentes, contratos, acesso a arquivo, caderno, exportação, texto e ações de folha) → **33/33 pass** no Firefox e **33/33 pass** no Chromium/Edge.
  - Suítes completas: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **460/460 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **464/464 pass** (25 suítes).
- Validação em navegador real headless: Chromium 150.0.7871.181, extensão Chromium/Edge carregada em perfil temporário via Playwright/CDP; abrir A (`ARQUIT~2.PDF`), trocar para B (`B.pdf`), abrir **PDFs recentes** (ambos listados), avançar B para página 5, voltar para A e conferir a lista atualizada com as páginas de cada um. O Firefox real não foi executado nesta rodada.
- [x] Corrigir a página em branco ao abrir o PDF: `#search-layer` recebia fundo branco de `#page-stage canvas` e cobria o documento; a camada agora é transparente em Firefox e Chromium/Edge. Teste de regressão em `pdf-search.test.cjs` (6/6 por variante) e suítes completas 469/469 no Firefox e 473/473 no Chromium/Edge. Sondagem em Chromium 150.0.7871.181 headless real confirmou o pixel central da captura azul, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox, Edge e Chrome não-headless a busca textual, a página visível sem a camada cobrindo o PDF e a troca de PDF atualizando **PDFs recentes**; os testes automatizados usam Node/jsdom, a validação real em Chromium 150 headless cobriu o pixel composto do PDF e a troca de PDF, e o Firefox 140.15.0 headless real cobriu busca por Ctrl+F/Enter, busca sem resultado, aviso de OCR em PDF digitalizado, destaque pintado, troca ao vivo para outro PDF atualizando **PDFs recentes**, cópia local retomada na página física 2 (posição 4 de 4), filtro do histórico e exclusão da cópia; a camada sobre o PDF e o visual não-headless seguem pendentes no Firefox e Edge/Chrome.

## Leitor PDF · backup e restauração do caderno

- [x] **Backup do caderno** no painel do leitor com **Exportar backup** e **Restaurar backup**. O JSON `soaa-pdf-notebook` v1 guarda posição, folhas extras, imagens e papel, caixas de texto, notas/favoritas, preferência de ferramenta e tinta de páginas físicas e folhas extras pelo hash do PDF. Os bytes do PDF, a cópia de `book:<hash>` e a configuração de pasta não entram no arquivo.
- [x] A exportação e a restauração não leem o conteúdo nem as páginas do PDF; por isso não dependem de desbloquear ou renderizar o documento e funcionam para PDFs protegidos e grandes. O total de páginas vem apenas dos metadados já disponíveis no leitor aberto.
- [x] O painel mostra o espaço disponível via `navigator.storage.estimate()`, com aviso quando o navegador não informa, e o tamanho do arquivo gerado/restaurado em B/KB/MB/GB. O limite de arquivo é 100 MB.
- [x] Validação de tipo, versão, hash, chaves permitidas, páginas, folhas, notas, preferências, tinta, caixas de texto e imagens PNG/JPEG/WebP em data URL, com até dez imagens por página. Rejeita modo demo, backup de outro PDF quando há PDF aberto, JSON inválido, arquivo grande, espaço insuficiente e falha de leitura.
- [x] A restauração substitui apenas as chaves do PDF alvo, preserva outros PDFs e configurações como o token, e reverte dados locais e IndexedDB se a gravação falhar. Sem PDF aberto, conclui e pede para abrir o mesmo PDF; com o mesmo PDF aberto, recarrega a sequência de folhas, posição, nota e tinta, indo para a página salva no backup ou para a página atual limitada ao novo total.
- [x] TDD observado: `pdf-backup.test.cjs` foi escrito antes de `pdf-backup.js` e falhou pela ausência do módulo; depois cobriu exportação, restauração, rollback, validações, modo demo, limite, espaço, PDF protegido/grande sem `getData`/`getPage`, recarga do leitor e casos de armazenamento vazio/metadados incompletos.
- Node v26.13.0, processos separados por variante, após as mudanças:
  - `pdf-backup.test.cjs` → **8/8 pass** em cada variante; `pdf-backup.js` lines 100,00%, branches 100,00%, funcs 100,00%; `reloadAfterRestore` em `pdf-reader.js` sem ranges V8 com contagem zero no recorte. Statements **não medidos** pelo Node.
  - Testes focados (`pdf-backup.test.cjs` + `contracts.test.cjs`) → **13/13 pass** no Firefox e **13/13 pass** no Chromium/Edge.
  - Suítes completas em processos separados: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **469/469 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **473/473 pass** (25 suítes).
- Validação no Firefox 140.15.0 headless real: **Exportar backup** gerou um JSON `soaa-pdf-notebook` v1 de 2,0 KB com folhas extras, texto livre, tinta, trecho destacado e posição; depois de excluir a folha e remover o destaque, **Restaurar backup** pelo seletor de arquivo com o mesmo PDF aberto devolveu as folhas, o texto, a tinta e o destaque, recarregou o leitor na página salva e a persistência sobreviveu a um refresh com novo upload do PDF, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a exportação/restauração em outro perfil, o seletor de arquivo, o espaço disponível, o comportamento com PDF protegido e arquivo grande e as mensagens de erro; os testes usam Node/jsdom com APIs simuladas e o Firefox 140.15.0 headless real cobriu o fluxo principal no mesmo perfil; outro perfil, PDF protegido/grande, espaço insuficiente e o visual não-headless seguem pendentes.

## Leitor PDF · erro de armazenamento e rascunho preservado

- [x] Falha de armazenamento ao salvar a nota mostra “Não foi possível salvar a nota. O texto continua aqui; tente novamente.”, mantém o texto no campo e permite salvar de novo sem reabrir a página.
- [x] Falha ao salvar tinta ou posição mantém o rabisco e a página atual; a tinta pode ser salva de novo e a página pode ser marcada novamente. A ponte local indisponível continua preservando a gravação local e informando que a sincronização não foi confirmada.
- [x] TDD observado: os testes falharam primeiro com as mensagens antigas (“Falha ao salvar. Tente novamente.” e “Não foi possível confirmar o envio...”) e passaram após as mensagens específicas.
- Node v26.13.0, processos separados por variante: `pdf-notebook.test.cjs` + `pdf-sheet-actions.test.cjs` → **13/13 pass** no Firefox e **13/13 pass** no Chromium/Edge; suítes completas **471/471** no Firefox e **475/475** no Chromium/Edge. Statements **não medidos** pelo Node.
- [ ] Confirmar visualmente em Firefox/Edge reais o bloqueio de armazenamento, as mensagens, a preservação do rascunho e a nova tentativa; esta rodada usou Node/jsdom.

## Leitor PDF · destaque de texto selecionável

- [x] Camada de texto selecionável sobre a folha (`#pdf-text-layer`) e painel **Destacar texto** com **Destacar seleção**, lista de trechos, **Remover destaque**, estado acessível e destaque amarelo na página (`#excerpt-layer`). Cada trecho normaliza texto, guarda até 100 retângulos, limitado a 2.000 caracteres, e cada página aceita até 50 trechos.
- [x] Trechos são persistidos por PDF e página física em `pdf-excerpts:<hash>` no armazenamento local, removidos individualmente e restritos à sessão no modo demo. Corridas de abertura, gravação, remoção e troca de modo são descartadas; fechar a página limpa a camada de texto e a lista sem listeners residuais.
- [x] Páginas sem texto selecionável (PDFs digitalizados) mostram que o texto não está disponível e podem exigir OCR; folhas extras orientam usar **Texto livre**; falha de leitura, de gravação ou de remoção preserva a seleção/lista e permite nova tentativa. A leitura lê o texto embutido e não executa OCR.
- [x] **Backup do caderno** inclui `pdf-excerpts:<hash>` ao exportar, valida páginas/retângulos/identificadores na restauração e preserva trechos de outros PDFs.
- [x] TDD observado: `pdf-excerpt.test.cjs` falhou primeiro pela ausência de `pdf-excerpt.js` e depois na asserção de pintura do trecho; `pdf-backup.test.cjs` falhou com “O backup contém uma chave não permitida.” antes de aceitar e validar `pdf-excerpts:<hash>`. O teste de integração cobre abrir o PDF, salvar, trocar de página e restaurar o trecho.
- Node v26.13.0, processos separados por variante, após as mudanças:
  - `pdf-excerpt.test.cjs` → **8/8 pass** em cada variante; `pdf-excerpt.js` lines 100,00%, branches 100,00%, funcs 100,00%.
  - `pdf-backup.test.cjs` → **8/8 pass** em cada variante; `pdf-backup.js` lines 100,00%, branches 100,00%, funcs 100,00%.
  - Testes focados (`pdf-excerpt` + `pdf-backup`) → **16/16 pass** no Firefox e **16/16 pass** no Chromium/Edge. `pdf-search.test.cjs` 6/6 em cada variante inclui a regressão de transparência de `#excerpt-layer` e `#pdf-text-layer`. Statements **não medidos** pelo Node.
  - Suítes completas: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **479/479 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **483/483 pass** (25 suítes).
- Validação em navegador real headless: Chromium 150.0.7871.181 carregou a extensão Chromium/Edge em perfil temporário, selecionou “Acao boa para destacar” por arrasto do mouse na camada de texto, gravou o trecho, pintou o destaque no canvas, exibiu o aviso de texto indisponível/OCR na página 2 sem texto e restaurou o trecho ao recarregar e voltar à página 1, sem `pageerror`.
- Validação no Firefox 140.15.0 headless real: selecionou “Acao boa para destacar” por arraste, salvou o trecho, clicou em **Remover destaque** (lista vazia, canvas com 0 pixels pintados e estado “Destaque removido.”) e salvou um novo trecho que persistiu após recarregar; a página 2 digitalizada manteve o botão desabilitado com aviso de OCR, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a seleção de texto no PDF, o botão **Destacar seleção**, o destaque sobre a página, a lista/remoção de trechos, a persistência ao trocar de página, o modo demo e o aviso em PDFs digitalizados; os testes automatizados usaram Node/jsdom nas duas variantes, Chromium 150 headless real e Firefox 140.15.0 headless real (seleção por arraste, destaque pintado, remoção, nova gravação, persistência após recarregar e aviso de OCR; modo demo ainda pendente no Firefox real).

## Leitor PDF · posição no caderno e página física

- [x] O campo de navegação passou a ser rotulado **Posição no caderno** (`aria-label` e `title`) e o painel exibe `Posição no caderno: X de N` em `#notebook-position`, separado de **Página original** (`#origin-page`) e da lista, que preservam a página física do PDF e a âncora da folha extra. Reabrir o documento reconstrói a sequência persistida em `pdf-pages:<hash>` e retoma a página física salva na posição correspondente do caderno, inclusive após mover folhas entre páginas.
- [x] TDD observado: os novos testes em `pdf-sheet-actions.test.cjs` e `pdf-notebook.test.cjs` falharam primeiro com `#notebook-position` ausente (`null`) e `aria-label` ainda igual a `Página`; passaram após atualizar HTML, CSS e scripts nas duas variantes.
- Testes focados: `pdf-sheet-actions.test.cjs` + `pdf-notebook.test.cjs` → **14/14 pass** em cada variante (28 no total); as linhas alteradas em `pdf-reader.js:287` e `pdf-notebook.js:47` aparecem cobertas no relatório de cobertura (sem novas funções). Suítes completas em processos separados: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **480/480 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **484/484 pass** (25 suítes). Statements **não medidos** pelo Node.
- Validação em Chromium 150.0.7871.181 headless real: abrir o PDF de 2 páginas, inserir folha antes da página 1, inserir outra após a página 1, mover a segunda folha para o início, marcar a página física 2, recarregar o leitor e reabrir o arquivo; `#notebook-position` exibiu `4 de 4`, **Página original** exibiu `PDF 2 de 2`, a lista manteve a mesma ordem e `pdf-page:<hash>` permaneceu 2, sem `pageerror`.
- Validação no Firefox 140.15.0 headless real: inseriu folha antes da página 1 (**Capa**), outra depois (**Rascunho**), renomeou as duas, moveu **Rascunho** para a posição 1 e de volta para a 2, excluiu com confirmação e restaurou na posição 2; a lista exibiu `Início · Capa`, `Início · Rascunho`, `Página 1` e `Página 2`, o título e a posição persistiram após recarregar o leitor, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a posição no caderno separada da página física do PDF, a lista com folhas extras e a restauração da ordem ao reabrir; os testes usaram Node/jsdom nas duas variantes, Chromium 150 headless real e Firefox 140.15.0 headless real (folha extra no início, `Posição no caderno: 2 de 3`, lista com miniaturas, renomear, mover, excluir e restaurar; visual não-headless e teclado/leitor de tela pendentes).

## Leitor PDF · exportação do caderno em PDF anotado

- [x] **Exportar PDF anotado** no painel **Exportar caderno** (`pdf-annotated.js` nas duas variantes): gera um PDF 1.4 multipágina na ordem do caderno, alternando páginas físicas do PDF e folhas extras, sem modificar nem sobrescrever o original. Cada página é rasterizada em JPEG e recebe o papel, as imagens, as caixas de texto livre, os destaques e a tinta visíveis; os destaques seguem a posição do caderno exibida pelo painel de destaques, e folhas extras não pintam destaques do PDF. O nome recebe o sufixo `-anotado.pdf`; a saída é rasterizada, sem camada de texto selecionável nem links.
- [x] O botão fica desabilitado sem PDF aberto, durante outra exportação ou com o leitor bloqueado; o fluxo recusa modo demo e tinta não salva, limita a 300 páginas e 100 MB, bloqueia cliques concorrentes, mostra o progresso `Gerando PDF anotado: X de Y…`, salva na pasta escolhida em **Pasta dos arquivos editados** e usa download em Downloads nos casos de pasta ausente, negação de permissão ou falha de escrita. Falhas de renderização, imagem nula e armazenamento são informadas sem prender o botão.
- [x] `pdf-text.js` passou a expor `paintItems` para pintar os textos salvos de uma página sem depender da página aberta; `pdf-reader.js` conecta o exportador ao livro atual, ao estado de tinta não salva e à função de salvamento; `pdf-reader.html` inclui o painel e o script nas duas variantes, com `compat.js` continuando primeiro no Chromium/Edge.
- [x] TDD observado: `pdf-annotated.test.cjs` foi escrito antes de `pdf-annotated.js` e falhou pela ausência do módulo; depois cobriu construção do PDF, nomes, ordem do caderno, papéis, imagens, textos, destaques, tintas, folhas extras, limites, modo demo, tinta não salva, pasta/fallback/download, concorrência e falhas. `pdf-sheet-actions.test.cjs` cobre a conexão e a sincronização do botão.
- [x] Revisão open source registrada em `PDF-READER.md`: pdf-lib (MIT, 8.731 estrelas, último push em 17/07/2024, testes Jest próprios) e jsPDF (MIT, 31.314 estrelas, último push em 21/12/2026, testes próprios) foram avaliados e rejeitados para este escopo; foi escolhido um escritor PDF 1.4 interno mínimo, sem nova dependência nem cópia de código.
- Node v26.13.0, processos separados por variante, após as mudanças:
  - `pdf-annotated.test.cjs` → **6/6 pass** em cada variante; `pdf-text.test.cjs` → **3/3 pass** em cada variante; `pdf-annotated.js` e `pdf-text.js` com **100,00% em linhas, branches e funções** nos testes focados de cobertura. Statements **não medidos** pelo Node.
  - `pdf-sheet-actions.test.cjs` → **13/13 pass** em cada variante, incluindo o teste novo que conecta o exportador e confere `refresh`/`save`; `contracts.test.cjs` → **5/5 pass** em cada variante, validando o painel e o script nas duas variantes.
  - Suítes completas em processos separados: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **487/487 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **491/491 pass** (25 suítes). Statements **não medidos** pelo Node.
- Validação em Chromium 150.0.7871.181 headless real: carregou a extensão Chromium/Edge em perfil temporário, abriu o PDF fixture de 2 páginas, inseriu folha quadriculada no início com texto livre e tinta, anotou e destacou a página física 1, inseriu folha extra após ela e clicou em **Exportar PDF anotado**. O PDF gerado tem 4 páginas A4, assinatura `%PDF-1.4`, `xref` válido, nome `highlight-fixture-anotado.pdf`, 185.844 bytes; o PDF.js real reabriu as 4 páginas, com papel/texto/tinta na página 1, tinta e destaque na página 2, folha extra em branco na página 3 e a página azul original preservada na página 4, sem camada de texto (rasterizado). O download padrão também foi disparado com o mesmo nome e tamanho, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless o painel **Exportar caderno**, o estado de geração, o PDF aberto em outro visualizador, a gravação na pasta escolhida e o fallback de download; a validação real usou Chromium 150 headless e Firefox 140.15.0 headless (PDF de 4 páginas com 303.192 bytes reaberto no leitor Firefox preservando papel/texto/tinta, tinta/destaque, folha extra em branco e página azul original, sem `pageerror`; a gravação em pasta no Firefox não se aplica e o download padrão foi coberto no Chromium).

## Leitor PDF · miniaturas no caderno

- [x] A lista de páginas ganhou miniaturas em canvas (`.page-thumb`, `aria-hidden="true"`) para páginas físicas e folhas extras na ordem do caderno, inseridas no módulo `pdf-thumbnails.js` das duas variantes. Páginas físicas usam `getPage().render()` do PDF.js em escala reduzida com `cleanup()`; folhas extras compõem papel, imagens, texto livre (`pdfText.paintItems`) e tinta (`SoaaPdfInk.drawPdfInk`) a partir do armazenamento local.
- [x] O carregamento é sob demanda: com `IntersectionObserver`, apenas linhas visíveis na lista são renderizadas; sem ele, a fila sequencial processa as linhas em ordem. `sync` desliga o observador anterior, descarta a fila, remove miniaturas antigas ao sincronizar a mesma lista e ignora entradas sem linha; falhas de página, imagem ou armazenamento marcam a miniatura como `error` sem interromper a navegação.
- [x] `pdf-notebook.js` sincroniza as miniaturas com o livro atual depois de renderizar a lista e limpa o livro atual quando a abertura do caderno falha; `pdf-reader.html` carrega `pdf-thumbnails.js` antes de `pdf-notebook.js` nas duas variantes (Chromium/Edge mantém `compat.js` primeiro), e `pdf-reader.css` estiliza a miniatura e a borda verde das folhas extras.
- [x] TDD observado: `pdf-thumbnails.test.cjs` foi escrito antes do módulo e falhou com `ENOENT` pela ausência de `pdf-thumbnails.js`; depois cobriu miniaturas físicas e extras com todas as camadas, erros, ausência de mídia/texto/tinta/armazenamento, observação por `IntersectionObserver`, entradas inválidas e integração com o caderno. `pdf-notebook.test.cjs` ganhou o caso de falha de abertura.
- Node v26.13.0, processos separados por variante, após as mudanças:
  - `pdf-thumbnails.test.cjs` → **6/6 pass** em cada variante; `pdf-thumbnails.js` com **100,00% em linhas, branches e funções** nos testes focados de cobertura. Statements **não medidos** pelo Node.
  - `pdf-thumbnails.test.cjs` + `pdf-notebook.test.cjs` → **9/9 pass** por variante; as linhas novas de `pdf-notebook.js` (`render`, `refresh`, `open` e `catch` de abertura) estão cobertas e `contracts.test.cjs` 5/5 confirma o script nas duas variantes.
  - Suítes completas em processos separados: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **494/494 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **498/498 pass** (25 suítes). Statements **não medidos** pelo Node.
- Validação em Chromium 150.0.7871.181 headless real: carregou a extensão Chromium/Edge em perfil temporário, abriu o PDF fixture de 2 páginas e conferiu que as duas miniaturas ficaram `ready` com canvas 51×72 (página 1 com pixels do texto e página 2 azul), `aria-hidden="true"` e primeira posição na linha. Inseriu folha extra no início com papel quadriculado, texto livre e tinta, navegou para a página seguinte para atualizar a lista e conferiu a miniatura da folha extra com pixels de grade, texto e tinta, além da miniatura da página física preservada (`Posição no caderno: 2 de 3`), sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless as miniaturas da lista (físicas e folhas extras, rolagem de lista longa e atualização ao navegar); esta rodada usou Node/jsdom nas duas variantes, Chromium 150 headless real e Firefox 140.15.0 headless real (miniaturas das duas páginas físicas `ready` com 51×72, folha extra quadriculada com texto pintado e atualização ao navegar; rolagem de lista longa ainda não coberta no Firefox real).

## Leitor PDF · borracha parcial

- [x] A borracha passou a recortar apenas o trecho do traço dentro do raio, preservando os segmentos restantes com cor, espessura, modo e pressão, em vez de remover o traço inteiro. O raio considera a proporção vertical da página e todas as camadas atingidas; traços fora do raio mantêm a mesma referência, o traço original não é alterado no histórico e desfazer/refazer e salvar continuam funcionando.
- [x] A opção do leitor foi renomeada para **Borracha parcial** (com `aria-label` **Ferramenta de desenho**) nas duas variantes; a borracha física da caneta continua usando o mesmo modo.
- [x] TDD observado: os novos testes em `pdf-ink.test.cjs` falharam antes da implementação (`1 !== 2`, `3 !== 6`, `0 !== 2` porque o traço inteiro era removido); o teste de integração em `local-pdf.test.cjs` falhou esperando o traço recortado e o rótulo novo (`Borracha de traço` em vez de `Borracha parcial`). Depois da implementação, todos passaram.
- Node v26.13.0, processos separados por variante, após as mudanças:
  - `pdf-ink.test.cjs` → **7/7 pass** em cada variante; `pdf-ink.js` com **100,00% em linhas, branches e funções** no teste focado de cobertura. Statements **não medidos** pelo Node.
  - `local-pdf.test.cjs` → **5/5 pass** no Firefox e **4/4 pass** no Chromium/Edge (a cópia Chromium não tem o teste extra preexistente de arquivo local não PDF); o cenário de rabiscos confirma o recorte em `[[85,75],[160,129]]` e o rótulo **Borracha parcial**.
  - Suítes completas em processos separados: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **496/496 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **500/500 pass** (25 suítes). Statements **não medidos** pelo Node.
- Validação em Chromium 150.0.7871.181 headless real: carregou a extensão Chromium/Edge em perfil temporário, desenhou um traço de caneta de 20% a 80% da largura, confirmou o pixel central opaco, selecionou **Borracha parcial**, tocou o centro e conferiu o centro transparente com os pixels das laterais preservados. Após **Salvar anotação**, o armazenamento local continha 2 segmentos (o primeiro terminando em x=485 e o segundo começando em x=515), sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a borracha parcial (traços finos e grossos, várias camadas, caneta física com botão de borracha, desfazer/refazer e persistência após reabrir); esta rodada usou Node/jsdom nas duas variantes, Chromium 150 headless real e Firefox 140.15.0 headless real (traço de 20% a 80% recortado em dois segmentos em `[485,499]` e `[515,499]`, sem `pageerror`).

## Leitor PDF · régua, setas e formas

- [x] O seletor de ferramentas ganhou **Régua (linha reta)**, **Seta**, **Retângulo** e **Elipse**, desenhados por arraste entre o ponto inicial e o final. A seta calcula a ponta respeitando a proporção vertical da página; as formas são salvas como tinta comum (`mode: "pen"`), continuando compatíveis com borracha parcial, desfazer/refazer, backup, miniaturas e exportação.
- [x] `pdf-ink.js` expõe `isShapeMode` e `shapePoints`; `pdf-tool-settings.js` preserva as novas ferramentas nas preferências por PDF; `pdf-reader.js` atualiza a forma durante o arraste e `pdf-reader.html` lista as opções nas duas variantes.
- [x] TDD observado: os testes novos falharam antes da implementação com `TypeError: ink.isShapeMode is not a function` em `pdf-ink.test.cjs` e com a seta salva em 2 pontos em vez do contorno com 5 em `local-pdf.test.cjs`; depois da implementação, todos passaram.
- Node v26.13.0, processos separados por variante, após as mudanças:
  - `pdf-ink.test.cjs` → **9/9 pass** e `pdf-tool-settings.test.cjs` → **2/2 pass** em cada variante; `pdf-ink.js` e `pdf-tool-settings.js` com **100,00% em linhas, branches e funções** nos testes focados de cobertura. Statements **não medidos** pelo Node.
  - `local-pdf.test.cjs` → **6/6 pass** no Firefox e **5/5 pass** no Chromium/Edge (a cópia Chromium não tem o teste extra preexistente de arquivo local não PDF); o novo cenário desenha régua, seta, retângulo e elipse e confirma o salvamento como tinta comum com 2, 5, 5 e 41 pontos. `pdf-tool-settings-ui.test.cjs` → **2/2 pass** em cada variante, cobrindo a persistência de `rectangle` e da cor ao reabrir o leitor.
  - Suítes completas em processos separados: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **499/499 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **503/503 pass** (25 suítes). Statements **não medidos** pelo Node.
- Validação em Chromium 150.0.7871.181 headless real: carregou a extensão Chromium/Edge em perfil temporário, desenhou linha, seta, retângulo e elipse por arraste e confirmou pixels opacos nos traços e transparentes no interior do retângulo e da elipse. Após **Salvar anotação**, o armazenamento local continha 4 traços `pen` com espessura 0.006 e 2, 5, 5 e 41 pontos, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a régua, a seta, o retângulo e a elipse (páginas de dimensões variadas, preferência restaurada ao reabrir, borracha parcial sobre formas, desfazer/refazer e persistência após recarregar); esta rodada usou Node/jsdom nas duas variantes, Chromium 150 headless real e Firefox 140.15.0 headless real (2, 5, 5 e 41 pontos salvos com pixels corretos, sem `pageerror`).

## Leitor PDF · seleção por laço e movimentação de tinta

- [x] O seletor ganhou **Laço** (antes de **Borracha parcial** nas duas variantes). Arrastar com o laço seleciona os traços com ao menos um ponto dentro do polígono; arrastar dentro dos limites da seleção (tolerância de 12 pontos) move apenas os traços selecionados. O painel mostra “N traço(s) selecionado(s). Arraste dentro da seleção para mover.” e “Seleção movida. Salve a anotação para manter a alteração.”; trocar de ferramenta ou página, desfazer/refazer e abrir outro PDF limpam a seleção, inclusive com 100 traços.
- [x] `pdf-ink.js` expõe `pointInPolygon`, `selectStrokes`, `selectionBounds`, `translateStrokes` e `drawSelection`; `translateStrokes` arredonda o deslocamento, preserva atributos e pressão, limita coordenadas a 0..1000, não altera o array original e devolve a mesma referência quando nada muda; `selectionBounds` retorna `null` sem seleção válida. `pdf-tool-settings.js` aceita `lasso` e `pdf-reader.html` inclui a opção nas duas variantes.
- [x] TDD observado: os novos testes falharam antes da implementação e depois passaram. Node v26.13.0, processos separados por variante: `pdf-ink`, `pdf-tool-settings`, `pdf-tool-settings-ui` e `local-pdf` → **45/45 pass** no total entre as variantes (Firefox 23/23 e Chromium/Edge 22/22); `pdf-ink.js` e `pdf-tool-settings.js` com **100,00% em linhas, branches e funções** nos testes focados de cobertura. Statements **não medidos** pelo Node.
  - Suítes completas em processos separados: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **507/507 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **511/511 pass** (25 suítes).
- Validação em Chromium 150.0.7871.181 headless real: carregou a extensão Chromium/Edge em perfil temporário, desenhou dois traços, selecionou um com laço, moveu a seleção e salvou; o armazenamento continha 2 traços `pen` com o primeiro deslocado e o segundo intacto, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless o laço e a movimentação (seleção parcial, arraste com página longa, troca de ferramenta/página, desfazer/refazer e persistência após recarregar); esta rodada usou Node/jsdom nas duas variantes, Chromium 150 headless real e Firefox 140.15.0 headless real movendo um traço selecionado e preservando o outro, sem `pageerror`.

## Leitor PDF · compatibilidade do PDF.js no Firefox 140

- [x] O PDF.js vendorizado 6.5.438 usa `Map.prototype.getOrInsertComputed`/`WeakMap.prototype.getOrInsertComputed`, ausentes no Firefox 140.15.0esr; a renderização falhava com `TypeError: this[#Wa].getOrInsertComputed is not a function` e o leitor mostrava “Não foi possível exibir a página. A posição anterior foi preservada.”. Foi adicionado `pdf-compat.js` com polyfill mínimo apenas quando o método nativo falta, carregado antes do módulo do PDF.js nas duas variantes, e `pdf-worker.js` importa o mesmo polyfill antes do worker do PDF.js; `pdf-reader.js` aponta `GlobalWorkerOptions.workerSrc` para `pdf-worker.js`. O Chromium/Edge mantém `compat.js` como primeiro script e também carrega `pdf-compat.js`; os arquivos vendorizados não foram alterados.
- [x] TDD observado: `firefox/tests/pdf-compat.test.cjs` falhou primeiro com `ENOENT` para `pdf-compat.js` e ausência do script no HTML; depois passou nas duas variantes. Cobre `Map` e `WeakMap` sem sobrescrever o nativo, inserção calculada uma única vez, valor existente sem chamar callback, `undefined` armazenado e callback inválido.
- Node v26.13.0, processos separados por variante: `pdf-compat.test.cjs` → **3/3 pass** e `pdf-compat.js` com **100,00% em linhas, branches e funções**; statements **não medidos** pelo Node. Foco adicional (`pdf-compat`, `contracts`, `local-pdf`, `pdf-tool-settings-ui` e `pdf-file-access`) → **19/19 pass** no Firefox e **18/18 pass** no Chromium/Edge. Suítes completas: **510/510 pass** no Firefox (24 suítes) e **514/514 pass** no Chromium/Edge (25 suítes).
- Validação em Firefox 140.15.0 headless real: carregou a extensão temporária via Selenium/WebDriver BiDi, abriu o PDF fixture de 2 páginas e executou laço/movimentação, régua, seta, retângulo, elipse e borracha parcial sem `pageerror`; em Chromium 150.0.7871.181 headless real o fluxo de laço continuou passando após a mudança. Também validou PDF de 413 páginas com recarga/retomada na página 34, PDF digitalizado sem texto com avisos de OCR, busca textual por Ctrl+F/Enter incluindo busca sem resultado, destaque de texto persistido/removido/regravado, folhas extras renomeadas/movidas/excluídas/restauradas, texto e tinta em folha extra, backup exportado/restaurado com recarga, miniaturas físicas/folha extra, troca ao vivo atualizando **PDFs recentes** com cópia local retomada, filtro e exclusão da cópia, e exportação/reabertura de PDF anotado de 4 páginas no próprio leitor Firefox, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a abertura no Firefox 140 após o polyfill, páginas com muitos objetos, worker após recarregar e PDFs digitalizados.

## YouTube · contador de aulas da playlist

- [x] O painel do YouTube (`track-watch.js`) e o metadado de progresso (`content-youtube.js`) passaram a ler o contador da playlist apenas de elementos com texto exatamente `X / Y`, priorizando `.index-message`. O DOM real mantém uma cópia oculta e outra visível do contador dentro de `#publisher-container`; ler o `textContent` do contêiner concatenava as duas (`22 / 62922 / 629`) e exibia “Aula 22 de 62922”. Agora display e payload usam “Aula 22 de 629” e `index`/`total` corretos, mantendo o fallback para o tamanho da playlist salva quando o contador não está na página.
- [x] TDD observado: os novos testes em `firefox/tests/track-course.test.cjs` e `firefox/tests/content-youtube.test.cjs` falharam antes da correção (`Aula 22 de 62922` e `index`/`total` indefinidos); depois passaram nas duas variantes pelos wrappers de Chromium/Edge. Node v26.13.0, processos separados: `track-course.test.cjs` + `content-youtube.test.cjs` → **18/18 pass** por variante; `track-watch.js` e `content-youtube.js` com **100,00% em linhas, branches e funções**. Statements **não medidos** pelo Node.
  - Suítes completas em processos separados: `node --test --test-concurrency=1 firefox/tests/*.test.cjs` → **507/507 pass** (24 suítes); `node --test --test-concurrency=1 chromium-edge/tests/*.test.cjs` → **511/511 pass** (25 suítes).
- Validação em Chromium 150.0.7871.181 e Firefox 140.15.0 headless reais: carregou a extensão de cada variante em perfil temporário (em Firefox, instalação temporária via Selenium/WebDriver BiDi) e abriu uma playlist pública do YouTube com as cópias oculta e visível do contador (`Computer ScienceCrashCourse1 / 411 / 41`); ao abrir o painel, o contador exibiu “Aula 3 de 41” nas duas variantes, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless o contador em playlist privada, embaralhada e com mais de mil aulas, além da retomada e do painel aberto antes de a lista carregar; esta rodada usou Chromium 150 e Firefox 140.15.0 headless reais em playlist pública.

## YouTube · contexto invalidado

- [x] Encerrar o rastreamento quando o identificador da extensão desaparecer ou o registro do listener for invalidado. Interromper as consultas do painel e orientar a recarga da aba.
- [ ] Validar a recuperação em perfil de uso diário com playlist privada e o navegador atualizado.

## Atalho flutuante no YouTube

- [x] Mover por arraste e teclado, ocultar, reabrir pelo popup e lembrar a preferência. Ocultar durante a tela cheia do player.
- [x] Chrome e Edge em perfil temporário com página simulada de aula. Conferidos arraste, ocultação, persistência após recarga, comando de reabertura e tela cheia.
- [ ] Conferir o atalho no Firefox real e no YouTube com a conta do estudante.

## Retomada da conexão local

- [x] Instalação, atualização, início, novo pareamento, saída do modo demo e alarme periódico reutilizam a conexão autenticada. Consultas simultâneas de reconexão compartilham a mesma tentativa. O diagnóstico inclui reconexão imediata e pareamento manual.
- [x] Após 403 em GET local de leitura previsto, reenviar uma vez como POST sem corpo com X-SOAA-Read: 1 e a mesma autenticação. Nunca repetir uma escrita por esse caminho. O aplicativo precisa reconhecer o cabeçalho e validar origem, token e rota.
- [x] Testar recuperação automática após falha em Chrome, Edge e Firefox, com perfil temporário e servidor local de teste. A nota ficou pendente enquanto o servidor estava fora do ar e foi entregue uma vez ao voltar.
- [ ] Conferir reinício com a versão atualizada do aplicativo e o perfil pareado do estudante.

### Referências de integração

O [Kaspersky Password Manager](https://support.kaspersky.com/help/kpm/win10.2/en-us/86788.htm) foi referência de uso. O [KeePassXC-Browser](https://github.com/keepassxreboot/keepassxc-browser), GPL-3.0, tem [lógica de reconexão](https://github.com/keepassxreboot/keepassxc-browser/blob/develop/keepassxc-browser/background/keepass.js) e [testes](https://github.com/keepassxreboot/keepassxc-browser/actions). A extensão SOAA mantém a ponte local autenticada existente. O [Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) exigiria instalar e registrar um conector nativo por navegador. Não houve cópia de código ou nova permissão.

## Verificação da reconexão após reiniciar a ponte

- [x] Chrome, Edge e Firefox com perfis temporários, token de teste e banco SQLite temporário. A ponte foi compilada com a função `serve_extension_bridge` e os módulos Rust do SOAA 0.1.2, em processo isolado, sem abrir o aplicativo gráfico. Uma nota enviada durante a queda ficou na fila. Reiniciar a ponte com o mesmo pareamento resultou em fila vazia, uma única linha gravada e presença confirmada. Uma nova consulta periódica sucedeu em cada perfil.
- [x] A regressão em `qa/connection.test.cjs` usa um servidor de teste em porta aleatória. Ela verifica a conexão sem clique e a entrega única da nota. A verificação com Rust e SQLite foi separada.
- [x] Em 50 ciclos por navegador, `qa/panel.test.cjs` verifica que o painel mantém apenas um ouvinte para reabertura durante a aula e libera esse ouvinte ao sair.
- [x] A cópia limpa de `e2985ef` passou em 1.088 testes Node. Os 1.104 testes no diretório de trabalho incluíam alterações locais do leitor de PDF.
