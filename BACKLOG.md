# Backlog da extensão SOAA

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

- [ ] Adicionar seletor de curso e matéria no painel, carregado da lista do SOAA; permitir associar vídeo/playlist e confirmar visualmente o vínculo salvo.
- [ ] Adicionar campo opcional “por que parei”, relacionado à aula e ao foco atual, com persistência local e erro visível quando a ponte estiver indisponível.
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

- [ ] Fechar 100% statements/linhas/funções/branches do painel novo no recorte instrumentado e registrar número final por navegador.
  - 2026-03-26 (agente Codex/OpenCode, sessão atual): executado `node --test --experimental-test-coverage --test-concurrency=1 firefox/tests/content-youtube-panel.test.cjs` → 20/20 pass; cobertura do `firefox/content-youtube-panel.js`: lines 100.00%, branches 99.40%, funcs 100.00%, statements **não medido** (runner Node não reporta). Executado `node --test --experimental-test-coverage --test-concurrency=1 chromium-edge/tests/content-youtube-panel.test.cjs` → 20/20 pass; cobertura do `chromium-edge/content-youtube-panel.js`: lines 100.00%, branches 98.80%, funcs 100.00%, statements **não medido**. Observação: cópias do painel divergem (firefox sem guardas `if (opened)`/`if (!polling)` presentes no chromium-edge) — sincronização ainda pendente.
  - 2026-03-26 (continuação, mesmo agente): tarefa assumida — fechar branch restante do painel (`playlistTitle`) em `firefox/tests/content-youtube-panel.test.cjs` e sincronizar `chromium-edge/content-youtube-panel.js` com `firefox/content-youtube-panel.js` (remover guardas mortas/inalcançáveis via UI que impediam 100% de branches). Também diagnosticar `firefox/tests/content-pdf-gaps-otaia.test.cjs`, que passou 22/22 isolado (falha anterior na suíte completa a reproduzir).
- [ ] Confirmar cobertura de todos os comandos e ramos novos do background sem misturar execução concorrente dos harnesses Firefox/Chromium.
- [ ] Compilar e executar testes Rust do backend. O ambiente atual não encontrou `cl.exe`; registrar validação quando toolchain MSVC estiver disponível.
- [ ] Executar teste real de OAuth/token e dos endpoints HTTP com SOAA desktop em execução; mocks não substituem integração real.
- [ ] Carregar temporariamente no Firefox e Edge e testar: abrir, iniciar, pausar, retomar, anotar, desconectar/reconectar e navegar para fora do vídeo.
- [ ] Medir uso de memória do browser antes/depois de 50 navegações SPA e confirmar ausência de timer/listener acumulado.
- [ ] Atualizar as cópias nesta pasta após cada alteração feita no monorepo, antes de release.

## Próximas melhorias

- [ ] Exibir seletor contextual de curso/matéria no painel, com consulta à lista local e associação para vídeo/playlist sem navegar ao popup.
- [ ] Adicionar captura de “por que parei” e vincular a comentário da aula, matéria e foco ativo.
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
- [ ] Confirmar o envio para o SOAA Desktop conectado com o documento do usuário. O teste local usou dados sintéticos.
- [x] **Adicionar página** entre duas páginas. Questões na página 1, resolução na folha 2 e página original 2 na posição 3. Ver [critérios do caderno](PDF-READER.md).
- [x] **Preencher largura** ocupa 100% da área livre e acompanha o recolhimento das laterais.
- [ ] Personalizar títulos e mover ou remover folhas de resposta com recuperação.
- [ ] Validar pressão e mapeamento da Zinnia MT500 física conforme [roteiro do leitor](PDF-READER.md).
- [ ] Implementar o restante do caderno PDF e o painel flutuante de modo prova conforme [`PDF-READER.md`](PDF-READER.md).
