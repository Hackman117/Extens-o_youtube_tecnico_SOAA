# Histórico de alterações

## Planejamento de aulas do dia

- Registrados os [requisitos e testes de aceite](AULAS-DO-DIA.md) para acompanhar playlists e vídeos por matéria e gerenciar a lista diária sem apagar o histórico.

## Leitor PDF · mover, excluir e recuperar folhas extras

- Folhas extras agora podem ser movidas para cima ou para baixo no caderno, inclusive cruzando páginas físicas, com a numeração original preservada no SOAA.
- **Excluir folha** pede confirmação antes de remover a folha do caderno; **Desfazer exclusão** restaura a folha na posição original com o mesmo identificador, mantendo tinta, nota e imagens locais. Em modo demo, tudo fica restrito à sessão.
- Falhas de armazenamento e mudança de modo preservam o caderno; os botões ficam desabilitados em páginas físicas, nos limites e durante outra operação.
- Validação: Node v26.13.0, processos separados por variante; `pdf-pages.js` 100% em linhas, branches e funções; novas interações cobertas por `pdf-sheet-actions.test.cjs` (11/11 em cada variante) e suítes completas com 421/421 no Firefox e 425/425 no Chromium/Edge; statements **não medidos** pelo runner Node. A validação visual em navegador real com teclado e leitor de tela permanece pendente.

## Firefox · leitor de PDF e botão na barra

- A extensão Firefox agora traz o leitor de PDF local com PDF.js vendorizado, caderno, tinta, imagens, folhas extras, histórico de PDFs e Modo prova, sem carregar `compat.js` e sem alterar o visualizador nativo de PDF local (`file:`).
- O popup Firefox ganhou **Abrir PDF local no leitor SOAA**, encaminha PDFs locais e materiais recentes `file:` para o leitor e trata falhas de serviço, retomada, salvamento de notas e abertura de páginas. PDF local não pede permissão `file://` nem injeção de script.
- O manifesto Firefox declara `action.default_area: "navbar"`, colocando o ícone na barra principal em instalações novas. O Firefox memoriza a posição por ID de extensão; perfis que já tinham a extensão podem precisar fixar o botão manualmente no menu de Extensões.
- Validação: suítes Node Firefox **414/414** e Chromium/Edge **418/418**; cobertura focada 164/164 com `popup.js` 100% em linhas/branches/funções e módulos `pdf-exam*`, `pdf-ink`, `pdf-pages` e `pdf-tool-settings` em 100%; sondas no Firefox 162.0.2 headless real confirmaram botão na `nav-bar` em instalação nova, popup, pdf.js/worker, renderização de PDF sintético de 2 páginas, gravação/enfileiramento de leitura, histórico local, cópia no IndexedDB, retomada na página 2 e Modo prova (iniciar/pausar/retomar/finalizar). Também confirmaram que um perfil que já teve a extensão com o mesmo ID mantém o botão em `unified-extensions-area`, exigindo fixação manual. A validação visual/não-headless com o SOAA Desktop pareado continua pendente.

## PDF local · acesso e gravação

- O leitor usa o seletor de arquivos ou as cópias do navegador. O popup encaminha endereços locais ao histórico. A gravação local e o envio ao SOAA têm mensagens distintas.

## Retomada do PDF em outro perfil

- A consulta do histórico usa POST autenticado para evitar a recusa por origem ausente no Chromium. A página retomada do SOAA é preservada ao reabrir pelo seletor.
- Teste conjunto da ponte Rust com SQLite temporário e dois perfis isolados. No SOAA, defina SOAA_EXTENSION_REPO com o diretório desta extensão e execute `cargo test --manifest-path src-tauri/Cargo.toml --lib pdf_bridge_browser_roundtrip -- --ignored --nocapture` após instalar as dependências de QA.

## Leitor PDF · Modo prova flutuante

- Botão **Modo prova** e painel flutuante movível com alça, posição persistida e limitada à janela e ação para restaurar a posição padrão.
- Identificação da prova, duração validada, cronômetro com iniciar, pausar, retomar, finalizar e expirar, com persistência local por PDF e isolamento do modo demo na sessão.
- Notas rápidas vinculadas ao documento, à página física exibida e à sessão de prova, enviadas pela ponte local (`soaa:study:pdf-note`) com tratamento de sucesso, fila offline, modo demo e falha de conexão, preservando o texto quando o envio não conclui.
- No SOAA Desktop, o endpoint `/api/extension/pdf/annotation` passou a persistir os metadados da prova em `pdf_annotations` (migração aditiva para o schema 25): `kind`, `examSessionId`, `examName` e `examSubject`, com validação de tipo, limites e caracteres de controle e compatibilidade com notas antigas. Testes Rust 147/147 (2 ignorados de navegador) e cobertura do recorte novo em 100% de linhas, regiões e funções; branches não medidos no MSVC estável. A ponte HTTP real em `127.0.0.1:3333` foi exercitada com o binário debug em execução e `SOAA_DEV_DATA_DIR` temporário: 15/15 verificações passaram (registro de PDF, notas por ID e URL, nota comum, erros 400/401/403, OPTIONS/CORS e persistência no SQLite temporário com `user_version` 25). O E2E integrado `qa/pdf-exam-bridge.cjs` salvou a nota do Modo prova pela interface nos navegadores Edge 159 e Chrome 159 headless contra a ponte real em porta livre e SQLite temporário, com duas linhas `exam-quick-note` persistidas e fila local vazia.

## Leitor PDF · páginas extras, imagens e histórico

- Folhas extras verdes com numeração por página original, papel pautado e quadriculado. Camada de imagens independente da tinta, exportação PNG e impressão da página atual.
- PDFs recentes reúne o histórico local e a consulta autenticada do SOAA. Uma cópia opcional no navegador permite retomar sem escolher o arquivo novamente.

## TrackMyCourse · primeira integração

- Firefox e Chromium importam e exportam backups v1. O painel distingue posição, tempo do vídeo e aulas concluídas. A biblioteca abre a última aula indicada no backup. Limpar dados remove os pontos locais.

## Painel da aula · por que parei

- O painel ganhou o campo opcional **Por que parei? (opcional)**, vinculado à aula, matéria, curso e snapshot do foco atual. O motivo é salvo no histórico local (mais recente primeiro, limite de 100 registros) antes da sincronização, inclusive na fila offline, e confirmado no painel ou no modo demo.
- Quando a ponte local está indisponível, o texto digitado é mantido e o painel mostra erro visível com “offline”, cobrindo fila, recusa, resposta vazia, exceção e fallback sem mensagem.

## Painel da aula · vínculo de curso e matéria

- O painel carrega os catálogos de matérias e cursos do SOAA local e permite associar o vídeo ou a playlist diretamente na página. O vínculo é salvo no armazenamento local antes da sincronização e confirmado no painel quando fica na fila offline ou no modo demo.

## Conta Semente · integração com o SOAA

Compatível com o [importador do SOAA a partir de 2875443](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado./commit/2875443f22a7952dca03ca6256319c406ff6cafd).

- A Biblioteca permite combinar playlists, remover repetições e revisar a ordem antes de exportar. A trilha salva mantém o identificador quando é reaberta. A cópia recebe um identificador próprio.
- O JSON v2 inclui seedVersion 1 na trilha e sourcePlaylistIds por vídeo. Uma nova trilha começa sem progresso. Ao atualizar, o SOAA preserva o histórico local e arquiva as aulas removidas.
- A extensão verifica se a seleção mudou desde a prévia. Chrome e Edge podem mudar a ordem das propriedades no armazenamento. Essa mudança não gera mais um falso conflito entre abas.
- Os testes de PDF agora aguardam a mensagem de registro antes de validar seus campos.

## Leitura de PDFs e páginas com rolagem interna

- O [leitor local para Chrome e Edge](chromium-edge/README.md) registra a página exibida e permite retomar sem depender do visualizador nativo.
- Marcar leitura, Topo e retomada acompanham a janela ou o painel de conteúdo. A barra indica o percentual e o botão mostra o resultado do envio.
- A fila mantém a última posição para a mesma origem e o mesmo contexto de estudo, preservando as notas.
- No leitor PDF do Edge/Chrome, a camada da caneta agora é transparente e não esconde o conteúdo do documento. O cabeçalho recebe uma camada visual superior para que os controles não desapareçam atrás da página durante a rolagem.
- Cabeçalho de 32 px, duas laterais recolhíveis, página inteira e preenchimento de 100% da largura livre. O caderno ganhou favoritas, notas locais, folhas de resolução e modo só caneta.
- O leitor ganhou espessura variável por pressão, três tamanhos, borracha por traço e histórico de 30 alterações por página.
- A escrita permite selecionar **Caneta** ou **Marca-texto** e uma cor; o pointer capture mantém o traço durante o gesto e o modo/cor são salvos com cada anotação. O plano completo de leitor, incluindo folhas entre páginas e modo prova, está em [PDF-READER.md](PDF-READER.md).
