# Histórico de alterações

## Firefox 2.3.1

O painel abre com **Alt + Shift + S** e pelas opções. O cabeçalho exibe o ícone da extensão. Aulas abertas antes da atualização orientam a usar F5 quando perdem contato com a extensão.

## Leitor PDF · seleção de texto avançada

- O painel **Destacar texto** ganhou os seletores **Estilo** (Destaque, Sublinhado, Riscado) e **Cor** (Amarelo, Verde, Rosa, Azul), além de **Copiar seleção** e **Buscar seleção**. O trecho salvo guarda `style` e `color`; dados antigos ou inválidos assumem Destaque amarelo. O destaque preenche o retângulo, o sublinhado pinta uma faixa de 12% da altura no rodapé e o riscado pinta a mesma faixa centralizada, com traço mais forte que o preenchimento. **Copiar seleção** usa `navigator.clipboard.writeText` com o texto normalizado e **Buscar seleção** preenche **Buscar no PDF** e executa a mesma busca textual.
- Os controles ficam desabilitados sem texto selecionável, durante gravação, em folha extra ou PDF sem texto, e operações atrasadas de outra página são descartadas; falhas de área de transferência ou busca mostram aviso sem apagar a seleção. O backup aceita `style`/`color` ausentes em dados antigos e rejeita valores inválidos com “Trechos destacados inválidos no backup.”. O PDF anotado usa o mesmo `SoaaPdfExcerpts.paintExcerpts` da tela.
- `pdf-excerpt.js`, `pdf-search.js`, `pdf-backup.js`, `pdf-annotated.js`, `pdf-reader.html` e `pdf-reader.css` foram atualizados e sincronizados entre Firefox e Chromium/Edge; o Chromium/Edge mantém `compat.js` como primeiro script. O formato persistido continua compatível com dados antigos.
- TDD observado: os testes novos falharam antes da implementação (controles `#copy-excerpt`, `#search-excerpt`, `#excerpt-style` e `#excerpt-color` ausentes, `paintExcerpts`/`searchText` inexistentes, backup rejeitando estilos/cores válidos e PDF anotado sem sublinhado/riscado); depois os 37 testes focados passaram em cada variante.
- Node v26.13.0, processos separados por variante: execução LCOV focada com `pdf-excerpt.test.cjs` **10/10**, `pdf-search.test.cjs` **7/7**, `pdf-backup.test.cjs` **9/9**, `pdf-annotated.test.cjs` **7/7** e `pdf-rotation.test.cjs` **4/4** → **37/37 pass** em cada variante, com **100% de linhas, branches e funções** em `pdf-excerpt.js`, `pdf-search.js`, `pdf-backup.js` e `pdf-annotated.js` nas métricas instrumentadas do Node; statements **não são expostos** pelo runner. Suítes completas em processos separados: **562/562** no Firefox (24 suítes) e **569/569** no Chromium/Edge (25 suítes).
- Validação headless real com o PDF fixture de 2 páginas em Chromium 150.0.7871.181 e Firefox 140.15.0esr: conferiu opções/rótulos e controles desabilitados sem PDF, mensagens sem seleção, seleção real por arraste, **Copiar seleção** gravando “Acao boa para destacar” na área de transferência e **Buscar seleção** preenchendo **Buscar no PDF** e retornando `1 ocorrência · Página 1`; salvou Sublinhado verde, conferiu pixels verdes na faixa inferior e centro transparente, salvou Riscado azul com pixels azuis centrais e topo transparente, salvou valores inválidos caindo em Destaque amarelo, recarregou e reabriu o PDF preservando os três trechos com estilos/cores e pixels correspondentes, sem `pageerror`. A validação visual não-headless em Firefox, Edge e Chrome e o E2E com canais reais `msedge`/`chrome` seguem pendentes.

## Leitor PDF · recorte de figuras

- O painel **Editar imagens** ganhou **Recortar figura**/**Cancelar recorte** e **Restaurar recorte**. Com o modo ativo, arrastar sobre a figura selecionada define uma sub-região da bitmap original exibida como retângulo-guia; arrastes menores que 2% da largura ou altura, cancelamentos e perda de captura são ignorados sem alterar a figura. O recorte é não destrutivo, preserva o blob e as demais figuras, fica desabilitado sem seleção, com figura fixada ou durante gravação, participa de desfazer/refazer e é restaurado em falha de gravação.
- O recorte é persistido como `crop: {x, y, w, h}` em frações da bitmap original (`x, y >= 0`, `w, h > 0` e limites até 1). Dados antigos ou inválidos normalizam para `{0,0,1,1}`; o backup exporta o recorte normalizado, aceita a ausência do campo em backups antigos e rejeita um `crop` presente e inválido com “Imagem inválida no backup.”. A tela, as miniaturas de folhas extras (`pdf-thumbnails.js`) e o PDF anotado (`pdf-annotated.js`) usam a origem recortada em `drawImage`, inclusive combinada com rotação; redimensionar usa a proporção da bitmap recortada e **Restaurar recorte** volta à bitmap completa reajustando a caixa aos limites da página.
- `pdf-media.js`, `pdf-backup.js`, `pdf-thumbnails.js`, `pdf-annotated.js`, `pdf-reader.html` e os testes foram atualizados e sincronizados nas duas variantes; o Chromium/Edge mantém `compat.js` como primeiro script. O formato persistido continua compatível com dados antigos.
- TDD observado: os testes novos de recorte em mídia falharam antes da implementação (controles `#image-crop`/`#image-crop-reset` ausentes e origem recortada não usada no desenho), e os testes de backup, miniaturas e PDF anotado falharam contra os módulos antigos do Chromium (campo `crop` ausente e `drawImage` de 5 argumentos em vez de 9); depois os 31 testes focados passaram nas duas variantes.
- Node v26.13.0, processos separados por variante: execução LCOV focada → **31/31 pass** em cada variante (`pdf-media.test.cjs` **8/8**, `pdf-backup.test.cjs` **9/9**, `pdf-thumbnails.test.cjs` **7/7**, `pdf-annotated.test.cjs` **7/7**) com **100% de linhas, branches e funções no recorte novo** dos quatro arquivos nas métricas instrumentadas do Node; arquivos inteiros: `pdf-annotated.js` 100,00% linhas/97,04% branches/100,00% funções, `pdf-thumbnails.js` 97,50/94,57/100,00, `pdf-backup.js` 98,53/99,34/97,73 e `pdf-media.js` 90,16/94,83/88,06, com lacunas restantes pré-existentes e fora do recorte. Statements **não são expostos** pelo runner Node. Suítes completas em processos separados: **540/540** no Firefox (24 suítes) e **546/546** no Chromium/Edge (25 suítes).
- Validação headless real com o PDF fixture de 2 páginas em Chromium 150.0.7871.181 e Firefox 140.15.0esr: inseriu imagem PNG de 200×100, abriu **Editar imagens**, conferiu rótulos e **Restaurar recorte** desabilitado, ativou o modo de recorte, arrastou de 25% a 75% conferindo `crop` e geometria, pixels opacos reduzidos de 433.376 para cerca de 110 mil e hash alterado, desfez/refez, fixou a figura conferindo controles desabilitados e tentativas ignoradas, recarregou e reabriu o PDF preservando recorte e pixels, e restaurou o recorte recuperando geometria e hash iniciais, sem `pageerror`. A validação visual não-headless em Firefox, Edge/Chrome e E2E com canais reais `msedge`/`chrome` segue pendente.

## Leitor PDF · rotação de figuras em 90°

- O painel **Editar imagens** ganhou **Girar figura 90°**, desabilitado sem seleção, com figura fixada ou durante gravação. Cada clique gira a figura em 0→90→180→270→0°, preservando o centro, trocando largura e altura normalizadas conforme a proporção da página e limitando a figura aos limites da página; redimensionar uma figura girada usa a proporção trocada. Girar não altera as outras figuras, participa de desfazer/refazer e falhas de gravação restauram o estado anterior.
- A rotação é persistida como `rotation` por item (normalizada para `0` se ausente/inválida) e aplicada na tela (`pdf-media.js`), nas miniaturas de folhas extras (`pdf-thumbnails.js`) e no PDF anotado (`pdf-annotated.js`). O backup exporta a rotação normalizada, aceita backups antigos sem o campo como `0` e rejeita valores fora de 0/90/180/270 com “Imagem inválida no backup.”.
- `pdf-media.js`, `pdf-backup.js`, `pdf-thumbnails.js`, `pdf-annotated.js`, `pdf-reader.html` e os testes foram sincronizados entre Firefox e Chromium/Edge; o Chromium/Edge mantém `compat.js` como primeiro script. O formato persistido continua compatível.
- TDD observado: os testes novos falharam antes da implementação (botão `#image-rotate` ausente, backup sem exportar/validar rotação, miniaturas e PDF anotado sem transformação `rotate`/`drawImage` centralizado); depois passaram nas duas variantes. O HTML foi corrigido para iniciar o botão desabilitado.
- Node v26.13.0, processos separados por variante: execução limpa `--test-isolation=none --test-concurrency=1 --experimental-test-coverage` das 18 suítes PDF → **106/106 pass** em cada variante; `pdf-thumbnails.js` e `pdf-annotated.js` com **100% em linhas, branches e funções** e o recorte de rotação de `pdf-media.js` com **100% nas métricas instrumentadas** (`pdf-backup.test.cjs` isolado **8/8** em cada variante; lacunas restantes dos arquivos inteiros em `pdf-media.js` e `pdf-backup.js` são pré-existentes/fora do recorte). Statements **não são expostos** pelo runner Node. Suítes completas em processos separados: **533/533** no Firefox (24 suítes) e **539/539** no Chromium/Edge (25 suítes).
- Validação headless real com o PDF fixture de 2 páginas em Chromium 150.0.7871.181 e Firefox 140.15.0esr: inseriu uma imagem PNG de 200×100, abriu **Editar imagens**, girou para 90° conferindo geometria e centro preservados, comparou pixels antes/depois, desfez/refez, fixou a figura conferindo **Girar figura 90°** desabilitado e tentativa ignorada, desfixou, girou para 180°, recarregou o leitor e reabriu o PDF conferindo rotação 180°, desbloqueio, botão habilitado e pixels iguais, sem `pageerror`. A validação visual não-headless em Firefox, Edge/Chrome e E2E com canais reais `msedge`/`chrome` segue pendente.

## Leitor PDF · ordem e bloqueio de imagens e texto livre

- O painel **Editar imagens** ganhou **Trazer figura para frente**, **Enviar figura para trás** e **Fixar figura**/**Desafixar figura**; o painel **Texto livre** ganhou **Trazer texto para frente**, **Enviar texto para trás** e **Fixar texto**/**Desafixar texto**. A ordem de pintura segue a ordem dos itens, a seleção acompanha o item movido, operações na extremidade, com item bloqueado ou durante gravação são ignoradas e os botões de bloqueio expõem `aria-pressed`. Ordem e bloqueio persistem por PDF/página no IndexedDB local, participam de desfazer/refazer e entram no backup.
- Caixas e figuras fixadas ficam protegidas contra edição de texto, arraste, redimensionamento, remoção e mudança de ordem; o desbloqueio continua disponível e falhas de gravação restauram estado e rótulos. Dados antigos ou com `locked` inválido assumem desbloqueados (`locked === true`); o backup exporta o booleano, aceita backups antigos sem o campo e rejeita valor não booleano com “Imagem inválida no backup.”.
- `pdf-text.js`, `pdf-media.js`, `pdf-backup.js`, `pdf-reader.html` e `pdf-reader.css` foram atualizados e sincronizados entre Firefox e Chromium/Edge; o Chromium/Edge mantém `compat.js` como primeiro script. O formato persistido continua compatível.
- TDD observado: os testes novos falharam antes da implementação (botões ausentes com `Cannot read properties of null (reading 'textContent')`, `locked` ausente no backup e `locked:"yes"` aceito); depois `pdf-text.test.cjs` **6/6**, `pdf-media.test.cjs` **3/3** e `pdf-backup.test.cjs` **8/8** passaram em cada variante.
- Node v26.13.0, processos separados por variante: execução limpa `--test-isolation=none --test-concurrency=1 --experimental-test-coverage` das 18 suítes PDF → **105/105 pass** em cada variante; `pdf-text.js` com **100% em linhas, branches e funções** e o recorte alterado de `pdf-media.js` e `pdf-backup.js` com **100% nas métricas instrumentadas** (`pdf-backup.test.cjs` isolado **8/8** em cada variante); statements **não são expostos** pelo runner Node e lacunas restantes dos arquivos inteiros são pré-existentes e fora do recorte. Suítes completas em processos separados: **532/532** no Firefox (24 suítes) e **538/538** no Chromium/Edge (25 suítes); uma execução concorrente com sondas de navegador teve falha de tempo em `pdf-sheet-actions.test.cjs` no Chromium/Edge, com o arquivo isolado passando **13/13** e a repetição isolada **538/538**.
- Validação headless real com o PDF fixture de 2 páginas em Chromium 150.0.7871.181 e Firefox 140.15.0esr: conferiu os rótulos e o estado inicial dos controles, reordenou três figuras (0,2/0,4/0,6) e três textos (A/B/C) para frente e para trás com seleção e DOM acompanhando, fixou figura e texto conferindo controles desabilitados, `readOnly`, alça desabilitada e classe `.locked`, ignorou tentativa de redimensionar/editar o item fixado, executou desfazer/refazer do bloqueio e preservou ordem e bloqueio após recarregar e reabrir o PDF, sem `pageerror`. A validação visual não-headless em Firefox, Edge/Chrome e E2E com canais reais `msedge`/`chrome` seguem pendentes.

## Verificação da conexão em navegadores reais

A suíte de QA testa reconexão automática, entrega única da nota pendente e remoção do ouvinte do painel ao sair da aula em Chrome, Edge e Firefox.

## Conexão automática com o SOAA

A extensão tenta reconectar ao salvar o pareamento e ao sair do modo demo. O diagnóstico permite repetir a tentativa e diferencia código recusado, aplicativo indisponível e versão antiga. Consultas de leitura bloqueadas por ausência de Origin podem usar o transporte POST autenticado do SOAA atualizado.

## YouTube · botão de estudo móvel

O atalho começa no alto da página e pode ser movido ou ocultado. O comando **Mostrar SOAA na página** na aba **Estudo** recupera o painel. A tela cheia do player fica livre do atalho.

## Leitor PDF · fontes e alinhamento em texto livre

- O painel **Texto livre** ganhou os seletores **Fonte** (sem serifa, com serifa e monoespaçada) e **Alinhamento** (esquerda, centro e direita), com padrões `sans` e `left`. Os valores são normalizados ao abrir e ao pintar, caixas antigas ou com valores inválidos assumem os padrões, as escolhas persistem por PDF/página no IndexedDB, participam de desfazer/refazer e do backup, são restauradas em falha de gravação e são respeitadas na tela, na exportação PNG, na impressão, nas miniaturas e no **Exportar PDF anotado**. O formato persistido continua compatível com caixas antigas.
- `pdf-text.js`, `pdf-reader.html` e os testes foram atualizados e sincronizados entre Firefox e Chromium/Edge; o Chromium/Edge mantém `compat.js` como primeiro script. `pdf-backup.js` já preservava os novos campos ao copiar as caixas e `pdf-annotated.js`/`pdf-thumbnails.js` usam a mesma pintura atualizada.
- TDD observado: o novo teste em `pdf-text.test.cjs` falhou antes da implementação porque `#text-font` não existia (`Cannot read properties of null (reading 'options')`); depois `pdf-text.test.cjs` passou **5/5** em cada variante. Os testes de backup e de exportação anotada foram ampliados para conferir a preservação e a pintura com fonte/alinhamento; `pdf-backup.test.cjs` passou **8/8** e `pdf-annotated.test.cjs` **6/6** em cada variante.
- Node v26.13.0, execução limpa `--test-isolation=none --test-concurrency=1 --experimental-test-coverage` de 18 suítes PDF em cada variante (excluindo `pdf-backup`, `pdf-exam-reader` e `pdf-tool-settings-ui` para evitar deslocamento de offsets) → **103/103 pass**; `pdf-text.js` e `pdf-annotated.js` ficaram com **100% em linhas, branches e funções** nas métricas instrumentadas; statements **não são expostos** pelo runner Node. Suítes completas em processos separados: **530/530** no Firefox (24 suítes) e **536/536** no Chromium/Edge (25 suítes). Uma execução concorrente das duas suítes completas teve uma falha de tempo em `pdf-sheet-actions.test.cjs` (529/530 no Firefox); o arquivo isolado passou **13/13** e a repetição isolada da suíte Firefox passou **530/530**.
- Validação headless real em Chromium 150.0.7871.181 e Firefox 140.15.0: carregou a extensão de cada variante e o PDF fixture de 2 páginas, conferiu **Fonte**/**Alinhamento** desabilitados inicialmente e as opções `sans/serif/mono` e `left/center/right`; escolheu `serif`/`center`, verificou persistência, estilo computado (Georgia/center) e a chamada real de `fillText` centralizada na caixa; trocou para `mono`/`right`, conferiu monoespaçada/right e a âncora na borda direita; desfez/refez os passos de alinhamento e fonte; recarregou o leitor preservando `mono`/`right` com histórico limpo; injetou caixas antigas e inválidas (`comic`/`justify` e sem campos) e confirmou normalização e gravação como `sans`/`left`, sem `pageerror`. A conferência visual não-headless permanece pendente.

## YouTube · atualização com aula aberta

O rastreador verifica a disponibilidade da extensão antes de transmitir o progresso e trata a perda do contexto na inicialização. O painel interrompe as consultas e avisa quando a aba precisa ser recarregada.

## Leitor PDF · refazer em texto livre e imagens

- O painel **Texto livre** ganhou **Refazer texto** e o painel **Inserir** ganhou **Refazer imagem**, simétricos ao desfazer existente. Cada página mantém até oito alterações no histórico; refazer reaplica a edição desfeita preservando o identificador da caixa de texto e restaurando a figura, posição, tamanho, papel e blob sem alterar as demais figuras. Falha de gravação ou operação ocupada preservam o refazer disponível, nova edição bem-sucedida ou reabertura/troca de página limpam o refazer e o modo demo mantém o histórico só na sessão. O formato persistido, o backup e o PDF original não mudam.
- `pdf-text.js`, `pdf-media.js`, `pdf-reader.html` e os testes foram atualizados e sincronizados entre Firefox e Chromium/Edge; o HTML das duas variantes inclui os novos botões desabilitados inicialmente e o Chromium/Edge mantém `compat.js` como primeiro script.
- TDD observado: os novos testes em `pdf-text.test.cjs` e `pdf-media.test.cjs` falharam antes da implementação porque `#text-redo` e `#media-redo` não existiam (`Cannot read properties of null (reading 'textContent')`); depois `pdf-text.test.cjs` passou **4/4** e `pdf-media.test.cjs` passou **2/2** em cada variante. Node v26.13.0, execução limpa `--test-isolation=none --test-concurrency=1 --experimental-test-coverage` de 18 suítes PDF em cada variante (excluindo `pdf-backup`, `pdf-exam-reader` e `pdf-tool-settings-ui` para evitar deslocamento de offsets) → **102/102 pass**; `pdf-text.js` com **100% em linhas, branches e funções** e o recorte alterado de `pdf-media.js` com **100%** nas mesmas métricas; statements **não são expostos** pelo runner Node. Suítes completas em processos separados: **529/529** no Firefox (24 suítes) e **535/535** no Chromium/Edge (25 suítes).
- Validação headless real com o PDF fixture de 2 páginas em Chromium 150.0.7871.181 e Firefox 140.15.0esr: carregou a extensão de cada variante, conferiu **Refazer imagem** e **Refazer texto** desabilitados inicialmente, inseriu uma figura, redimensionou de 0,62 para 0,3, desfez para 0,62 e refez para 0,3, editou a caixa de texto para “Primeiro” e “Segundo”, desfez para “Primeiro” e refez para “Segundo”, e recarregou o leitor e reabriu o PDF preservando 0,3 e “Segundo” com os botões de refazer desabilitados, sem `pageerror`. A conferência visual não-headless permanece pendente.

## Leitor PDF · rotação de páginas físicas

- O leitor ganhou **Girar página 90°** e **Restaurar rotação**, com estado `Rotação: X°/360°` e persistência local por página física em `pdf-rotations:<hash>`. As camadas continuam em coordenadas canônicas; o helper `SoaaPdfRotation` (`pdf-rotation.js`) converte ponteiro/retângulos conforme a rotação ativa e gira o canvas antes de PNG, miniaturas e **Exportar PDF anotado**, preservando tinta, seleção, busca, destaques, imagens, texto livre e o PDF original; a lista de miniaturas é atualizada imediatamente ao girar ou restaurar a página. Folhas extras não giram. Girar bloqueia com tinta não salva ou traço ativo, verifica mudança de modo demo durante a gravação, informa falha de armazenamento e, no modo demo, mantém a rotação só na sessão. O backup do caderno inclui e valida `pdf-rotations:<hash>`.
- TDD: `pdf-rotation.test.cjs` foi escrito antes da implementação e falhou pela ausência dos helpers/controles; a versão final cobre helpers, leitor, guarda de abertura, corrida ao trocar de PDF durante gravação, proteção de tinta, modo demo, backup (incluindo validação de tinta), módulos e exportação/anotação/miniaturas. `pdf-rotation.test.cjs` passou **4/4** em cada variante.
- Node v26.13.0, execução única `--test-isolation=none` das suítes PDF para LCOV sem deslocamento de offsets: `pdf-rotation.js` e o recorte alterado de `pdf-reader.js`, `pdf-media.js`, `pdf-text.js`, `pdf-excerpt.js`, `pdf-annotated.js`, `pdf-thumbnails.js` e `pdf-backup.js` ficaram com **100% em linhas, branches e funções** nas métricas instrumentadas do Node; statements **não são expostos** pelo runner. Suítes completas em processos separados: **526/526** no Firefox (24 suítes) e **532/532** no Chromium/Edge (25 suítes).
- Validação headless real com o PDF fixture de 2 páginas: em Chromium 150.0.7871.181 e Firefox 140.15.0, girou a página 1 para 90°, conferiu medidas do palco e do canvas girado (aspecto, conteúdo contido e preenchimento), persistência após recarregar, página 2 em 0°, folha extra sem rotação (`Folhas extras não têm rotação.`), gravação de tinta convertida para coordenadas canônicas (traço horizontal na tela virou vertical no armazenamento, sem `pageerror`) e estado `Rotação: 90°/360°`. No Chromium, uma sonda ampliada percorreu 90/180/270/0°, confirmou o bloqueio `Salve a anotação antes de girar a página.` com tinta não salva, caixa de texto e imagem contidas no palco girado, seleção/destaque e busca convertidos para coordenadas canônicas, miniatura atualizada imediatamente para 102×72 (paisagem), PNG e PDF anotado girados e restauração do backup com texto/imagem/destaque/rotação preservados, sem `pageerror`. A conferência visual não-headless (CSS container queries/aspect-ratio/impressão) e a validação visual das demais camadas giradas em Firefox/Edge não-headless seguem pendentes.

## 28/12/2026 · limpeza após recarga da extensão

- O content script do YouTube agora envolve `browser.runtime.sendMessage` de forma que captura tanto exceção síncrona quanto rejeição assíncrona; ao receber `Extension context invalidated`, remove timers, observer e listeners e passa a ignorar os callbacks antigos. Isso evita o erro repetido no console e libera referências da página depois que a extensão é recarregada.
- Testes da extensão standalone: reconexão Firefox/heartbeat **2/2**, heartbeat Chromium/Edge **1/1**, conteúdo YouTube Firefox + Chromium/Edge **28/28**. O script YouTube da cópia embarcada também fechou **100%** em linhas, branches e funções nas duas variantes.
- A execução ampla standalone Firefox passou **524/526**; dois testes de rotação do PDF falharam sob carga, mas `firefox/tests/pdf-rotation.test.cjs` isolado passou **4/4**. A suíte ampla standalone Chromium/Edge não foi repetida nesta rodada.
- Após atualizar a extensão, recarregue abas YouTube que já estavam abertas para descartar content scripts antigos.

## Recuperação após recarregar a extensão e pareamento Edge

- O servidor local do SOAA aceita também a origem `extension://<id>` usada pelo Edge; continua bloqueando origem de páginas web. O exe Tauri de release com a correção foi compilado, e o smoke HTTP chegou ao 401 de autenticação nas origens Firefox, Chrome e Edge.
- O content script do YouTube trata `Extension context invalidated` sincronamente e por rejeição, removendo timer, observer e listeners antigos para evitar erro repetido e retenção de referências. Recarregue uma vez as abas do YouTube que já estavam abertas quando a extensão foi atualizada.
- Suítes completas em 28/12/2026: pacote standalone Firefox **517/517**; Chromium/Edge **523/523**. As cópias embarcadas no SOAA passaram **361/361** e **372/372**.
- Smoke visual real com os três navegadores e token de pareamento permanece pendente; o ambiente de controle de tela foi interrompido pelo usuário. O instalador MSI também não foi gerado porque falta ícone `.ico` configurado no projeto.

## Pareamento local com o SOAA mais claro

- O popup agora oferece **Login / conectar ao SOAA** e abre diretamente as opções de pareamento. A opção local aparece como **Conectar ao SOAA Desktop**, pede o código copiado no aplicativo e explica que não é a autenticação Google.
- Após validar o token local, o heartbeat reconecta automaticamente e tenta reenviar a fila quando o SOAA responde; falhas e tokens recusados mantêm os registros locais para tentar novamente.
- TDD: os testes foram feitos falhar primeiro para confirmar que os rótulos/CTA não existiam; Firefox e Chromium/Edge verificam o clique que abre as opções, o estado de pareamento, erro 401 e Desktop offline.
- Suítes completas após a alteração: Firefox **516/516** e Chromium/Edge **522/522**. Statements não são informados pelo runner Node. Confirmação visual em navegador não-headless ainda pendente.

## Leitor PDF · compatibilidade do PDF.js no Firefox 140

- O PDF.js vendorizado 6.5.438 usa `Map.prototype.getOrInsertComputed` (e `WeakMap`), que não existe no Firefox 140.15.0esr; a renderização falhava com `TypeError: this[#Wa].getOrInsertComputed is not a function` e o leitor mostrava “Não foi possível exibir a página. A posição anterior foi preservada.”. Foi adicionado `pdf-compat.js` com polyfill mínimo apenas quando o método nativo falta, carregado antes do PDF.js nas duas variantes, e `pdf-worker.js` importa o mesmo polyfill antes do worker do PDF.js; `pdf-reader.js` aponta `GlobalWorkerOptions.workerSrc` para `pdf-worker.js`. O Chromium/Edge mantém `compat.js` como primeiro script e também carrega `pdf-compat.js`; os arquivos vendorizados do PDF.js não foram alterados.
- TDD observado: `pdf-compat.test.cjs` falhou antes da implementação com `ENOENT` para `pdf-compat.js` e ausência do script no HTML; depois os 3 testes por variante passaram, cobrindo `Map` e `WeakMap` sem sobrescrever nativo, inserção calculada uma única vez, valor existente sem chamar callback, `undefined` armazenado e callback inválido.
- Node v26.13.0, processos separados: `pdf-compat.test.cjs` → **3/3 pass** em cada variante; `pdf-compat.js` com **100,00% em linhas, branches e funções**. Statements **não medidos** pelo Node. Foco adicional (`pdf-compat`, `contracts`, `local-pdf`, `pdf-tool-settings-ui` e `pdf-file-access`): **19/19 pass** no Firefox e **18/18 pass** no Chromium/Edge. Suítes completas em processos separados: **510/510** no Firefox (24 suítes) e **514/514** no Chromium/Edge (25 suítes).
- Validação em Firefox 140.15.0 headless real: carregou a extensão temporária via Selenium/WebDriver BiDi e abriu o PDF fixture de 2 páginas; o laço selecionou e moveu um traço preservando o segundo, a régua, seta, retângulo e elipse salvaram 2, 5, 5 e 41 pontos com pixels corretos, e a borracha parcial recortou o traço em dois segmentos (`[485,499]` e `[515,499]`), sem `pageerror`. Em Chromium 150.0.7871.181 headless real, o fluxo de laço continuou passando após a mudança.
- Validação complementar no Firefox 140.15.0 headless real, na mesma extensão temporária: abriu um PDF sintético de 413 páginas (página 33 azul e 34 vermelha), recarregou o leitor e retomou a página 34 com o worker recriado, abriu um PDF digitalizado (imagem sem texto) com avisos de OCR na busca e nos destaques, executou busca textual real (`1 ocorrência · Página 1`, destaque pintado), selecionou texto por arraste e persistiu o trecho após recarregar, gerou miniaturas das páginas físicas e de uma folha extra com papel quadriculado/texto, exportou um PDF anotado de 4 páginas (`highlight-fixture-anotado.pdf`, 303.192 bytes) e o reabriu no próprio leitor preservando papel/texto/tinta, tinta/destaque, folha extra em branco e a página azul original, sem `pageerror`. Validação visual não-headless pendente.
- Segunda sonda no Firefox 140.15.0 headless real: Ctrl+F focou **Buscar no PDF** e Enter executou a busca (`1 ocorrência · Página 1`) e uma busca sem resultado exibiu o aviso; **Remover destaque** apagou a pintura e nova seleção foi salva; duas folhas extras no início foram criadas, renomeadas (**Capa** e **Rascunho**), movidas, excluídas com confirmação e restauradas na posição original; texto livre e tinta da folha extra persistiram; **Exportar backup** gerou JSON `soaa-pdf-notebook` v1 de 2,0 KB com folhas, texto, tinta e trecho destacado, e **Restaurar backup** pelo seletor de arquivo devolveu tudo com o PDF aberto, mesmo após excluir a folha e remover o destaque, com recarga do leitor preservando papel/texto/tinta/folhas; a troca ao vivo do fixture por um PDF digitalizado atualizou **PDFs recentes**, a cópia local retomou o fixture na página física 2 (posição 4 de 4), o filtro do histórico e a exclusão da cópia funcionaram, sem `pageerror`.

## YouTube · contador de aulas da playlist sem duplicar o total

- O painel do YouTube e o metadado de progresso passaram a ler o contador da playlist apenas de elementos cujo texto seja exatamente `X / Y`, priorizando `.index-message`. O DOM do YouTube mantém uma cópia oculta e outra visível do contador dentro de `#publisher-container`; ler o `textContent` do contêiner concatenava as duas (`22 / 62922 / 629`) e exibia “Aula 22 de 62922”. Agora `track-watch.js` e `content-youtube.js` exibem “Aula 22 de 629” e enviam `index`/`total` corretos nas duas variantes.
- TDD observado: os testes novos falharam antes da correção (`Aula 22 de 62922` em `track-course.test.cjs` e `index`/`total` indefinidos em `content-youtube.test.cjs`); depois passaram em ambos os navegadores.
- Node v26.13.0, processos separados por variante: `track-course.test.cjs` + `content-youtube.test.cjs` → **18/18 pass** em cada variante; `track-watch.js` e `content-youtube.js` com **100,00% em linhas, branches e funções**. Statements **não medidos** pelo Node. Suítes completas em processos separados: **507/507** no Firefox (24 suítes) e **511/511** no Chromium/Edge (25 suítes).
- Validação em Chromium 150.0.7871.181 e Firefox 140.15.0 headless reais: carregou a extensão de cada variante em perfil temporário e abriu uma playlist pública do YouTube com as duas cópias do contador no DOM (`Computer ScienceCrashCourse1 / 411 / 41`); ao abrir o painel, o contador exibiu “Aula 3 de 41” nas duas variantes, sem `pageerror`. Em Firefox, a extensão temporária foi instalada via Selenium/WebDriver BiDi. Validação manual em navegadores não-headless pendente.

## Leitor PDF · seleção por laço e movimentação de tinta

- O seletor de ferramentas ganhou **Laço**. Arrastar com o laço seleciona os traços com ao menos um ponto dentro do polígono; arrastar dentro dos limites da seleção (tolerância de 12 pontos) move apenas os traços selecionados. O painel informa “N traço(s) selecionado(s). Arraste dentro da seleção para mover.” e “Seleção movida. Salve a anotação para manter a alteração.”; trocar de ferramenta ou página, desfazer/refazer e abrir outro PDF limpam a seleção.
- `pdf-ink.js` expõe `pointInPolygon`, `selectStrokes`, `selectionBounds`, `translateStrokes` e `drawSelection`; `translateStrokes` arredonda o deslocamento, preserva atributos e pressão, limita as coordenadas a 0..1000, não altera o array original e devolve a mesma referência quando nada muda. `pdf-tool-settings.js` aceita `lasso`, e `pdf-reader.html` inclui **Laço** antes de **Borracha parcial** nas duas variantes.
- TDD observado: os novos testes falharam antes da implementação e depois somaram **45/45 pass** no total entre as variantes (Firefox 23/23 e Chromium/Edge 22/22) nos testes focados (`pdf-ink`, `pdf-tool-settings`, `pdf-tool-settings-ui` e `local-pdf`); `pdf-ink.js` e `pdf-tool-settings.js` com **100,00% em linhas, branches e funções**. Statements **não medidos** pelo Node. Suítes completas em processos separados: **507/507** no Firefox (24 suítes) e **511/511** no Chromium/Edge (25 suítes).
- Validação em Chromium 150.0.7871.181 headless real: selecionou um traço por laço, moveu apenas a seleção e salvou dois traços com o primeiro deslocado e o segundo intacto, sem `pageerror`. Validação visual em Firefox e navegadores não-headless pendente.

## Leitor PDF · régua, setas e formas

- O seletor de ferramentas ganhou **Régua (linha reta)**, **Seta**, **Retângulo** e **Elipse**, desenhados por arraste. A seta calcula a ponta respeitando a proporção da página, e as formas são salvas como tinta comum (`pen`), continuando compatíveis com borracha parcial, desfazer/refazer, backup, miniaturas e exportação.
- `pdf-ink.js` agora expõe `isShapeMode` e `shapePoints`; `pdf-tool-settings.js` preserva as novas ferramentas nas preferências por PDF; `pdf-reader.js` e `pdf-reader.html` foram atualizados nas duas variantes.
- TDD observado: os novos testes falharam antes da implementação (`ink.isShapeMode is not a function` e seta salva com 2 pontos em vez do contorno com 5); depois `pdf-ink.test.cjs` passou 9/9 e `pdf-tool-settings.test.cjs` 2/2 por variante, com `pdf-ink.js` e `pdf-tool-settings.js` em 100% de linhas, branches e funções. Suítes completas **499/499** no Firefox (24 suítes) e **503/503** no Chromium/Edge (25 suítes); statements **não medidos** pelo Node. Validação em Chromium 150.0.7871.181 headless real desenhou as quatro formas, conferiu os pixels e salvou 2, 5, 5 e 41 pontos sem `pageerror`; validação visual em Firefox e navegadores não-headless pendente.

## Leitor PDF · borracha parcial

- A ferramenta antes chamada **Borracha de traço** passou a ser **Borracha parcial** e recorta somente o trecho do traço dentro do raio da borracha, preservando os segmentos restantes com cor, espessura, modo e pressão. O raio considera a proporção vertical da página e todas as camadas atingidas; desfazer/refazer e salvar continuam funcionando, e o traço original não é alterado no histórico.
- `pdf-ink.js` e `pdf-ink.test.cjs` atualizados e sincronizados nas duas variantes; `pdf-reader.html` renomeou a opção e o teste de integração em `local-pdf.test.cjs` confirma o recorte e o rótulo.
- TDD observado: os novos testes falharam antes da implementação (traço inteiro removido em vez de recortado) e o teste de integração falhou com o rótulo antigo; depois `pdf-ink.test.cjs` passou 7/7 por variante com `pdf-ink.js` em 100% de linhas, branches e funções. Suítes completas **496/496** no Firefox (24 suítes) e **500/500** no Chromium/Edge (25 suítes); statements **não medidos** pelo Node. Validação em Chromium 150.0.7871.181 headless real desenhou um traço, recortou o centro com a borracha parcial, salvou dois segmentos e conferiu pixels preservados nas laterais, sem `pageerror`; validação visual em Firefox e navegadores não-headless pendente.

## Leitor PDF · miniaturas no caderno

- A lista de páginas passou a exibir miniaturas das páginas físicas e das folhas extras na ordem do caderno. Páginas do PDF são renderizadas em escala reduzida pelo PDF.js; folhas extras mostram papel, imagens, texto livre e tinta. As linhas visíveis são renderizadas sob demanda com `IntersectionObserver` (ou fila sequencial sem ele), a observação anterior é desligada ao atualizar a lista e falhas viram estado de erro sem interromper a navegação.
- `pdf-thumbnails.js` novo nas duas variantes; `pdf-notebook.js`, `pdf-reader.html`, `pdf-reader.css` e testes sincronizados; `pdf-reader.html` mantém `compat.js` primeiro no Chromium/Edge.
- Testes: `pdf-thumbnails.test.cjs` 6/6 e `pdf-notebook.test.cjs` 3/3 por variante; `pdf-thumbnails.js` com 100% em linhas, branches e funções; suítes completas **494/494** no Firefox (24 suítes) e **498/498** no Chromium/Edge (25 suítes). Statements **não medidos**. Validação em Chromium 150.0.7871.181 headless real conferiu miniaturas renderizadas de páginas físicas e de folha extra com papel/texto/tinta, sem `pageerror`; validação visual em Firefox e navegadores não-headless pendente.

## Leitor PDF · exportação do caderno em PDF anotado

- O painel **Exportar caderno** ganhou o botão **Exportar PDF anotado**, que gera um novo PDF 1.4 multipágina na ordem do caderno, alternando páginas físicas e folhas extras, sem modificar o original. Cada página é rasterizada em JPEG com papel, imagens, texto livre, destaques e tinta; o arquivo recebe `-anotado.pdf`, vai para a pasta escolhida ou para Downloads e respeita os limites de 300 páginas e 100 MB. Modo demo, tinta não salva, falhas de imagem/renderização/armazenamento e cliques concorrentes são tratados com aviso; a saída é rasterizada e não mantém texto selecionável.
- Revisão open source: pdf-lib e jsPDF (MIT) foram avaliados e não adotados; o escritor interno mínimo não adiciona dependências nem altera `THIRD_PARTY.md`.
- Testes: `pdf-annotated.test.cjs` 6/6 e `pdf-text.test.cjs` 3/3 em cada variante; `pdf-annotated.js` e `pdf-text.js` com 100% em linhas, branches e funções; `pdf-sheet-actions.test.cjs` 13/13; suítes completas **487/487** no Firefox (24 suítes) e **491/491** no Chromium/Edge (25 suítes). Statements **não medidos**. Validação em Chromium 150.0.7871.181 headless real gerou PDF de 4 páginas, reabriu pelo PDF.js e conferiu camadas/ordem, download e ausência de `pageerror`; validação visual em Firefox e navegadores não-headless pendente.

## Leitor PDF · posição no caderno separada da página do PDF

- O campo de navegação agora é rotulado **Posição no caderno** e o painel exibe `Posição no caderno: X de N` em linha própria, separada de **Página original** e da lista de páginas, que mantêm a numeração física do PDF e a âncora da folha extra. Reabrir o arquivo restaura a mesma ordem das folhas e retoma a página física salva na posição correspondente do caderno.
- Testes: novos casos em `pdf-sheet-actions.test.cjs` e `pdf-notebook.test.cjs` nas duas variantes; foco **14/14 por variante** com as linhas alteradas de `pdf-reader.js` (`show`) e `pdf-notebook.js` (`render`) cobertas e sem função nova; suítes completas **480/480** no Firefox (24 suítes) e **484/484** no Chromium/Edge (25 suítes). Validação em Chromium 150.0.7871.181 headless real inserindo, movendo, reabrindo e conferindo a página física salva, sem `pageerror`. Statements **não medidos** pelo Node; validação visual em Firefox e navegadores não-headless pendente.

## Leitor PDF · destaque de texto selecionável

- Cada página física ganhou uma camada de texto selecionável (`#pdf-text-layer`) sobre a folha e o painel **Destacar texto** com **Destacar seleção**. A seleção é registrada por PDF e página em `pdf-excerpts:<hash>` com texto normalizado e até 100 retângulos; cada página aceita até 50 trechos de até 2.000 caracteres, com destaque amarelo, **Remover destaque**, modo demo restrito à sessão e limpeza ao fechar a página.
- PDFs digitalizados sem texto selecionável avisam que o texto não está disponível e podem exigir OCR; folhas extras indicam **Texto livre**. Falha ao ler, salvar ou remover preserva a seleção/lista e permite nova tentativa; operações atrasadas de uma página anterior são ignoradas. Trechos entram no **Backup do caderno** e são validados na restauração.
- Validação: Node v26.13.0; `pdf-excerpt.test.cjs` 8/8 e `pdf-backup.test.cjs` 8/8 em cada variante; `pdf-excerpt.js` e `pdf-backup.js` com 100% em linhas, branches e funções; `pdf-search.test.cjs` 6/6 em cada variante com a regressão de transparência das camadas; suítes completas **479/479** no Firefox (24 suítes) e **483/483** no Chromium/Edge (25 suítes). Statements **não medidos** pelo Node. Sondagem em Chromium 150.0.7871.181 headless real selecionou o texto por arrasto, salvou o trecho, pintou o destaque, mostrou o aviso de OCR na página sem texto e restaurou o trecho após recarregar; a validação visual em Firefox e em navegadores não-headless permanece pendente.

## Leitor PDF · falha de armazenamento preserva rascunho

- Falhas de armazenamento ao salvar nota, tinta ou posição agora mostram mensagens específicas em português e mantêm o rascunho disponível para nova tentativa: a nota continua no campo, o rabisco permanece na página e a página atual pode ser marcada novamente. A indisponibilidade da ponte local continua preservando a gravação local sem anunciar sincronização.
- Testes de regressão em `pdf-notebook.test.cjs` e `pdf-sheet-actions.test.cjs`, nas duas variantes, cobrem falha, preservação do rascunho e nova tentativa bem-sucedida. Suítes completas: **471/471** no Firefox e **475/475** no Chromium/Edge. Statements **não medidos** pelo Node; validação visual em navegador real não-headless pendente.

## Leitor PDF · página em branco corrigida

- A camada de destaques da busca (`#search-layer`) herdava `background:white` de `#page-stage canvas` e, por ficar absoluta e depois da página na ordem do DOM, cobria o PDF inteiro. Ela agora tem fundo transparente nas duas variantes, mantendo a página visível e os destaques da busca funcionando.
- Teste de regressão: `pdf-search.test.cjs` 6/6 em cada variante, confirmando no CSS computado que `#search-layer`, `#media-layer` e `#ink-overlay` são transparentes sobre `#sheet`; suítes completas 469/469 no Firefox e 473/473 no Chromium/Edge. Sondagem em Chromium 150.0.7871.181 headless real confirmou o canvas azul e o pixel central da captura de tela azul (não branco), sem erros de página. Validação visual em navegador real não-headless pendente.

## Leitor PDF · backup e restauração do caderno

- O painel **Backup do caderno** exporta e restaura um JSON versionado com posição, folhas extras, imagens, textos livres, notas, favoritas, ferramenta e tinta do PDF selecionado. O arquivo não inclui os bytes do PDF nem a pasta de destino; a exportação e a restauração não leem o conteúdo do documento, permitindo PDFs protegidos e grandes.
- O painel mostra o espaço disponível e o tamanho do backup, valida tipo, versão, hash, chaves e imagens PNG/JPEG/WebP, limita o arquivo a 100 MB, recusa o modo demo e reverte alterações locais e do IndexedDB em falha de gravação. Restaurar com o mesmo PDF aberto recarrega folhas, posição, nota e tinta; sem PDF aberto, o caderno fica guardado para a próxima abertura.
- Validação: Node v26.13.0, `pdf-backup.test.cjs` 8/8 em cada variante; `pdf-backup.js` com 100% em linhas, branches e funções; recorte `reloadAfterRestore` de `pdf-reader.js` sem ranges V8 zerados; `contracts.test.cjs` 5/5 em cada variante; suítes completas 468/468 no Firefox e 472/472 no Chromium/Edge. Statements **não medidos** pelo Node. Validação visual em navegador real não-headless pendente.

## Leitor PDF · PDFs recentes ao trocar de documento

- Trocar de PDF no mesmo leitor agora encerra o documento anterior pela tarefa de carregamento do PDF.js (`loadingTask`) e abre o novo sem recarregar a página. Antes, a chamada a `doc.destroy()` lançava `TypeError` no PDF.js vendorizado; o novo PDF não carregava e não aparecia em **PDFs recentes**.
- O novo PDF entra ou atualiza a lista local de recentes, inclusive quando a leitura começa em página física explícita (`#page=`), e cada PDF mantém sua própria página ao alternar entre documentos.
- Validação: Node v26.13.0, `pdf-recent.test.cjs` 3/3 em cada variante; `destroyDocument` em `pdf-reader.js` com 100% de linhas, branches e funções no recorte V8; sondagem em Chromium 150.0.7871.181 headless real carregou a extensão e trocou A→B→A confirmando os dois PDFs no diálogo de recentes; suítes completas 460/460 no Firefox e 464/464 no Chromium/Edge. Statements **não medidos** pelo Node. Validação visual não-headless pendente.

## Leitor PDF · busca textual

- O painel **Buscar no PDF** pesquisa o texto do documento por página física, ignorando acentos e maiúsculas/minúsculas, com trecho de contexto, lista de resultados, navegação anterior/próxima e destaque na página atual.
- Busca por botão, Enter, Ctrl+F/Cmd+F e clique no resultado; trata PDF sem texto selecionável (aviso de OCR), busca vazia, erro de leitura e cancelamento ao iniciar outra busca ou trocar de PDF.
- Validação: Node v26.13.0, `pdf-search.test.cjs` 5/5 em cada variante; `pdf-search.js` com 100% em linhas, branches e funções; focados 33/33 em cada variante; suítes completas 460/460 no Firefox e 464/464 no Chromium/Edge. Statements **não medidos**. Validação visual em navegador real não-headless pendente.

## Leitor PDF · pasta dos arquivos editados

- O painel **Pasta dos arquivos editados** oferece **Escolher pasta de destino** e **Usar Downloads** no leitor. Em Chromium/Edge, a pasta escolhida é memorizada no IndexedDB local do perfil e **Salvar página PNG** grava nela, pedindo permissão de leitura e escrita quando necessário.
- Negação de permissão, falha de escrita ou navegador sem seletor de pasta (Firefox) exibem aviso e mantêm o download pela pasta padrão; nada é sobrescrito silenciosamente.
- Validação: Node v26.13.0, processos separados por variante; `pdf-export.js` com 100% em linhas, branches e funções; `pdf-export.test.cjs` 4/4 em cada variante; suítes completas 435/435 no Firefox e 439/439 no Chromium/Edge; statements **não medidos** pelo Node. A validação visual em navegador real permanece pendente.

## Leitor PDF · caixas de texto livre

- O painel **Texto livre** cria caixas de texto sobre a página com tamanho, cor, largura, alça de movimentação, remoção e desfazer. Cada página guarda até 20 caixas de 2.000 caracteres, por arquivo e página, com modo demo restrito à sessão; o texto entra na exportação PNG e na impressão.
- Validação: Node v26.13.0, `pdf-text.test.cjs` 3/3 em cada variante; `pdf-text.js` com 100% em linhas, branches e funções; statements **não medidos**. A validação visual em navegador real permanece pendente.

## Aulas do dia e retomada por contexto

Na Biblioteca, abra **Aulas do dia**, escolha a data e expanda a aula. **Continuar aula** usa o último contexto daquele dia. **Continuar playlist** abre a última aula registrada na lista. **Continuar videoaula** usa o tempo avulso, quando disponível. Remover ou limpar a agenda preserva os pontos de estudo. No painel do YouTube, escolha o alcance do vínculo antes de selecionar a matéria ou clique em **Salvar vínculo**. A agenda local guarda até 2.000 pontos por perfil e começa a ser preenchida após a atualização.

## Planejamento de aulas do dia

- Registrados os [requisitos e testes de aceite](AULAS-DO-DIA.md) para acompanhar playlists e vídeos por matéria e gerenciar a lista diária sem apagar o histórico.

## Leitor PDF · adicionar folha antes da página 1

- O botão **Adicionar antes da página 1** cria uma folha extra no início do caderno, antes da primeira página física, preservando a ordem das folhas já existentes nesse trecho. O caderno identifica essas folhas com o rótulo **Início · …**.
- A inserção evita clique duplicado, respeita a saída de página, detecta mudança de modo, preserva o caderno em falha de armazenamento, aplica o limite de 100 folhas e fica restrita à sessão no modo demo.
- Validação: Node v26.13.0, processos separados por variante; testes focados 18/18 em cada variante; `pdf-pages.js` com 100% em linhas, branches e funções; recorte novo de `pdf-reader.js` e `pdf-notebook.js` sem linhas, blocos ou funções descobertos na inspeção V8; suítes completas 428/428 no Firefox e 432/432 no Chromium/Edge; statements **não medidos** pelo Node. A validação visual em navegador real permanece pendente.

## Leitor PDF · personalizar título das folhas extras

- O campo **Título da folha** permite nomear folhas extras com até 150 caracteres, salvando ao mudar o campo ou pressionar Enter. Título vazio usa **Folha de resposta**.
- O título personalizado aparece na página selecionada, na lista do caderno e na confirmação de exclusão; o padrão continua como **Extra N** na lista lateral. Em modo demo, fica restrito à sessão.
- Validação: Node v26.13.0, processos separados por variante; `renamePdfInsertion` em `pdf-pages.js` com 100% em linhas, branches e funções; recorte novo de `pdf-reader.js` e `pdf-notebook.js` sem linhas, blocos ou funções descobertos na inspeção V8; testes focados 15/15 em cada variante; suítes completas 425/425 no Firefox e 429/429 no Chromium/Edge; statements **não medidos** pelo Node. A validação visual em navegador real permanece pendente.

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
