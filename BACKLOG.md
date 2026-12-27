# Backlog da extensão SOAA

Atualizado junto das duas variantes do pacote. Marque como concluído somente com teste ou evidência descrita.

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
- [x] Separar uma pasta para as extensões e documentar regras dos agentes.
- [x] Definir GPL-3.0-only para o pacote separado; manter a licença MIT do app principal.

## Em andamento / precisa de verificação final

- [ ] Fechar 100% statements/linhas/funções/branches do painel novo no recorte instrumentado e registrar número final por navegador.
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

TrackMyCourse foi avaliado como referência de produto. Não copiamos seu código: o painel e os fluxos de vínculo existentes do SOAA cobrem o primeiro marco, e importar código GPL externo adicionaria manutenção e acoplamento sem reduzir o escopo. A licença separada do pacote SOAA é GPL-3.0-only; isso é independente da licença declarada no app principal.

## Conta Semente · implementação local

- [x] Montar uma prévia na Biblioteca das duas variantes, seguindo a ordem de seleção e mantendo a primeira ocorrência de cada vídeo.
- [x] Exportar um JSON com uma trilha, IDs das playlists de origem e progresso zerado, sem modificar as listas existentes. A operação é local e não publica playlists no YouTube.
- [x] Executar os testes simulados de biblioteca e Conta Semente (52 aprovados). O recorte dos dois arquivos seed.js teve 100% de linhas, funções e ramificações com Node. A suíte de Conta Semente fica em firefox/tests/seed.test.cjs e exercita as duas variantes.
- [ ] Validar em Firefox e Edge reais e importar o JSON no SOAA. Conferir ordem, IDs de origem e preservação do progresso de aulas já estudadas.
- [ ] Integrar os arquivos locais da Biblioteca à publicação do código-fonte da extensão.
