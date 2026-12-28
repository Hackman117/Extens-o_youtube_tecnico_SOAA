# YouTube Técnico → SOAA para Chrome e Microsoft Edge

## Leitura de documentação e PDF

A extensão grava posição de rolagem de páginas web e checkpoints de PDFs em leitores acessíveis, incluindo página atual e anotações vinculadas ao curso/matéria no SQLite local do SOAA. A fila da extensão mantém os envios até o SOAA voltar a responder.

### PDF local no Edge ou Chrome

1. Abra a extensão e clique em **Abrir PDF local no leitor SOAA**. Se a aba do arquivo for identificada, você também pode usar **Acompanhar PDF no leitor SOAA**.
2. Clique em **Escolher PDF** e selecione o arquivo ou use **PDFs recentes → Retomar** para uma cópia guardada. O seletor dispensa permissão geral de acesso aos arquivos.
3. Na primeira leitura, digite a página em que parou e pressione Enter. O visualizador nativo não comunica o número atual. A abertura do documento sozinha não grava a página 1.
4. Use **Anterior**, **Próxima**, as setas esquerda e direita ou role além da borda da página. Para retomar, abra o mesmo arquivo novamente no leitor da extensão e no mesmo perfil.

O leitor usa PDF.js 6.5.438, distribuído localmente sob [Apache 2.0](vendor/pdfjs/LICENSE); `compat.js` e `pdf-compat.js` (mais `pdf-worker.js` no worker) fornecem os polyfills necessários sem alterar o código vendorizado. O PDF permanece no aparelho. O navegador guarda a posição pelo hash do arquivo. O SOAA recebe o nome, o identificador, a página e o total. O leitor usa uma referência baseada no conteúdo em vez de abrir diretamente o caminho local. A visualização é por página, sem os recursos de edição do visualizador nativo; a ferramenta **Borracha parcial** recorta apenas o trecho tocado do traço, preservando o restante; **Régua (linha reta)**, **Seta**, **Retângulo** e **Elipse** desenham formas por arraste e são salvas como tinta comum. **Laço** seleciona os traços com ao menos um ponto dentro do polígono desenhado, e arrastar dentro da seleção move apenas esses traços; salve a anotação para manter a nova posição. O campo **Posição no caderno** e o indicador `Posição no caderno: X de N` separam a posição da folha no caderno da numeração física exibida em **Página original** e na lista; reabrir o arquivo restaura a mesma ordem e a página correspondente. **Adicionar página** cria folhas extras e **Adicionar antes da página 1** insere no início do caderno; o campo **Título da folha** personaliza o nome, e **Mover ↑/↓**, **Excluir folha** (com confirmação) e **Desfazer exclusão** alteram só o caderno local, preservando tinta, nota, imagens e o PDF original. O painel **Texto livre** cria caixas de texto editáveis na página. Em **Pasta dos arquivos editados**, **Escolher pasta de destino** grava os PNGs exportados em uma pasta escolhida no Edge/Chrome (com permissão pedida pelo navegador) e **Usar Downloads** restaura a pasta padrão. O painel **Buscar no PDF** pesquisa texto por página física, ignorando acentos e maiúsculas, com destaque e navegação entre ocorrências. O painel **Destacar texto** torna o texto do PDF selecionável, registra trechos por página com destaque amarelo e remoção, fica restrito à sessão no modo demo e avisa em PDFs digitalizados que o texto não está disponível e pode exigir OCR. O painel **Backup do caderno** exporta e restaura folhas extras, imagens, textos, notas, favoritas, ferramenta, trechos destacados e tinta em JSON versionado, sem copiar os bytes do PDF, mostrando tamanho e espaço disponível e validando o arquivo antes de substituir o caderno. O painel **Exportar caderno** gera um novo PDF multipágina na ordem do caderno com páginas físicas e folhas extras, papel, imagens, texto livre, destaques e tinta, sem alterar o original; a saída é rasterizada em JPEG, limitada a 300 páginas e 100 MB, recebe o sufixo `-anotado.pdf`, salva na pasta escolhida ou baixa para Downloads e avisa no modo demo ou com tinta não salva. A lista de páginas mostra miniaturas das páginas físicas e folhas extras na ordem do caderno, carregadas sob demanda para as linhas visíveis. Trocar de PDF sem recarregar o leitor atualiza o novo documento em **PDFs recentes**, inclusive quando a leitura começa em página física explícita.

### Documentação

A barra acompanha a janela ou o painel principal rolável, ignorando menus laterais. Use **Marcar leitura** para salvar a posição. **Na fila** indica que o SOAA ainda não confirmou o recebimento. Em páginas com conteúdo dentro de um iframe de outra origem, abra o documento diretamente.

O acompanhamento inicia nos domínios de documentação listados no manifesto. Para outro site, abra o popup e escolha **Ativar acompanhamento neste site**; a extensão solicita permissão opcional para aquele domínio e injeta os scripts na aba atual. URL/título e posição são sincronizados; texto só é enviado após captura explícita.

Esta variante usa Manifest V3 com service worker e APIs Chromium. Funciona em Google Chrome e Microsoft Edge recentes. Ela não pede nem simula os contêineres isolados do Firefox; os estudos ficam separados pelos perfis de navegador e por um rótulo opcional salvo no SOAA.

## Instalar para testar

1. Extraia o projeto para uma pasta permanente.
2. No Chrome, abra `chrome://extensions`; no Edge, abra `edge://extensions`.
3. Ative **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação** (*Load unpacked*).
5. Selecione a pasta `chromium-edge` (a pasta que contém o `manifest.json`).
6. Atualize a página do YouTube aberta antes de testar.
7. Abra o SOAA, use **Configurações → Conectar extensão** para copiar o código temporário, abra as opções desta extensão e cole-o em **Conexão autenticada com o SOAA**. Repita após reiniciar o SOAA; o código expira ao fechar o aplicativo.

Essa instalação de desenvolvimento permanece instalada enquanto a pasta não for movida ou apagada. Para publicar ou distribuir um pacote, use a Chrome Web Store ou o Microsoft Edge Add-ons, respeitando a assinatura de cada loja.

## Privacidade e funções

### Modo demo do popup

Use **Modo demo** no cabeçalho para testar seleção de curso/matéria, progresso de aula, Brain Dump e Pomodoro/Deep Work sem escrever no SQLite do SOAA. O estado fictício fica separado no armazenamento local da extensão e checkpoints reais ficam suspensos até sair do modo demo.

O popup permite pesquisar livros pelo título e autor. **Pesquisar no Google** abre os resultados amplos da web em uma nova aba, também no modo demo. Na página de pesquisa, **Verificar sites desta aba** extrai, somente após clique do usuário, até 100 domínios dos links visíveis: verde para catálogos/editoras/fontes abertas reconhecidos e vermelho para não verificados. Vermelho não é uma declaração de ilegalidade; confira a licença. Não navega nos resultados e nada é baixado.

- O progresso, notas e trechos selecionados são enviados à ponte local do SOAA em `127.0.0.1:3333`; a fila fica no armazenamento local da extensão quando o app estiver fechado.
- O acesso opcional à YouTube Data API e ao OAuth do Google faz requisições ao Google para obter playlists. Essas funções podem ficar sem configuração para testar somente a ponte local.
- A extensão não automatiza curtidas, inscrições, comentários ou reprodução em segundo plano.
- Não há integração com Firefox Multi-Account Containers. Chrome e Edge isolam sessões usando perfis de navegador próprios, que o usuário configura no navegador.

## Integração local

Abra o SOAA Desktop antes do teste. Em uma aba do YouTube, reproduza um vídeo e pause após alguns segundos; o checkpoint deve aparecer em **Materiais web**. Para capturar trecho de documentação, selecione o texto e use o popup da extensão.

Se ativar OAuth, configure no Google Cloud o Client ID para extensão Chrome e copie o Redirect URI que aparece nas Opções. O ID da extensão carregada sem compactação precisa permanecer igual para esse URI continuar válido.

## Estrutura

A implementação compartilha a experiência com a variante Firefox, mas usa `manifest.json` e `compat.js` específicos do Chromium. `compat.js` expõe as APIs `chrome.*` no namespace `browser.*` usado pelo código compartilhado; o background roda em `background.js` como service worker.

## Testes

- `npm run test:chromium` — executa **514 testes** em 25 suítes: reutiliza as suítes compartilhadas do Firefox via `SOAA_EXTENSION_ROOT` com wrappers em `tests/`, além de `background-mv3.test.cjs` para compatibilidade `chrome`→`browser`, fallback `contextMenus` e rejeições do service worker MV3.
- Cobertura focada desta etapa: `pdf-compat.test.cjs` com **3/3 pass** em cada variante e `pdf-compat.js` 100% em linhas, branches e funções; seleção por laço e movimentação de tinta com **45/45 pass** no total entre as variantes (Firefox 23/23 e Chromium/Edge 22/22) nos testes focados (`pdf-ink`, `pdf-tool-settings`, `pdf-tool-settings-ui` e `local-pdf`) e `pdf-ink.js`/`pdf-tool-settings.js` 100% em linhas, branches e funções; contador da playlist com **18/18 pass** em `track-course` e `content-youtube` e `track-watch.js`/`content-youtube.js` 100% em linhas, branches e funções. Coberturas anteriores ficam registradas no `BACKLOG.md`: `pdf-thumbnails.js`, `pdf-annotated.js`, `pdf-text.js`, `pdf-excerpt.js`, `pdf-backup.js` e `pdf-search.js` 100% em linhas, branches e funções (6/6, 6/6, 3/3, 8/8, 8/8 e 6/6), `pdf-sheet-actions.test.cjs` 13/13, `contracts.test.cjs` 5/5 e `destroyDocument` sem ranges V8 zerados (3/3). O runner nativo do Node não publica statement coverage: statements são **não expostos**, não 100%. A cobertura usa APIs simuladas e não substitui um smoke test em Chrome/Edge real. A validação em Chromium 150.0.7871.181 headless real confirmou laço e movimentação (um traço movido e outro intacto), contador de playlist sem duplicar o total (playlist pública com cópia oculta e visível), formas, borracha parcial, miniaturas e PDF anotado, com ausência de `pageerror`; Edge/Chrome não-headless e Firefox não-headless seguem pendentes, enquanto o Firefox 140.15.0 headless real foi validado no polyfill do PDF.js, laço, formas, borracha parcial e contador da playlist.


## Modos e vínculo de estudo (SOAA)

- **YouTube Técnico:** acompanha metadados e tempo do player visível; associa vídeo ou playlist a matéria/curso/etapa. A associação por vídeo tem precedência sobre a da playlist.
- **PDF/Livro:** PDFs acessíveis pela página podem gravar página, progresso e notas por página. Visualizadores nativos protegidos podem bloquear a captura; o popup informa a limitação e pode guardar apenas o checkpoint aproximado exposto pela URL.
- **Documentação Web:** acompanha posição e título, remove parâmetros de URL com credenciais antes de enviar, permite retomar leitura e capturar texto só após ação explícita.
- As chamadas locais do popup passam pelo service worker autenticado. A fila persiste na extensão e tenta novamente com backoff crescente. O timer do SOAA ainda não tem canal WebSocket; o popup não sincroniza o cronômetro em tempo real.
