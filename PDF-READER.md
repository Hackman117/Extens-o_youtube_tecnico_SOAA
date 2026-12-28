# Leitor de PDF do SOAA — requisitos e tarefas

Este documento reúne os requisitos do leitor de PDF para estudo, resolução de questões e provas. A referência de experiência é o OneNote, sem prometer compatibilidade ou recursos que ainda não foram implementados.

## Folhas verdes, imagens e histórico

- [x] O indicador verde **26 · Extra 1** fica entre as páginas originais 26 e 27. O número da esquerda indica a posição no caderno. O rótulo continua visível com notas e favoritas. As folhas seguintes do mesmo trecho são numeradas na ordem em que aparecem. A identidade interna de cada folha permanece estável.
- [x] No painel direito, use **Imagem** ou cole uma captura com Ctrl+V fora dos campos de texto. São aceitos PNG, JPEG e WebP de até 10 MB. Cada página recebe até dez figuras. O leitor reduz o lado maior a 1.800 pixels e armazena uma cópia PNG local.
- [x] Clique em **Editar imagens**, escolha a figura, arraste e ajuste **Tamanho**. Clique em **Anotar** para fixar a figura e escrever por cima. A borracha afeta apenas a tinta. Mover uma imagem depois de escrever não move os traços.
- [x] Remova a figura selecionada ou use **Desfazer imagem**. O histórico de imagens e papel mantém até oito alterações na página ativa. Imagens e pauta são salvas automaticamente no navegador. Tinta e notas têm botões próprios de salvamento.
- [x] Nas folhas extras, escolha papel branco, pautado ou quadriculado. **Salvar página PNG** combina a página atual, o papel, as imagens, a tinta e o texto livre. **Imprimir página** abre o diálogo do navegador. As notas laterais não fazem parte da composição.
- [x] Em **Texto livre**, use **＋ Texto** para criar uma caixa na página e **Editar textos** para mover pela alça, ajustar tamanho, cor e largura, remover ou desfazer. Cada página recebe até 20 caixas de até 2.000 caracteres; o conteúdo fica local por arquivo/página e, no modo demo, só na sessão. As caixas aparecem na exportação PNG e na impressão.
- [x] Em **Pasta dos arquivos editados**, use **Escolher pasta de destino** para gravar a página PNG em uma pasta escolhida no Chromium/Edge, com permissão de leitura e escrita pedida pelo navegador, e **Usar Downloads** para voltar à pasta padrão. A pasta escolhida é memorizada no IndexedDB local do perfil; falha de permissão ou de escrita avisa e recorre ao download. O Firefox não oferece seletor de pasta para extensões: o botão fica indisponível com aviso e o download usa a pasta padrão do navegador.
- [x] Em **Buscar no PDF**, pesquise o texto do documento com botão, Enter ou Ctrl+F/Cmd+F. A busca ignora acentos e maiúsculas/minúsculas, lista ocorrências por página física com trecho de contexto e destaca a ocorrência na página atual; use anterior/próxima ou clique em um resultado. PDFs sem texto selecionável avisam que podem exigir OCR; busca vazia, erro de leitura e cancelamento ao iniciar outra busca ou trocar de PDF são tratados. A busca lê o texto embutido e não executa OCR.
- [x] Em **Destacar texto**, selecione texto do PDF na página e clique em **Destacar seleção** para registrar o trecho junto da página, ver o destaque amarelo e gerenciar até 50 trechos por página (até 2.000 caracteres cada) com **Remover destaque**. Os trechos ficam em `pdf-excerpts:<hash>` no armazenamento local por PDF e página, entram no **Backup do caderno** e, no modo demo, ficam só na sessão. PDFs digitalizados sem texto selecionável avisam que o texto não está disponível e podem exigir OCR; folhas extras indicam **Texto livre**; falha ao ler, salvar ou remover mantém a seleção/lista e permite tentar novamente.
- [x] **PDFs recentes** mostra título, página física, total e data. **Guardar cópia do PDF atual** grava o documento no IndexedDB do perfil. **Retomar** lê essa cópia. **Excluir cópia** preserva o original e as anotações. Sem cópia guardada, selecione o arquivo novamente. Trocar de um PDF para outro sem recarregar o leitor atualiza o novo documento na lista local, inclusive quando a abertura começa em página física explícita, e preserva a página de cada arquivo. Remover os dados da extensão pode eliminar as cópias e as camadas locais.
- [x] **Backup do caderno** exporta e restaura um JSON versionado com posição, folhas extras, imagens, textos livres, notas, favoritas, preferências de ferramenta, trechos destacados e tinta do PDF selecionado. O arquivo não inclui os bytes do PDF nem a pasta de destino, então funciona sem reler o documento, inclusive para PDFs protegidos ou grandes. O painel mostra o tamanho do backup e o espaço disponível, valida tipo, versão, hash, chaves e imagens, recusa o modo demo, limita o arquivo a 100 MB e reverte alterações quando a gravação falha. Ao restaurar com o mesmo PDF aberto, o leitor recarrega folhas, página, notas, tinta e trechos destacados; sem PDF aberto, o caderno fica guardado para a próxima abertura do mesmo arquivo.
- [x] Em **Exportar caderno**, **Exportar PDF anotado** gera um novo PDF multipágina na ordem do caderno, sem modificar nem sobrescrever o arquivo original. Cada página física ou folha extra é rasterizada em JPEG com o papel, as imagens, as caixas de texto livre, os destaques e a tinta visíveis, preservando o tamanho original da página; o nome recebe o sufixo `-anotado.pdf`. O botão fica bloqueado sem PDF aberto, durante a geração, no modo demo e com tinta não salva; o limite é de 300 páginas e 100 MB. O arquivo vai para a pasta escolhida em **Pasta dos arquivos editados**, ou para Downloads com aviso quando não houver pasta, permissão ou gravação. Falhas de renderização, imagem ou armazenamento são informadas e o estado volta ao botão. Limitação: a saída é rasterizada, não mantém texto selecionável nem links e pode pesar mais que o PDF original.
- [x] A lista de páginas do caderno mostra **miniaturas** de cada página física e folha extra na ordem do caderno. As miniaturas são desenhadas em canvas com PDF.js para as páginas originais e, nas folhas extras, reproduzem papel, imagens, caixas de texto e tinta; só as linhas visíveis são renderizadas sob demanda (`IntersectionObserver`), a observação anterior é desligada ao atualizar a lista e falhas de página, imagem ou armazenamento viram estado de erro sem quebrar a navegação. As miniaturas têm finalidade visual (`aria-hidden="true"`) e o número, o título e o foco continuam no botão da linha. Elas são atualizadas quando o caderno é renderizado (navegação, favoritas/notas, ações de folha), não a cada traço enquanto a página permanece aberta.
- [x] Mudar de página física ou clicar em **Marcar leitura** envia os metadados pela ponte local existente. Abrir um PDF pela primeira vez não grava página 1 no SOAA automaticamente. A leitura das extras não substitui o progresso físico. O SOAA usa **Biblioteca de materiais → PDFs recentes**. A consulta exige a versão do aplicativo com `POST /api/extension/pdf/recent` e o token pareado. O histórico local continua acessível sem conexão. Consulte `docs/PDFS-RECENTES.md` no repositório do aplicativo.

## Editor completo · próximas entregas

- [x] **P0 · Preservação.** Fazer backup e restaurar um caderno com folhas, imagens, notas e tinta em outro perfil. Mostrar tamanho, espaço disponível e tratamento de falhas. Testar PDFs protegidos e arquivos grandes. Implementado em `pdf-backup.js` nas duas variantes; a validação automatizada cobre o fluxo, os limites e falhas, restando a conferência visual em navegadores reais.
- [x] **Integração de leitura.** Teste com ponte Rust e SQLite temporário. Edge sem token enfileirou a página 33 e sincronizou a 34 após pareamento. O Chrome em outro perfil rejeitou o token inválido e um arquivo divergente, retomou na 34 e preservou essa posição ao reabrir pelo seletor. A consulta usa POST sem corpo para manter a validação de origem do navegador.
- [ ] **P0 · Integração.** Validar a janela instalada do SOAA Desktop e o pareamento pela tela de opções. Confirmar antes de transferir arquivos ou imagens para outro destino. Hoje uma cópia guardada no navegador não fica disponível no Desktop.
- [x] **P1 · Texto livre básico.** Caixas de texto editáveis sobre a página com tamanho, cor, largura, alça de movimentação, remoção e desfazer, salvas localmente por PDF e página e incluídas na exportação PNG e na impressão.
- [x] **P1 · Busca textual.** Campo **Buscar no PDF** com botão, Enter e Ctrl+F/Cmd+F; normalização sem acentos/caixa, resultados por página física com trecho, destaque na ocorrência, anterior/próxima, clique no resultado, estados sem texto/OCR e erro, e cancelamento ao iniciar outra busca ou trocar de PDF.
- [ ] **P1 · Edição de objetos avançada.** Fontes variadas, recorte, rotação, alinhamento, ordem, bloqueio, refazer e edição de imagens sem alterar outros objetos.
- [x] **P1 · Borracha parcial.** A borracha recorta somente o trecho do traço dentro do raio, preservando os segmentos restantes com a mesma cor, espessura, modo e pressão; o raio respeita a proporção da página e o traço original não é alterado no histórico.
- [x] **P1 · Régua, setas e formas.** **Régua (linha reta)**, **Seta**, **Retângulo** e **Elipse** desenhados por arraste e salvos como tinta comum, compatíveis com borracha parcial, desfazer/refazer, backup, miniaturas e exportação; a preferência da ferramenta fica guardada por PDF.
- [x] **P1 · Laço e movimentação.** **Laço** seleciona os traços com ao menos um ponto dentro do polígono desenhado e o arraste dentro da seleção move apenas esses traços, informando no painel a quantidade selecionada e que é preciso salvar a anotação. Trocar de ferramenta ou página, desfazer/refazer e abrir outro PDF limpam a seleção. O agrupamento de tinta com figuras e a validação da MT500 física continuam pendentes.
- [x] **P1 · Exportação do caderno em PDF.** Exportar um novo PDF multipágina na ordem do caderno, com páginas físicas e folhas extras, sem sobrescrever o original; inclui papel, imagens, texto livre, destaques e tinta, respeita a pasta de destino e fornece fallback para Downloads, com limites de 300 páginas e 100 MB. A saída é rasterizada em JPEG por página.
- [x] **P1 · Miniaturas no caderno.** Miniatura por linha da lista para páginas físicas e folhas extras, com carregamento sob demanda das linhas visíveis, cancelamento da observação anterior ao atualizar a lista, descarte de página PDF renderizada, estado de erro por linha e composição de papel, imagens, texto livre e tinta nas folhas extras.
- [ ] **P1 · Documento.** Rotação de páginas e seleção de texto avançada.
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

**Exemplo de uso** — O PDF traz as questões na página 1. Clique em **Adicionar página** para abrir uma folha de resolução na posição 2. A página 2 original continua sendo a página 2 do PDF e aparece na posição 3 do caderno. Para uma capa ou rascunho antes do livro, use **Adicionar antes da página 1**; a nova folha aparece no início e recebe o rótulo **Início · Extra 1** no caderno. Escreva na folha com a caneta ou digite uma nota. O arquivo original permanece intacto.

- [x] Inserir a folha imediatamente após o item selecionado. Permitir várias folhas por questão.
- [x] Restaurar a ordem, a tinta e as notas da folha ao reabrir o mesmo arquivo.
- [x] Distinguir a posição no caderno da página original na interface e na sincronização com o SOAA.
- [x] Permitir mover e excluir folhas com recuperação. **Mover ↑** e **Mover ↓** mudam a folha de posição no caderno, inclusive entre páginas físicas; **Excluir folha** pede confirmação e **Desfazer exclusão** restaura a folha na posição original com o mesmo identificador, preservando a tinta, a nota e as imagens locais. Em modo demo, as alterações ficam só na sessão.
- [x] Personalizar o título da folha no campo **Título da folha**, com até 150 caracteres, salvando ao mudar o campo ou pressionar Enter. Título vazio usa **Folha de resposta**; o título personalizado aparece na página, na lista do caderno e na confirmação de exclusão. Em modo demo, fica restrito à sessão.

## Objetivo e limites

- Abrir PDFs locais no leitor baseado no PDF.js já incluído nas extensões Chromium/Edge e Firefox.
- Manter o arquivo original intacto. Texto, tinta, marcadores e folhas adicionadas são anotações locais vinculadas ao PDF e à página.
- Persistir o contexto no armazenamento local da extensão e sincronizar anotações com o SOAA somente pela ponte local existente.
- Não capturar nem editar diretamente o visualizador PDF interno do Edge: o navegador o isola de outras extensões.
- Não enviar conteúdo a OneNote, Notion ou outros serviços sem autenticação oficial e ação explícita do usuário.

## Estado atual

- [x] Abrir PDF local no leitor próprio e navegar por páginas com PDF.js.
- [x] Guardar a posição de leitura e retomar o PDF no navegador.
- [x] Buscar texto no PDF por página física, com destaque e navegação entre ocorrências, ignorando acentos e maiúsculas.
- [x] Trocar de PDF sem recarregar o leitor e atualizar os PDFs recentes com o documento e a página exibida.
- [x] Exportar e restaurar o backup do caderno em outro perfil, sem copiar os bytes do PDF, com tamanho, espaço disponível e tratamento de falhas.
- [x] Exibir a posição no caderno separada da página física do PDF: o campo de navegação mostra a posição no caderno, **Página original** e a lista preservam a página física e a âncora da folha extra, e reabrir o arquivo restaura a mesma ordem e a página correspondente.
- [x] Exportar o caderno como um novo PDF multipágina na ordem do caderno, com folhas extras e anotações, sem modificar o original; a saída é rasterizada e respeita os limites de 300 páginas e 100 MB.
- [x] Exibir miniaturas das páginas físicas e folhas extras na lista do caderno, renderizadas sob demanda e com tratamento de erro sem interromper a navegação.
- [x] Exibir o leitor sem modificar os bytes do documento original.
- [x] Corrigir o fundo branco da camada de anotação e manter o cabeçalho sobre a página ao rolar.
- [ ] Validar caneta digitalizadora e marca-texto no Edge real após recarregar a extensão. Os testes Node/jsdom não emulam o hardware nem a captura real de ponteiro.
- [ ] Implementar e verificar todos os itens abaixo. Não considerar recursos planejados como disponíveis.

## Escrita à mão e Zinnia Momentum MT500

No leitor da extensão para Edge ou Chrome, abra o PDF e clique em **Anotar**. Escolha caneta, marca-texto, **Régua (linha reta)**, **Seta**, **Retângulo**, **Elipse**, **Laço** ou **Borracha parcial**. As formas são traçadas arrastando entre o ponto inicial e o final; a seta usa ponta proporcional à página. Com **Laço**, arraste um polígono ao redor dos traços para selecioná-los e arraste dentro da seleção para mover apenas os traços selecionados; salve a anotação para manter a nova posição. A borracha recorta apenas o trecho tocado, preservando as partes do traço fora do raio; traços de todas as camadas atingidas são recortados. **Ctrl+Z** desfaz e **Ctrl+Y** ou **Ctrl+Shift+Z** refaz. Clique em **Salvar anotação** antes de trocar de página. Desative **Anotar** para voltar à leitura.

- [x] Exibir a tinta durante a escrita, com três espessuras e cor selecionável.
- [x] Variar a espessura da caneta conforme a pressão informada pelo navegador. O marca-texto tem largura constante. Um dispositivo identificado como mouse usa espessura fixa.
- [x] Ignorar um segundo ponteiro durante a escrita e aceitar a borracha física se o driver informar o botão de borracha (5 ou máscara 32).
- [x] Preservar anotações antigas em duas coordenadas e armazenar a pressão como terceiro valor opcional.
- [x] Recortar o trecho tocado com a borracha parcial, preservando os segmentos restantes e seus atributos; desfazer/refazer e salvar continuam preservando o restante do traço.
- [x] Desenhar régua (linha reta), seta, retângulo e elipse por arraste, salvos como tinta comum (modo `pen`) para continuarem recortáveis pela borracha parcial, exportáveis e sincronizados com as anotações existentes.
- [x] Avisar antes de descartar edição ao sair da página. Guardar localmente quando o conteúdo exceder o limite de sincronização de 9.500 caracteres. Máximo de 100 traços por página e 500 amostras por traço, com redução de pontos em gestos longos.
- [ ] Validar a [Zinnia Momentum MT500](https://www.pichau.com.br/mesa-digitalizadora-zinnia-momentum-mt500-5080lpi-niveis-de-pressao-8192-preto-znc-znmt500-bl01) física. Registrar sistema, driver e versão do navegador. Comparar um traço leve e outro forte, verificar alinhamento nos quatro cantos e repetir após rolagem. Verificar se o driver expõe a caneta como ponteiro de tipo pen e quais botões estão disponíveis.
- [x] **Só caneta** ignora eventos de toque e mouse durante a escrita. Se o driver emular mouse, deixe essa opção desligada.
- [ ] Verificar restauração dos dados de pressão após sincronização com o aplicativo SOAA.
- [x] Selecionar traços por laço e movimentar a seleção por arraste, preservando atributos e pressão dos traços; o agrupamento de tinta com figuras e a validação da MT500 física continuam pendentes.
- [ ] Avaliar agrupamento de tinta com figuras.

Os testes em `qa/ink.test.cjs` usam perfis temporários e eventos simulados. Eles não certificam o hardware. O módulo `pdf-pages.js` organiza folhas de resposta na sequência de páginas. A extensão guarda até 100 folhas adicionais por arquivo no perfil local. O SOAA recebe a página física do PDF. Folhas extras, notas digitadas e favoritas ficam no navegador. A retomada automática usa a última página física registrada.

## Tarefas priorizadas

### P0 — escrita confiável no PDF

- [x] Habilitar captura de ponteiro com mouse, toque e caneta digitalizadora no Edge; reservar pointer capture durante o traço.
- [x] Selecionar instrumento **Caneta** ou **Marca-texto** e cor antes de escrever. O marca-texto é largo e translúcido; a caneta mantém traço opaco.
- [x] Mostrar os controles do instrumento e da cor e manter a escolha ao trocar de página na sessão atual.
- [x] Manter instrumento e cor por arquivo ao fechar e reabrir o leitor; no modo demo, a preferência permanece somente na sessão.
- [x] Salvar e restaurar traços por hash do arquivo e número físico da página, mantendo compatibilidade com anotações antigas sem modo de instrumento.
- [x] Manter instrumento e cor escolhidos ao fechar e reabrir o leitor, com armazenamento local por hash do PDF e preferência de demonstração volátil.
- [x] Mostrar erro claro quando o navegador bloquear armazenamento ou a ponte local do SOAA não responder; preservar o rascunho para nova tentativa. Falhas locais ao salvar nota, tinta ou posição mantêm o conteúdo na página e permitem tentar novamente; a indisponibilidade da ponte mantém a gravação local e informa o estado.
- [ ] Testar caneta, marca-texto, cor e persistência em páginas com dimensões diferentes e com PDF grande no Edge real.

### P1 — ferramentas de anotação no estilo caderno

- [x] Recortar apenas o trecho tocado com a borracha parcial, preservando o restante do traço, e desfazer/refazer até 30 alterações na página atual. Ao mudar de página o histórico é reiniciado.
- [x] Desenhar régua (linha reta), seta, retângulo e elipse por arraste, guardando a ferramenta por PDF; as formas entram no mesmo histórico de desfazer/refazer e são salvas como tinta comum.
- [x] Digitar até 5.000 caracteres por página e clicar em **Salvar nota**. Para remover, esvazie o campo e salve. A tinta é independente.
- [x] Permitir destacar texto selecionável do PDF e registrar o trecho junto da página; para PDFs escaneados, informar que o texto não está disponível. Implementado em `pdf-excerpt.js` nas duas variantes, com persistência local, remoção, modo demo, integração ao backup e testes automatizados; a conferência visual em navegadores reais permanece pendente.
- [x] Permitir escolher o título da folha extra.
- [x] Permitir inserir diretamente antes da primeira página pelo botão **Adicionar antes da página 1**, sem alterar a ordem das folhas já existentes nesse trecho.
- [x] Mostrar a numeração física do PDF separada da posição da folha inserida. Reabrir o documento deve restaurar a mesma ordem. O campo de navegação é rotulado **Posição no caderno** (`aria-label` e `title`) e o painel mostra `Posição no caderno: X de N` em `#notebook-position`, separado de **Página original** e da lista; folhas extras indicam a página do PDF onde foram inseridas. A sequência persistida em `pdf-pages:<hash>` e a página física salva são restauradas ao reabrir. Testes em `pdf-pages.test.cjs`, `pdf-notebook.test.cjs` e `pdf-sheet-actions.test.cjs` nas duas variantes e sondagem em Chromium 150 headless real.
- [x] Oferecer mover/remover folhas adicionadas com confirmação e recuperação local. Nunca regravar o PDF original. A tinta, a nota e as imagens continuam guardadas pelo identificador da folha e voltam ao usar **Desfazer exclusão**; a recuperação vale para a sessão atual. Testes em `pdf-pages.test.cjs` e `pdf-sheet-actions.test.cjs` nas duas variantes.
- [x] Exportar uma cópia anotada do PDF sem substituir o original: **Exportar PDF anotado** gera um novo PDF multipágina na ordem do caderno com páginas físicas e folhas extras, papel, imagens, texto livre, destaques e tinta; bloqueia modo demo e tinta não salva, limita a 300 páginas e 100 MB, salva na pasta escolhida ou recorre a Downloads e informa falhas de renderização, imagem e armazenamento. Implementado em `pdf-annotated.js` nas duas variantes, reaproveitando `pdf-media.js`, `pdf-text.js`, `pdf-excerpt.js` e `pdf-ink.js`; a saída é rasterizada em JPEG por página, sem camada de texto selecionável.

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

## Validação manual pendente do leitor

- [ ] Confirmar visualmente em Edge/Chrome reais a caixa de diálogo **Escolher pasta de destino**, o pedido de permissão, a gravação do PNG na pasta escolhida, a restauração da pasta após recarregar e a queda para Downloads em negação/falha; os testes automatizados usam jsdom com a API simulada.
- [ ] Confirmar visualmente no Firefox real o aviso de pasta indisponível e o download padrão, além das caixas de texto livre em ambas as variantes; a validação desta rodada usou Node/jsdom.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless o painel **Buscar no PDF** (resultado, destaque, Enter, Ctrl+F/Cmd+F e PDF sem OCR) e a troca de PDF ao vivo atualizando **PDFs recentes**; esta rodada validou Node/jsdom nas duas variantes e Chromium 150 headless real apenas para a troca de PDF.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless o **Backup do caderno** em dois perfis: exportar, restaurar com o mesmo PDF aberto e sem PDF aberto, conferir tamanho/espaço exibidos, PDF protegido, arquivo grande e mensagens de erro; esta rodada usou Node/jsdom nas duas variantes.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a seleção de texto do PDF, o botão **Destacar seleção**, o destaque sobre a página, a lista/remoção de trechos, a persistência ao trocar de página, o modo demo e o aviso em PDFs digitalizados; esta rodada usou Node/jsdom nas duas variantes e Chromium 150 headless real para seleção, gravação, destaque, aviso de OCR e restauração.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a posição no caderno separada da página física do PDF, a lista com folhas extras e a restauração da ordem ao reabrir; esta rodada usou Node/jsdom nas duas variantes e Chromium 150 headless real para inserir, mover, reabrir e conferir a página física salva.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless o botão **Exportar PDF anotado**, o estado de geração `Gerando PDF anotado: X de Y…`, o PDF aberto em outro visualizador, o nome `-anotado.pdf`, a gravação na pasta escolhida e o fallback de download; esta rodada usou Node/jsdom nas duas variantes e Chromium 150 headless real com download e reaproveitamento do PDF pelo PDF.js, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless as miniaturas da lista do caderno (páginas físicas, folhas extras com papel/imagens/texto/tinta, rolagem de lista longa com carregamento sob demanda e atualização ao navegar); esta rodada usou Node/jsdom nas duas variantes e Chromium 150.0.7871.181 headless real conferindo pixels das miniaturas de páginas físicas e de uma folha extra, sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a seleção por **Laço** e a movimentação de tinta (seleção parcial, arraste dentro da seleção, troca de ferramenta/página, desfazer/refazer e persistência após recarregar); as sondas headless reais usaram Chromium 150.0.7871.181 e Firefox 140.15.0 movendo um traço selecionado e preservando o outro, sem `pageerror`, além de formas e borracha parcial no Firefox.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a abertura de PDF no Firefox 140 após o polyfill de `getOrInsertComputed`, incluindo páginas com muitos objetos, worker após recarregar e PDFs digitalizados; a sonda headless real abriu o PDF fixture de 2 páginas, desenhou formas, aplicou laço e borracha parcial sem `pageerror`.
- [ ] Confirmar visualmente em Firefox e Edge/Chrome não-headless a régua, a seta, o retângulo, a elipse e a borracha parcial; as sondas headless reais usaram Chromium 150.0.7871.181 e Firefox 140.15.0, com as quatro formas salvas em 2, 5, 5 e 41 pontos e o traço recortado em dois segmentos, sem `pageerror`.

## Referência técnica

Os leitores Firefox e Chromium/Edge usam PDF.js 6.5.438 (arquivos `vendor/pdfjs/` de cada variante, licença Apache-2.0 mantida junto do código). Como o PDF.js 6.5 usa `Map.prototype.getOrInsertComputed`/`WeakMap.prototype.getOrInsertComputed`, ausentes no Firefox 140, o leitor carrega `pdf-compat.js` antes do módulo do PDF.js e usa `pdf-worker.js` para aplicar o mesmo polyfill no worker; o código vendorizado não foi modificado. A tinta é guardada como pontos normalizados por arquivo/página e serializada no contrato `soaa-pdf-ink`; a extensão não envia os bytes do PDF ao SOAA.

O endpoint autenticado `POST /api/extension/pdf/annotation` valida o payload na fronteira e persiste em `pdf_annotations`: `content` (até 10.000 bytes), `page_number`, `source_url`/`pdfId` (PDF resolvido por ID ou URL), `kind` (`note` ou `exam-quick-note`), `exam_session_id` (até 128 caracteres), `exam_name` e `exam_subject` (até 200 caracteres). Metadados de prova só são aceitos em `exam-quick-note`; `documentKey` fica apenas no cliente. `DATABASE_SCHEMA_VERSION` passou de 24 para 25 por migração aditiva. No backend Rust, `cargo-llvm-cov` mediu 100% de linhas, regiões e funções do recorte novo; branches ficam não medidos no alvo MSVC com toolchain estável.

### Revisão open source desta alteração

Foi revisado o projeto [Paperthread](https://github.com/jaeyoon-kim-dev/pdf-viewer), que mantém preferências de ferramentas de anotação no armazenamento do navegador. O SOAA adotou apenas o comportamento de lembrar a ferramenta/cor localmente. Nenhum código ou dependência foi copiado: a arquitetura de Paperthread (Next.js/SQLite e leitor de biblioteca) não se encaixa na extensão Chromium, e a atividade pública observada (18 commits, sem estrelas) não justificou incorporar um módulo externo.

### Revisão open source da exportação de PDF anotado

Em 27/12/2026 foram avaliados dois projetos mantidos para gerar PDF no navegador:

- [pdf-lib](https://github.com/Hopding/pdf-lib) — licença MIT, 8.731 estrelas, repositório não arquivado, último push em 17/07/2024, suíte própria em `tests/` com Jest; a atividade recente é menor e o projeto é TypeScript com bundle próprio.
- [jsPDF](https://github.com/parallax/jsPDF) — licença MIT, 31.314 estrelas, repositório não arquivado, último push em 21/12/2026, suíte própria em `test/`; é ativo, mas traz um gerador completo com fontes e dependências que não são necessárias aqui.

Nenhuma das duas suítes externas foi executada porque não houve adoção. Para este escopo — apenas embrulhar uma imagem JPEG por página, com tamanho de página e sumário `xref` — foi escolhido um escritor PDF 1.4 interno e pequeno em `pdf-annotated.js`, reutilizando a renderização já existente em canvas/PDF.js. Isso evita novas dependências, licenças de terceiros, build step e código remoto, mantém o funcionamento offline e permite cobrir 100% do código novo. Nenhum código de pdf-lib, jsPDF, Paperthread ou TrackMyCourse foi copiado; `THIRD_PARTY.md` permanece inalterado.

### Revisão open source das miniaturas

As miniaturas reutilizam o PDF.js já vendorizado nas duas variantes (Apache-2.0, licença em `vendor/pdfjs/LICENSE`), renderizando cada página em escala reduzida com `getPage().render()` e `cleanup()`, e reaproveitam `pdfShelf`, `pdfText.paintItems` e `SoaaPdfInk.drawPdfInk` para as folhas extras. Não foi adicionada biblioteca de miniaturas, carrossel ou cache de imagens: o escopo exige apenas um canvas por linha e observação das linhas visíveis. Nenhum código externo novo foi copiado; `THIRD_PARTY.md` permanece inalterado.
