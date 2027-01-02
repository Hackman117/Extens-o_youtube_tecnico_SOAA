# YouTube Técnico → SOAA (extensão Firefox)

## Abrir o painel no Firefox 2.3.1

Na aba da aula, pressione **Alt + Shift + S**. Se o botão estiver oculto, procure **YouTube Técnico → SOAA** no menu de extensões e fixe-o na barra. Em **about:addons**, as opções da extensão também oferecem **Abrir painel SOAA** em outra aba para consultar o diagnóstico.

Se a instalação temporária sumiu após reiniciar o Firefox, carregue **firefox/manifest.json** em **about:debugging#/runtime/this-firefox**. Se já estiver na lista, clique em **Recarregar**. Atualize as abas antigas com **F5** para renovar o canal de comunicação. O Firefox permite personalizar atalhos no gerenciador de extensões.

## Leitura de documentação e PDF

A extensão salva posição de rolagem de páginas web, oferece retomada por banner e envia checkpoints ao SOAA local. PDFs servidos dentro de uma página (por exemplo, leitores PDF.js) são registrados no banco SQLite com página atual, total conhecido, matéria/curso e anotações por página. A fila de `browser.storage.local` retransmite os POSTs quando o SOAA volta a responder.

O Firefox tem o mesmo leitor de PDF da variante Chromium/Edge: **Abrir PDF local no leitor SOAA** no popup ou **Escolher PDF** no leitor abre o PDF com PDF.js vendorizado (`vendor/pdfjs/`) e o polyfill local `pdf-compat.js`/`pdf-worker.js` para o Firefox 140, com caderno, notas, tinta, borracha parcial, régua, setas, formas, seleção por laço e movimentação de tinta, rotação de páginas físicas em **Girar página 90°**/**Restaurar rotação**, imagens com **Girar figura 90°**, **Recortar figura**/**Restaurar recorte**, **Desfazer imagem**/**Refazer imagem**, posição no caderno separada da página física do PDF, miniaturas das páginas e folhas extras na lista, folhas extras que podem ser adicionadas também antes da página 1, nomeadas no campo **Título da folha**, movidas, excluídas com confirmação e restauradas com **Desfazer exclusão**, caixas de texto livre com **Fonte** (sem serifa, com serifa, monoespaçada), **Alinhamento** (esquerda, centro, direita), **Enviar para trás**/**Trazer para frente**, **Fixar**/**Desafixar** e **Desfazer texto**/**Refazer texto**, ordem e bloqueio também disponíveis para figuras, busca textual em **Buscar no PDF**, destaque de texto selecionável em **Destacar texto** com **Estilo** (Destaque/Sublinhado/Riscado), **Cor** (Amarelo/Verde/Rosa/Azul), **Copiar seleção** e **Buscar seleção**, exportação do caderno em **Exportar caderno → Exportar PDF anotado**, backup do caderno em **Backup do caderno**, PDFs recentes e Modo prova. Trocar de PDF sem recarregar o leitor atualiza o novo documento em **PDFs recentes**, inclusive quando a leitura começa em página física explícita. Em **Pasta dos arquivos editados**, o Firefox não oferece seletor de pasta para extensões; o download de PNG continua na pasta padrão do navegador. O arquivo permanece no computador; só metadados e posição de leitura vão ao SOAA local. O leitor não carrega `compat.js`, usa `browser.*` diretamente e não lê nem injeta scripts no visualizador nativo de PDF local (`file:`): nesse caso o popup encaminha a aba ao leitor, que pede a seleção do arquivo. A rotação de página é salva localmente em `pdf-rotations:<hash>` por página física e acompanha tinta, texto, imagens, miniaturas — atualizadas imediatamente ao girar —, PNG e PDF anotado; folhas extras não giram e o modo demo mantém a rotação só na sessão.

O content script não consegue entrar em páginas internas protegidas do visualizador nativo. Para outros PDFs locais, o popup só pede permissão `file://` quando o acompanhamento de uma página HTML local é acionado; PDF local aberto no leitor não exige essa permissão nem injeção. Para PDFs servidos por site, o content script registra a página quando o visualizador é acessível pela página; caso contrário, use o leitor local pelo seletor de arquivo.

O acompanhamento começa nos domínios de documentação listados no manifesto. Para outro site, abra o popup e escolha **Ativar acompanhamento neste site**; a extensão solicita permissão opcional para aquele domínio e injeta os scripts na aba atual. URL/título e posição são sincronizados; o texto só é enviado quando você aciona a captura de trecho/anotação.

Captura **playlists**, **vídeos assistidos** e **minutos cobertos** do YouTube e
exporta tudo em JSON para importar na tela **Trilhas** do SOAA.

- Manifest V3, pensado para **Firefox 140+** (usa `background.scripts`, `browser.*` e `identity`).
- Progresso, notas rápidas e trechos selecionados são enviados apenas à ponte local do SOAA em `127.0.0.1:3333`; quando o app estiver fechado, os envios aguardam na fila local do Firefox.
- As permissões adicionais de site são solicitadas sob demanda. Os dados de estudo são enviados à aplicação SOAA local; a extensão não os sincroniza para uma nuvem.
- Os recursos opcionais de API/OAuth fazem chamadas ao Google/YouTube para metadados e playlists. Eles não são necessários para testar o rastreamento local; desligue-os/não configure credenciais se quiser limitar o teste à ponte local.
- A ponte com o app é **JSON** (arquivo). O POST para `127.0.0.1:47831` é opcional e só funciona
  se você tiver um receptor local rodando.

## Instalar (temporário, para desenvolvimento)

1. Abra `about:debugging#/runtime/this-firefox` (não use “Instalar complemento de arquivo” para o XPI de desenvolvimento).
2. Clique em **Carregar complemento temporário…**.
3. Selecione `firefox/manifest.json`.
4. Em instalação nova, o botão fica na barra principal porque o manifesto declara `action.default_area: "navbar"`. O Firefox memoriza a posição do botão por ID de extensão; se um perfil que já teve a extensão continuar com o botão apenas no menu de Extensões, fixe-o manualmente por esse menu (⚙ → Fixar).
5. No SOAA, use **Configurações → Conectar extensão** para copiar o código temporário. Abra as opções da extensão e cole em **Conexão autenticada com o SOAA**. Repita após reiniciar o desktop; o código expira ao fechar o aplicativo.

> O complemento temporário some ao fechar o Firefox. Um `.xpi` feito localmente não é assinado e o Firefox Release o rejeita como “corrompido”; para instalação permanente, o pacote precisa ser assinado pela Mozilla (AMO). A opção de assinatura desativada existe apenas no Developer Edition/Nightly e não é o fluxo recomendado.

## O que ela faz

### Modo demo do popup

Use **Modo demo** no cabeçalho para testar a seleção de curso e matéria, avanço de uma aula fictícia, comentários/Brain Dumps e um temporizador Pomodoro/Deep Work acelerado. As notas e o timer de demonstração ficam em uma chave de armazenamento separada; checkpoints reais e contagem de vídeos são suspensos enquanto o modo demo estiver ligado. Desative-o para retomar o fluxo conectado ao SOAA.

| Recurso | Onde | O que acontece |
| --- | --- | --- |
| Capturar playlist aberta | popup / menu de contexto / `Ctrl+Shift+Y` | Lê título, canal, vídeos, durações e marcações de “assistido” |
| Carregar playlist inteira | popup → *Carregar playlist inteira* | Rola a página até carregar todos os itens |
| Importar por URL | Biblioteca | Usa a YouTube Data API v3 (se houver key) ou abre a playlist em segundo plano e faz scraping |
| Descobrir cursos | Biblioteca → Cursos universitários em vídeo | Filtra o catálogo inicial MIT/Harvard e pesquisa playlists públicas por tema via YouTube Data API v3 |
| Acompanhar playlist encontrada | resultado de pesquisa → *Acompanhar playlist* | Importa metadados e aulas da playlist escolhida; depois rastreia checkpoints pelo player visível |
| Minhas playlists | Biblioteca | OAuth Google → lista playlists da conta (inclusive privadas) |
| Checkpoints do SOAA | qualquer `/watch` | Lê posição, playlist e contêiner e grava no banco local; não automatiza ações de engajamento |
| Documentação | popup em HTTPS ou Ctrl+Shift+S | Salva trecho selecionado, URL e rolagem como marcador local |
| Pesquisa de livros | popup → Pesquisar livro na web | Informa título/autor e abre uma busca ampla; a pedido, lista domínios da pesquisa Google: verde para fontes reconhecidas e vermelho para não verificadas (não significa ilegalidade); sem downloads |
| Histórico assistido | Biblioteca / Opções | Abre `/feed/history`, rola e marca os vídeos vistos nas playlists salvas |
| Player embutido | Biblioteca → *Player* | Fila da playlist, progresso automático e marcação ao chegar a 95% |
| Exportar | Biblioteca / popup | Gera o JSON v2 (`{playlists:[…]}`) para importar no SOAA |

O botão **Continuar de onde parei** altera o `currentTime` do player aberto após ação explícita do usuário. A extensão não clica em Like/Subscribe nem inicia reprodução oculta; para um teste estritamente de leitura, ignore o botão de retomada e use só checkpoints.

### Descobrir uma playlist universitária

1. Configure a API key do YouTube Data API v3 em **Opções**.
2. Na Biblioteca, digite um tema (por exemplo, `eletrônica`, `mecatrônica`, `física` ou `Harvard CS50`) e clique **Pesquisar playlists**.
3. Leia título, canal e descrição dos resultados; clique **Acompanhar playlist** só no curso que deseja adicionar.
4. A extensão importa a lista de aulas para a biblioteca local e registra o progresso quando você assiste no YouTube normalmente.

A pesquisa usa [`search.list`](https://developers.google.com/youtube/v3/docs/search/list) com `type=playlist`; não precisa login OAuth para resultados públicos, mas precisa de uma API key configurada e sujeita à quota do projeto Google. A importação lê os itens pela [`playlistItems.list`](https://developers.google.com/youtube/v3/docs/playlistItems/list). O MIT OpenCourseWare fornece páginas oficiais de curso, não uma API pública de playlists usada aqui; por isso o SOAA mantém algumas referências verificadas e usa a API oficial do YouTube para pesquisa mais ampla. A opção **Abrir busca no YouTube** continua disponível como alternativa manual.

O backlog de expansão e os critérios de aceite/teste estão em [`docs/testing/extensao-youtube-tecnico-tarefas.md`](../../docs/testing/extensao-youtube-tecnico-tarefas.md).

“Popular dados” significa importar metadados e vídeos de uma playlist escolhida. A extensão não abre um lote de vídeos nem inicia reprodução em segundo plano: isso evitaria navegação que poderia gerar tráfego ou visualizações não iniciadas pelo estudante. Depois da importação, cada vídeo segue o rastreamento normal do player visível.

## Opções (aba Opções da extensão)

- **Silo / conta** — vai no campo “onde estou assistindo”. Ex.: `conta Técnica` vira
  `YouTube — NetworkChuck (conta Técnica)` na etapa da trilha.
- **Endpoint local** — opcional (`http://127.0.0.1:47831/import`). Sem receptor, use o JSON.
- **SOAA Desktop** — a ponte local em `127.0.0.1:3333` recebe progresso e notas; com o app fechado, a extensão os mantém em fila no armazenamento local.
- **API key (YouTube Data API v3)** — permite importar playlists públicas por URL sem abrir aba.
  Crie em Google Cloud → APIs e serviços → Credenciais → Chave de API.
- **Client ID OAuth** — para “Minhas playlists”. Cadastre também o *Redirect URI* mostrado na tela
  (algo como `https://<id>.extensions.allizom.org/`) no Google Cloud → Credenciais → OAuth client ID
  (tipo *Web application*), com escopo `youtube.readonly`.
- **Histórico** — o YouTube não expõe o histórico via API; a extensão lê `/feed/history` na página.
  É preciso estar logado no YouTube naquele navegador.

> O token OAuth do Firefox é de curta duração (~1 h) e não usa refresh token. Quando expirar,
> basta clicar em **Conectar conta Google** novamente.

## Fluxo recomendado

1. Abra a playlist no YouTube e use o popup → **Salvar na biblioteca** (ou importe por URL).
2. Assista normalmente: a extensão salva checkpoints do player enquanto o vídeo toca.
3. De tempos em tempos, **Importar histórico** para marcar o que já foi visto.
4. Na Biblioteca, clique em **Exportar tudo** (ou **Exportar** em uma playlist).
5. No SOAA: **Trilhas → Importar playlists assistidas** → selecione o JSON.

## Primeiro teste local da ponte

1. Inicie o SOAA Desktop e confirme que a ponte mostra estado conectado no popup.
2. Em Firefox, abra `about:debugging#/runtime/this-firefox` → **Carregar complemento temporário…** → escolha `manifest.json` nesta pasta.
3. Abra um vídeo normal do YouTube, reproduza por pelo menos 10 segundos e pause. O checkpoint deve aparecer em **Materiais web** do SOAA.
4. Feche o SOAA, pause outro vídeo e confira que o popup indica envio enfileirado. Reabra o SOAA e aguarde o ciclo de retry (até 1 minuto).
5. Em uma página de documentação permitida, selecione texto e use o atalho indicado no popup para testar marcador e nota.

Este é um roteiro de teste manual. A pasta ainda precisa ser validada em uma sessão real do Firefox, incluindo permissões/CORS, reinstalação temporária e reconexão da fila.

Cada playlist vira uma trilha `YouTube — <título>` (modo híbrido) e cada vídeo vira uma etapa:

- recurso `youtube_tecnico`, unidade `minutos`;
- `progressCurrent` = minutos cobertos, `progressTotal` = duração;
- `whereLabel` = `YouTube — <canal> (<silo>)`;
- vídeos com 95%+ entram como **concluídos**.

## Contrato do JSON (v2)

```json
{
  "source": "youtube-tecnico-soaa",
  "version": 2,
  "exportedAt": "2026-11-11T12:00:00.000Z",
  "silo": "conta Técnica",
  "playlists": [
    {
      "id": "PLxxxxxxxx",
      "title": "Redes para devs",
      "channel": "NetworkChuck",
      "url": "https://www.youtube.com/playlist?list=PLxxxxxxxx",
      "silo": "conta Técnica",
      "platform": "youtube",
      "videoCount": 2,
      "watchedCount": 1,
      "totalMinutes": 60,
      "videos": [
        {
          "id": "dQw4w9WgXcQ",
          "title": "TCP/IP em 30 minutos",
          "durationSeconds": 1800,
          "watched": true,
          "progressPercent": 100,
          "watchedSeconds": 1800,
          "position": 0,
          "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        }
      ]
    }
  ]
}
```

O app também aceita o formato antigo `{playlist, videos}` e listas diretas de playlists.

Exemplo pronto: [`sample-export.json`](./sample-export.json).

## Estrutura

```
manifest.json     manifesto MV3 (Firefox)
background.js     API do YouTube, scraping, OAuth, histórico, cronômetro, roteador soaa:*
content.js        leitura de playlist/watch, cronômetro e leitura do histórico
lib/store.js      window.SOAA — armazenamento, normalização e exportação
popup.*           captura da aba atual, abertura do leitor de PDF e envio/exportação
library.*         playlists salvas, importação por URL, OAuth e exportação
options.*         configurações, OAuth, histórico e dados locais
player.*          player embutido com fila e progresso automático
pdf-reader.*      leitor de PDF local (PDF.js, caderno, tinta, imagens e Modo prova)
pdf-compat.js     polyfill de getOrInsertComputed para o PDF.js no Firefox 140
pdf-worker.js     worker do leitor que carrega o polyfill antes do PDF.js
pdf-*.js          módulos do leitor (páginas, histórico, mídia, caderno, backup, prova e ferramentas)
vendor/pdfjs/     PDF.js 6.5.438 vendorizado com licença
icons/            ícones 48/96/128
```

## Limitações conhecidas

- Não funciona no Chromium como está: o Chromium exige `service_worker` no lugar de
  `background.scripts` (fácil de adaptar, mas o alvo é o Firefox).
- O scraping depende do DOM do YouTube; se o layout mudar, os seletores em `content.js` precisam
  de ajuste. Nesse caso a API key + OAuth continuam funcionando para metadados.
- A API do YouTube não fornece histórico nem “assistido”; por isso o cronômetro e a leitura de
  `/feed/history`.
- Playlists privadas (“Assistir mais tarde”, “Curtidas”) só via scraping autenticado, não pela API.

## Problemas comuns

| Sintoma | Causa provável | Solução |
| --- | --- | --- |
| “Recarregue a página do YouTube (F5)” | content script ainda não injetado | recarregue a aba |
| “Sem credencial” ao importar URL | sem API key e página bloqueou o scraping | informe a API key ou abra a playlist e use o popup |
| OAuth retorna `redirect_uri_mismatch` | Redirect URI não cadastrada | copie a URI em Opções e cadastre no Google Cloud |
| “SOAA offline” | app desktop fechado ou porta local indisponível | a fila tenta reenviar a cada 30 segundos; deixe SOAA aberto para sincronizar |
| Minutos não sobem | vídeo pausado/aba em segundo plano | mantenha o vídeo tocando; o envio ocorre a cada ~15 s |


## Modos e vínculo de estudo (SOAA)

- **YouTube Técnico:** acompanha somente metadados e tempo do player visível; associa vídeo ou playlist a matéria/curso/etapa. A associação por vídeo tem precedência sobre a da playlist e é mantida localmente na extensão até sincronizar com o desktop.
- **PDF/Livro:** PDFs acessíveis pela página podem gravar página, progresso e notas por página. Visualizadores nativos protegidos podem bloquear a captura; nesses casos o popup ainda pode guardar um checkpoint aproximado, sem leitura automática do documento.
- **Documentação Web:** acompanha posição e título, remove parâmetros de URL com credenciais antes de enviar, permite retomar leitura e capturar texto só após ação explícita do usuário.
- **Contexto:** o Firefox pode informar o nome do contêiner atual, mas a extensão não cria contêineres nem atribui automaticamente matérias a eles. Configure os silos manualmente no Firefox.
- O popup usa o background como ponte autenticada para chamadas locais. A fila persiste no armazenamento da extensão e tenta novamente com backoff crescente. O timer do SOAA ainda não tem canal WebSocket; o popup não sincroniza o cronômetro em tempo real.

## Testes automatizados

Os testes da camada Firefox executam os scripts num `vm` do Node, com APIs do navegador simuladas (jsdom incluído). Eles cobrem os contratos locais e o leitor de PDF, mas não substituem smoke tests no Firefox real. O popup também tem testes de integração para pesquisa de livro, PDFs locais/recentes, falhas da ponte e modo demo.

```powershell
npm.cmd run test:firefox
npm.cmd run test:chromium
```

- `npm run test:firefox` executa **562 testes** em 24 suítes; `npm run test:chromium` executa **569 testes** em 25 suítes (as suítes compartilhadas em `firefox/tests/` são reutilizadas via `SOAA_EXTENSION_ROOT` e wrappers em `chromium-edge/tests/`).
- Cobertura focada desta etapa (seleção de texto avançada): `pdf-excerpt.test.cjs` **10/10**, `pdf-search.test.cjs` **7/7**, `pdf-backup.test.cjs` **9/9**, `pdf-annotated.test.cjs` **7/7** e `pdf-rotation.test.cjs` **4/4** em cada variante; execução LCOV focada **37/37 pass** por variante com **100% de linhas, branches e funções** em `pdf-excerpt.js`, `pdf-search.js`, `pdf-backup.js` e `pdf-annotated.js` nas métricas instrumentadas do Node (statements **não expostos**). Suítes completas em processos separados: **562/562** no Firefox (24 suítes) e **569/569** no Chromium/Edge (25 suítes). Validação headless real em Chromium 150.0.7871.181 e Firefox 140.15.0esr com o PDF fixture de 2 páginas confirmou opções/rótulos e controles desabilitados sem PDF, seleção por arraste, **Copiar seleção** com o texto na área de transferência, **Buscar seleção** retornando `1 ocorrência · Página 1`, pixels de Sublinhado verde e Riscado azul nas faixas corretas, fallback inválido para Destaque amarelo e persistência dos três trechos após recarregar e reabrir o PDF, sem `pageerror`; validação visual não-headless e E2E com canais reais seguem pendentes.
- Cobertura focada da etapa de recorte de figuras: `pdf-media.test.cjs` **8/8**, `pdf-backup.test.cjs` **9/9**, `pdf-thumbnails.test.cjs` **7/7** e `pdf-annotated.test.cjs` **7/7** em cada variante; execução LCOV focada **31/31 pass** por variante com **100% de linhas, branches e funções no recorte novo** de `pdf-media.js`, `pdf-backup.js`, `pdf-thumbnails.js` e `pdf-annotated.js` nas métricas instrumentadas do Node (statements **não expostos**; lacunas restantes dos arquivos inteiros são pré-existentes e fora do recorte: `pdf-annotated.js` 100,00% linhas/97,04% branches/100,00% funções, `pdf-thumbnails.js` 97,50/94,57/100,00, `pdf-backup.js` 98,53/99,34/97,73 e `pdf-media.js` 90,16/94,83/88,06 em linhas/branches/funções). Suítes completas em processos separados: **540/540** no Firefox (24 suítes) e **546/546** no Chromium/Edge (25 suítes). Validação headless real em Chromium 150.0.7871.181 e Firefox 140.15.0esr com o PDF fixture de 2 páginas confirmou **Recortar figura**/**Restaurar recorte**: modo de recorte, arraste de 25% a 75%, geometria e `crop`, redução dos pixels opacos de 433.376 para cerca de 110 mil com hash distinto, desfazer/refazer, bloqueio desabilitando os controles e ignorando tentativas, persistência de recorte e pixels após recarregar e reabrir o PDF, e restauração ao hash/geometria iniciais, sem `pageerror`; a validação visual não-headless e Edge/Chrome reais seguem pendentes.
- Coberturas e validações anteriores: rotação de figuras em 90° com `pdf-media.test.cjs` **4/4**, `pdf-backup.test.cjs` **8/8**, `pdf-thumbnails.test.cjs` **6/6** e `pdf-annotated.test.cjs` **6/6** em cada variante, `pdf-thumbnails.js` e `pdf-annotated.js` **100% em linhas, branches e funções** e recorte de rotação de `pdf-media.js`/`pdf-backup.js` **100% nas métricas instrumentadas** (execução LCOV das 18 suítes PDF: **106/106 pass** em cada variante; sondas headless confirmaram 90/180/270/0° com centro e dimensões preservados, pixels girados, desfazer/refazer, bloqueio e persistência); ordem e bloqueio de imagens e texto livre com `pdf-text.test.cjs` **6/6**, `pdf-media.test.cjs` **3/3** e `pdf-backup.test.cjs` **8/8** em cada variante, `pdf-text.js` com **100% em linhas, branches e funções** e recorte alterado de `pdf-media.js`/`pdf-backup.js` **100% nas métricas instrumentadas** (18 suítes PDF: **105/105 pass**; sondas headless confirmaram ordem, seleção, bloqueio com controles desabilitados/`readOnly`/classe `.locked`, proteção contra redimensionar/editar, desfazer/refazer e persistência após recarregar e reabrir); `pdf-rotation.test.cjs` com **4/4 pass** em cada variante e `pdf-rotation.js` mais o recorte alterado de `pdf-reader.js`, `pdf-media.js`, `pdf-text.js`, `pdf-excerpt.js`, `pdf-annotated.js`, `pdf-thumbnails.js` e `pdf-backup.js` com **100% em linhas, branches e funções** (statements não expostos pelo Node); `pdf-compat.test.cjs` com **3/3 pass** em cada variante e `pdf-compat.js` 100% em linhas, branches e funções; seleção por laço e movimentação de tinta com **45/45 pass** no total entre as variantes (Firefox 23/23 e Chromium/Edge 22/22) nos testes focados (`pdf-ink`, `pdf-tool-settings`, `pdf-tool-settings-ui` e `local-pdf`) e `pdf-ink.js`/`pdf-tool-settings.js` 100% em linhas, branches e funções; contador da playlist com **18/18 pass** em `track-course` e `content-youtube` por variante e `track-watch.js`/`content-youtube.js` 100% em linhas, branches e funções. Coberturas anteriores ficam registradas no `BACKLOG.md`: `pdf-thumbnails.js`, `pdf-annotated.js`, `pdf-text.js`, `pdf-excerpt.js`, `pdf-backup.js` e `pdf-search.js` 100% em linhas, branches e funções (6/6, 6/6, 3/3, 8/8, 8/8 e 6/6), `pdf-sheet-actions.test.cjs` 13/13, `contracts.test.cjs` 5/5 e `destroyDocument` sem ranges V8 zerados (3/3). O runner nativo do Node **não publica statements** — statements são **não medidos**, não 100%. Validação em Chromium 150.0.7871.181 headless real confirmou laço e movimentação, contador de playlist sem duplicar o total, linha, seta, retângulo e elipse salvos com 2, 5, 5 e 41 pontos e pixels corretos, um traço recortado em dois segmentos pela borracha parcial, além das miniaturas e da exportação de PDF anotado, com ausência de `pageerror`. No Firefox 140.15.0 headless real, a extensão temporária instalada via Selenium/WebDriver BiDi abriu o PDF fixture de 2 páginas (após o polyfill de `getOrInsertComputed`), selecionou e moveu um traço com laço, desenhou as quatro formas, recortou o traço em dois segmentos com a borracha parcial, abriu um PDF de 413 páginas com recarga/retomada na página 34, abriu um PDF digitalizado com avisos de OCR, executou busca textual por Ctrl+F/Enter (incluindo busca sem resultado), selecionou/destacou texto, removeu o destaque e salvou outro com persistência após recarregar, criou/renomeou/moveu/excluiu/restaurou folhas extras com texto livre e tinta persistidos, exportou e restaurou um backup JSON de 2,0 KB pelo seletor de arquivo, trocou ao vivo de PDF atualizando **PDFs recentes** e retomou a cópia local na página física 2 (posição 4 de 4) com filtro e exclusão da cópia, gerou miniaturas físicas e de folha extra, exportou/reabriu um PDF anotado de 4 páginas, girou a página 1 para 90° com persistência após recarregar, isolamento da página 2, folha extra sem rotação e tinta em coordenadas canônicas (e, no Chromium, a sonda ampliada cobriu 90/180/270/0°, bloqueio com tinta não salva, texto, imagem, seleção/destaque, busca, miniatura imediata em paisagem, PNG, PDF anotado e backup/restauração), e abriu uma playlist pública com as duas cópias do contador exibindo “Aula 3 de 41”, sem `pageerror`; a validação visual não-headless e os demais recursos não cobertos seguem pendentes.
- Validação real: sondas no Firefox **162.0.2 headless** com perfil temporário novo e XPI temporário confirmaram o botão na `nav-bar` (`default_area: "navbar"`), ícone `icon-48.png`, popup em `moz-extension://`, pdf.js/worker com HTTP 200, renderização de PDF sintético de 2 páginas, leitura na página 2 enfileirada offline, histórico local, cópia no IndexedDB, retomada na página 2 após recarregar e Modo prova iniciar/pausar/retomar/finalizar. Também confirmaram que um perfil que já teve a extensão com o mesmo ID mantém o botão em `unified-extensions-area`; nesse caso, fixe-o manualmente. O fluxo visual não-headless e com o SOAA Desktop pareado continua pendente.

As suítes do leitor no Firefox mantêm paridade com o Chromium/Edge, mas cada variante mantém sua cópia independente dos testes `pdf-*`, do leitor e do manifesto.
