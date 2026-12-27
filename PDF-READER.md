# Leitor de PDF do SOAA — requisitos e tarefas

Este documento reúne os requisitos do leitor de PDF para estudo, resolução de questões e provas. A referência de experiência é o OneNote, sem prometer compatibilidade ou recursos que ainda não foram implementados.

## Folhas verdes, imagens e histórico

- [x] O indicador verde **26 · Extra 1** fica entre as páginas originais 26 e 27. O número da esquerda indica a posição no caderno. O rótulo continua visível com notas e favoritas. As folhas seguintes do mesmo trecho são numeradas na ordem em que aparecem. A identidade interna de cada folha permanece estável.
- [x] No painel direito, use **Imagem** ou cole uma captura com Ctrl+V fora dos campos de texto. São aceitos PNG, JPEG e WebP de até 10 MB. Cada página recebe até dez figuras. O leitor reduz o lado maior a 1.800 pixels e armazena uma cópia PNG local.
- [x] Clique em **Editar imagens**, escolha a figura, arraste e ajuste **Tamanho**. Clique em **Anotar** para fixar a figura e escrever por cima. A borracha afeta apenas a tinta. Mover uma imagem depois de escrever não move os traços.
- [x] Remova a figura selecionada ou use **Desfazer imagem**. O histórico de imagens e papel mantém até oito alterações na página ativa. Imagens e pauta são salvas automaticamente no navegador. Tinta e notas têm botões próprios de salvamento.
- [x] Nas folhas extras, escolha papel branco, pautado ou quadriculado. **Salvar página PNG** combina a página atual, o papel, as imagens e a tinta. **Imprimir página** abre o diálogo do navegador. As notas laterais não fazem parte da composição.
- [x] **PDFs recentes** mostra título, página física, total e data. **Guardar cópia do PDF atual** grava o documento no IndexedDB do perfil. **Retomar** lê essa cópia. **Excluir cópia** preserva o original e as anotações. Sem cópia guardada, selecione o arquivo novamente. Remover os dados da extensão pode eliminar as cópias e as camadas locais.
- [x] Mudar de página física ou clicar em **Marcar leitura** envia os metadados pela ponte local existente. Abrir um PDF pela primeira vez não grava página 1 no SOAA automaticamente. A leitura das extras não substitui o progresso físico. O SOAA usa **Biblioteca de materiais → PDFs recentes**. A consulta exige a versão do aplicativo com `POST /api/extension/pdf/recent` e o token pareado. O histórico local continua acessível sem conexão. Consulte `docs/PDFS-RECENTES.md` no repositório do aplicativo.

## Editor completo · próximas entregas

- [ ] **P0 · Preservação.** Fazer backup e restaurar um caderno com folhas, imagens, notas e tinta em outro perfil. Mostrar tamanho, espaço disponível e tratamento de falhas. Testar PDFs protegidos e arquivos grandes.
- [x] **Integração de leitura.** Teste com ponte Rust e SQLite temporário. Edge sem token enfileirou a página 33 e sincronizou a 34 após pareamento. O Chrome em outro perfil rejeitou o token inválido e um arquivo divergente, retomou na 34 e preservou essa posição ao reabrir pelo seletor. A consulta usa POST sem corpo para manter a validação de origem do navegador.
- [ ] **P0 · Integração.** Validar a janela instalada do SOAA Desktop e o pareamento pela tela de opções. Confirmar antes de transferir arquivos ou imagens para outro destino. Hoje uma cópia guardada no navegador não fica disponível no Desktop.
- [ ] **P1 · Edição de objetos.** Texto livre sobre a página, fontes e cores, alças de redimensionamento, recorte, rotação, alinhamento, ordem e bloqueio. Desfazer e refazer sem alterar outros objetos.
- [ ] **P1 · Escrita.** Laço, formas, régua, setas, borracha parcial e agrupamento de tinta com figuras. Validar a MT500 física.
- [ ] **P1 · Documento.** Pesquisa e seleção de texto, miniaturas, rotação de páginas, mover ou remover extras com recuperação. Exportar um novo PDF multipágina com a ordem do caderno e sem sobrescrever o original.
- [ ] **P2 · Acessibilidade.** Navegação por teclado, descrição de imagens, OCR local opcional e indicação de PDFs digitalizados. Testar impressão em A4, Carta, retrato e paisagem.
- [ ] **P2 · Edição do PDF original.** Avaliar biblioteca e licença para formulários, alteração de conteúdo e redação permanente. Cobrir texto com tinta não remove o conteúdo subjacente.

A [referência de imagens do OneNote](https://support.microsoft.com/pt-br/onenote/onenote-help-and-learning/insert-a-picture-on-a-page) orientou a separação entre posicionar a imagem e escrever sobre ela. O leitor usa PDF.js, Canvas e IndexedDB e não exige conta da Microsoft.

## PDF local no Edge, Chrome e Firefox

Se aparecer **Not allowed to load local resource**, abra o leitor, clique em **Escolher PDF** e selecione o arquivo. Para uma cópia já guardada, use **PDFs recentes → Retomar**. O leitor não busca endereços file://. A aba original pode fornecer um nome e uma página explícita apenas para a primeira seleção com nome correspondente. Um nome curto do Windows pode diferir do nome exibido pelo seletor. Nesse caso, o leitor usa o progresso salvo pelo conteúdo ou aceita a página digitada.

No Firefox, o popup também oferece **Abrir PDF local no leitor SOAA**; um PDF local aberto no visualizador nativo pode ser acompanhado pelo leitor via `#tab=<id>`, sem pedir permissão `file://` nem injetar script na janela protegida. Em instalações novas, o ícone da extensão fica na barra principal (`action.default_area: "navbar"`); como o Firefox memoriza a posição por ID de extensão, perfis antigos podem precisar fixá-lo manualmente no menu de Extensões. A sonda no Firefox 162 headless validou o leitor e a renderização de um PDF sintético; a validação visual não-headless e com o SOAA Desktop pareado permanece pendente.

Se o serviço em segundo plano não responder (**No SW**), uma gravação local bem-sucedida continua válida. A extensão não confirma sincronização nem fila nessa situação. Para reenviar a posição, reabra a extensão e clique em **Marcar leitura**. A tinta permanece no perfil local. Não remova a extensão para solucionar esse erro, pois isso pode apagar os dados locais.

## Área central de leitura

- [x] Cabeçalho de 32 px. O painel esquerdo reúne páginas, favoritas, notas e inserção. O direito reúne os instrumentos de escrita. Os dois podem ser recolhidos independentemente em telas largas.
- [x] **Página inteira** é a visualização inicial. Ajusta a folha à altura e à largura disponíveis, sem deformar o conteúdo.
- [x] **Preencher largura** usa 100% do espaço livre entre as laterais, sem margens horizontais. Ao recolher qualquer lateral, a página ganha o espaço liberado. Se a página ficar mais alta que a janela, role verticalmente. Clique em **Página inteira** para voltar.
- [x] Em telas de até 850 px, os dois painéis começam fechados e abrem sobre o documento, um de cada vez.

## Adicionar página entre duas páginas

**Exemplo de uso** — O PDF traz as questões na página 1. Clique em **Adicionar página** para abrir uma folha de resolução na posição 2. A página 2 original continua sendo a página 2 do PDF e aparece na posição 3 do caderno. Escreva na folha com a caneta ou digite uma nota. O arquivo original permanece intacto.

- [x] Inserir a folha imediatamente após o item selecionado. Permitir várias folhas por questão.
- [x] Restaurar a ordem, a tinta e as notas da folha ao reabrir o mesmo arquivo.
- [x] Distinguir a posição no caderno da página original na interface e na sincronização com o SOAA.
- [x] Permitir mover e excluir folhas com recuperação. **Mover ↑** e **Mover ↓** mudam a folha de posição no caderno, inclusive entre páginas físicas; **Excluir folha** pede confirmação e **Desfazer exclusão** restaura a folha na posição original com o mesmo identificador, preservando a tinta, a nota e as imagens locais. Em modo demo, as alterações ficam só na sessão.

## Objetivo e limites

- Abrir PDFs locais no leitor baseado no PDF.js já incluído nas extensões Chromium/Edge e Firefox.
- Manter o arquivo original intacto. Texto, tinta, marcadores e folhas adicionadas são anotações locais vinculadas ao PDF e à página.
- Persistir o contexto no armazenamento local da extensão e sincronizar anotações com o SOAA somente pela ponte local existente.
- Não capturar nem editar diretamente o visualizador PDF interno do Edge: o navegador o isola de outras extensões.
- Não enviar conteúdo a OneNote, Notion ou outros serviços sem autenticação oficial e ação explícita do usuário.

## Estado atual

- [x] Abrir PDF local no leitor próprio e navegar por páginas com PDF.js.
- [x] Guardar a posição de leitura e retomar o PDF no navegador.
- [x] Exibir o leitor sem modificar os bytes do documento original.
- [x] Corrigir o fundo branco da camada de anotação e manter o cabeçalho sobre a página ao rolar.
- [ ] Validar caneta digitalizadora e marca-texto no Edge real após recarregar a extensão. Os testes Node/jsdom não emulam o hardware nem a captura real de ponteiro.
- [ ] Implementar e verificar todos os itens abaixo. Não considerar recursos planejados como disponíveis.

## Escrita à mão e Zinnia Momentum MT500

No leitor da extensão para Edge ou Chrome, abra o PDF e clique em **Anotar**. Escolha caneta, marca-texto ou borracha. A borracha apaga o traço inteiro tocado, começando pelo de cima. **Ctrl+Z** desfaz e **Ctrl+Y** ou **Ctrl+Shift+Z** refaz. Clique em **Salvar anotação** antes de trocar de página. Desative **Anotar** para voltar à leitura.

- [x] Exibir a tinta durante a escrita, com três espessuras e cor selecionável.
- [x] Variar a espessura da caneta conforme a pressão informada pelo navegador. O marca-texto tem largura constante. Um dispositivo identificado como mouse usa espessura fixa.
- [x] Ignorar um segundo ponteiro durante a escrita e aceitar a borracha física se o driver informar o botão de borracha (5 ou máscara 32).
- [x] Preservar anotações antigas em duas coordenadas e armazenar a pressão como terceiro valor opcional.
- [x] Avisar antes de descartar edição ao sair da página. Guardar localmente quando o conteúdo exceder o limite de sincronização de 9.500 caracteres. Máximo de 100 traços por página e 500 amostras por traço, com redução de pontos em gestos longos.
- [ ] Validar a [Zinnia Momentum MT500](https://www.pichau.com.br/mesa-digitalizadora-zinnia-momentum-mt500-5080lpi-niveis-de-pressao-8192-preto-znc-znmt500-bl01) física. Registrar sistema, driver e versão do navegador. Comparar um traço leve e outro forte, verificar alinhamento nos quatro cantos e repetir após rolagem. Verificar se o driver expõe a caneta como ponteiro de tipo pen e quais botões estão disponíveis.
- [x] **Só caneta** ignora eventos de toque e mouse durante a escrita. Se o driver emular mouse, deixe essa opção desligada.
- [ ] Verificar restauração dos dados de pressão após sincronização com o aplicativo SOAA.
- [ ] Avaliar seleção por laço, movimentação, régua, formas e borracha parcial.

Os testes em `qa/ink.test.cjs` usam perfis temporários e eventos simulados. Eles não certificam o hardware. O módulo `pdf-pages.js` organiza folhas de resposta na sequência de páginas. A extensão guarda até 100 folhas adicionais por arquivo no perfil local. O SOAA recebe a página física do PDF. Folhas extras, notas digitadas e favoritas ficam no navegador. A retomada automática usa a última página física registrada.

## Tarefas priorizadas

### P0 — escrita confiável no PDF

- [x] Habilitar captura de ponteiro com mouse, toque e caneta digitalizadora no Edge; reservar pointer capture durante o traço.
- [x] Selecionar instrumento **Caneta** ou **Marca-texto** e cor antes de escrever. O marca-texto é largo e translúcido; a caneta mantém traço opaco.
- [x] Mostrar os controles do instrumento e da cor e manter a escolha ao trocar de página na sessão atual.
- [x] Manter instrumento e cor por arquivo ao fechar e reabrir o leitor; no modo demo, a preferência permanece somente na sessão.
- [x] Salvar e restaurar traços por hash do arquivo e número físico da página, mantendo compatibilidade com anotações antigas sem modo de instrumento.
- [x] Manter instrumento e cor escolhidos ao fechar e reabrir o leitor, com armazenamento local por hash do PDF e preferência de demonstração volátil.
- [ ] Mostrar erro claro quando o navegador bloquear armazenamento ou a ponte local do SOAA não responder; preservar o rascunho para nova tentativa.
- [ ] Testar caneta, marca-texto, cor e persistência em páginas com dimensões diferentes e com PDF grande no Edge real.

### P1 — ferramentas de anotação no estilo caderno

- [x] Apagar traços inteiros e desfazer/refazer até 30 alterações na página atual. Ao mudar de página o histórico é reiniciado.
- [x] Digitar até 5.000 caracteres por página e clicar em **Salvar nota**. Para remover, esvazie o campo e salve. A tinta é independente.
- [ ] Permitir destacar texto selecionável do PDF e registrar o trecho junto da página; para PDFs escaneados, informar que o texto não está disponível.
- [ ] Permitir escolher o título da folha e inserir antes da primeira página. A inserção após a página atual já funciona.
- [ ] Mostrar a numeração física do PDF separada da posição da folha inserida. Reabrir o documento deve restaurar a mesma ordem.
- [x] Oferecer mover/remover folhas adicionadas com confirmação e recuperação local. Nunca regravar o PDF original. A tinta, a nota e as imagens continuam guardadas pelo identificador da folha e voltam ao usar **Desfazer exclusão**; a recuperação vale para a sessão atual. Testes em `pdf-pages.test.cjs` e `pdf-sheet-actions.test.cjs` nas duas variantes.
- [ ] Definir exportação para uma cópia anotada do PDF, sem substituir o original, e cobrir erros, arquivos grandes e ausência de permissão.

### P2 — modo prova flutuante

- [x] Criar botão **Modo prova** que abre um painel flutuante movível, sem cobrir permanentemente os controles principais.
- [x] Incluir campos de identificação: nome da prova, instituição/vestibular, matéria e data opcional.
- [x] Incluir duração configurável, cronômetro com iniciar/pausar/retomar/finalizar e indicação visível de tempo restante.
- [x] Persistir o estado do painel e da prova localmente para sobreviver à troca de página e reabertura do leitor; não contar tempo depois de uma prova finalizada.
- [x] Incluir notas rápidas vinculadas ao documento, à página atual e à sessão de prova; salvar no SOAA pela ponte local.
- [x] Persistir no SOAA Desktop os metadados da sessão de prova em `pdf_annotations` (schema 25), validando tipo, limites, caracteres de controle e PDF sincronizado na ponte local.
- [x] Permitir arrastar o painel por uma alça identificada, manter posição dentro da janela e oferecer ação para restaurar posição padrão.
- [x] Testar duração zero/inválida, pausa, retomada, expiração, reabertura, modo demo e falha de conexão.
- [x] Testar o fluxo integrado da extensão em Edge e Chrome headless contra a ponte real do SOAA com SQLite temporário, confirmando a nota persistida e a fila local vazia (`qa/pdf-exam-bridge.cjs` e `pdf_exam_bridge_browser_roundtrip`).

O Modo prova foi exercitado por testes automatizados em jsdom com a ponte local simulada (`chromium-edge/tests/pdf-exam.test.cjs`, `pdf-exam-ui.test.cjs` e `pdf-exam-reader.test.cjs`) e por E2E Playwright headless carregando a extensão real em Edge 159 e Chrome 159 (`qa/pdf-exam.test.cjs`). O estado do painel e da prova fica no armazenamento local por `documentKey`; no modo demo, a prova permanece só na sessão e as notas não são enviadas. As notas usam `soaa:study:pdf-note`, roteado para `/api/extension/pdf/annotation`, porque o PDF local usa `file:///SOAA/...`. O backend do SOAA Desktop persiste `kind`, `examSessionId`, `examName` e `examSubject` (schema 25), com testes Rust/SQLite temporário e, em 27/12/2026, execução da ponte HTTP real (`127.0.0.1:3333`) com o binário debug e `SOAA_DEV_DATA_DIR` temporário: 15/15 verificações de autorização, origem, CORS, contrato, erros e persistência passaram. O E2E integrado `qa/pdf-exam-bridge.cjs` rodou no Edge 159 e no Chrome 159 headless contra a ponte real em porta livre com SQLite temporário: a nota salva pela interface do Modo prova chegou ao backend em ambos os canais, com `studyRetryQueue` vazio e duas linhas `exam-quick-note` persistidas. A confirmação manual/visual em Edge/Chrome não-headless e o pareamento pela tela de opções como SOAA Desktop instalado continuam pendentes.

### P3 — integrações externas opcionais

- [ ] Avaliar importação/exportação de notas para OneNote e Notion usando APIs oficiais e licenças/dependências revisadas.
- [ ] Definir consentimento por destino e mostrar exatamente quais notas/páginas serão enviadas antes de transmitir.
- [ ] Manter o fluxo principal utilizável offline sem contas externas.

## Critérios de aceite por recurso

1. Um teste comportamental demonstra a ação do usuário e o resultado visível na tela.
2. Cobrir caminho normal, estados sem PDF, falhas, limites e persistência local ou isolamento do modo demo.
3. O código novo/alterado precisa de 100% de linhas, funções e branches no recorte que o runner mede. Statements ficam como **não medidos** se a ferramenta Node não os fornecer.
4. Não declarar teste de Edge real com base apenas em jsdom. Registrar versão do Edge e resultado da validação manual com mouse e caneta digitalizadora.
5. Atualizar este documento, `BACKLOG.md`, `README.md` e `CHANGELOG.md` ao entregar cada grupo de recursos.

## Referência técnica

O leitor Chromium/Edge usa PDF.js (arquivos `chromium-edge/vendor/pdfjs/`, licença Apache-2.0 mantida junto do código). A tinta é guardada como pontos normalizados por arquivo/página e serializada no contrato `soaa-pdf-ink`; a extensão não envia os bytes do PDF ao SOAA.

O endpoint autenticado `POST /api/extension/pdf/annotation` valida o payload na fronteira e persiste em `pdf_annotations`: `content` (até 10.000 bytes), `page_number`, `source_url`/`pdfId` (PDF resolvido por ID ou URL), `kind` (`note` ou `exam-quick-note`), `exam_session_id` (até 128 caracteres), `exam_name` e `exam_subject` (até 200 caracteres). Metadados de prova só são aceitos em `exam-quick-note`; `documentKey` fica apenas no cliente. `DATABASE_SCHEMA_VERSION` passou de 24 para 25 por migração aditiva. No backend Rust, `cargo-llvm-cov` mediu 100% de linhas, regiões e funções do recorte novo; branches ficam não medidos no alvo MSVC com toolchain estável.

### Revisão open source desta alteração

Foi revisado o projeto [Paperthread](https://github.com/jaeyoon-kim-dev/pdf-viewer), que mantém preferências de ferramentas de anotação no armazenamento do navegador. O SOAA adotou apenas o comportamento de lembrar a ferramenta/cor localmente. Nenhum código ou dependência foi copiado: a arquitetura de Paperthread (Next.js/SQLite e leitor de biblioteca) não se encaixa na extensão Chromium, e a atividade pública observada (18 commits, sem estrelas) não justificou incorporar um módulo externo.
