<div align="center">

<img src="assets/youtube-tecnico.svg" width="960" alt="YouTube Técnico — da aula no navegador à sua trilha de estudos no SOAA Academic Center">

# YouTube Técnico · Extensão para o SOAA

**Volte ao minuto em que parou, com a dúvida que deixou anotada.**

[SOAA Academic Center](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado.) · [Painel](#painel) · [Instalação](#instalação) · [Contas satélites](#tarbol-e-contas-satélites) · [Conta Semente](#conta-semente) · [Testes](#testes)

Firefox 140+ · Chrome e Edge · Manifest V3 · GPL-3.0-only

</div>

## Conexão automática com o SOAA Desktop

Na primeira conexão de cada perfil, abra o SOAA, copie o código em **Configurações → Extensão** e, no navegador, abra **Opções → Conectar ao SOAA Desktop**. Depois disso a extensão usa o vínculo salvo ao iniciar, atualizar, sair do modo demo e a cada minuto enquanto o navegador estiver ativo. A sincronização volta quando o aplicativo estiver aberto e aceitar o pareamento.

Clique no indicador de conexão para **Reconectar agora** ou abrir o **Pareamento manual**. O modo demo pausa a conexão real. Se aparecer **Atualize o SOAA Desktop**, use uma versão que aceite a consulta autenticada por POST. O SOAA 0.1.1 pode bloquear consultas do navegador que chegam sem Origin. A conexão não depende da conta Google.

## Dois repositórios, um fluxo de estudo

| Projeto | Responsabilidade |
|---|---|
| [YouTube Técnico](https://github.com/Hackman117/Extens-o_youtube_tecnico_SOAA) | A extensão acompanha a aula no navegador, registra a posição e permite anotar dúvidas. |
| [SOAA Academic Center — repositório do aplicativo](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado.) | O aplicativo desktop organiza cursos e matérias, mantém o planejamento e salva o progresso no computador. |

Os projetos estão em **repositórios separados** e trabalham juntos por uma conexão local autenticada. Para salvar uma anotação da extensão no banco do SOAA, abra o aplicativo e [conecte a extensão](#conectar-ao-soaa).

## Por que usar com o SOAA?

Você interrompe uma aula de circuitos para consultar o livro. No dia seguinte, o título do vídeo ainda está no histórico. Mas em qual minuto surgiu a dúvida? A qual matéria ela pertence? Qual exercício você queria resolver?

O **YouTube Técnico** registra o ponto da aula e permite anotar a dúvida ali mesmo. O [**SOAA Academic Center**](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado.) reúne esses registros no computador, junto do curso, da matéria e do planejamento de estudo. Ao voltar ao vídeo, confira o ponto salvo e clique em **Retomar**.

![Exemplo de eletrônica. Escolha a aula do MIT, anote aos 08:12 por que a corrente se divide e retome para resolver o circuito.](assets/sessao.svg)

## Painel

Abra o painel na página da aula para consultar o contexto do SOAA sem trocar de janela. O painel atualiza os dados enquanto está aberto. A posição do vídeo só muda quando você escolhe retomar.

| Área | O que aparece no painel |
|---|---|
| Curso e matéria | Catálogos do SOAA para associar vídeo/playlist a uma matéria e a um curso |
| Aula e progresso | Título, posição atual e posição da playlist quando disponível |
| Retomar | Checkpoint salvo; a ação acontece somente ao clicar em “Retomar” |
| Foco | Estado do Pomodoro ou Deep Focus, com iniciar, pausar e retomar via ponte local |
| Brain Dump | Nota vinculada à aula, playlist, matéria e curso |
| Por que parei | Motivo opcional da pausa vinculado à aula, matéria, curso e foco, com histórico local |
| Conexão | Estado do SOAA, modo demo e próximo compromisso disponível |

### Leitura de PDF no Edge, Chrome e Firefox

O mesmo leitor de PDF está disponível nas extensões Firefox e Chromium/Edge. No Firefox, use **Abrir PDF local no leitor SOAA** no popup ou escolha o arquivo no próprio leitor; um PDF local aberto no visualizador nativo não é lido diretamente e pode ser acompanhado pelo leitor sem permissão `file://`.

Se o navegador bloquear um endereço local, use **Escolher PDF** ou **PDFs recentes**. Veja [acesso local e falhas de comunicação](PDF-READER.md#pdf-local-no-edge-chrome-e-firefox).

Ao retomar um PDF em outro perfil, a página recuperada do SOAA também fica salva no navegador para a próxima abertura pelo seletor. A consulta requer a ponte atualizada no SOAA Desktop.

**PDFs recentes** reúne as últimas leituras locais e as registradas no SOAA Desktop atualizado. Use **Guardar cópia do PDF atual** para retomar sem selecionar o arquivo de novo neste perfil. Para registrar a leitura no SOAA, mude de página ou clique em **Marcar leitura**. Trocar de um PDF para outro sem recarregar o leitor atualiza o novo documento na lista, inclusive quando a abertura começa em página física explícita, e preserva a página de cada arquivo. O PDF não é enviado ao aplicativo.

Use **Buscar no PDF** para localizar texto no documento: a busca ignora acentos e maiúsculas/minúsculas, lista ocorrências por página física com trecho de contexto e destaca o resultado na página atual. Funciona por botão, Enter, Ctrl+F/Cmd+F, anterior/próxima ou clique no resultado; PDFs sem texto selecionável avisam que podem exigir OCR.

Em **Destacar texto**, selecione o texto e escolha **Estilo** (Destaque, Sublinhado ou Riscado) e **Cor** (Amarelo, Verde, Rosa ou Azul) antes de **Destacar seleção**; os trechos ficam salvos por página, aparecem com a cor escolhida no leitor e no PDF anotado e podem ser removidos. Use **Copiar seleção** para copiar o texto selecionado e **Buscar seleção** para pesquisar esse trecho em **Buscar no PDF**; dados antigos ou valores inválidos continuam como destaque amarelo.

Em **Backup do caderno**, **Exportar backup** gera um JSON do PDF atual com folhas extras, imagens, caixas de texto, notas, favoritas, ferramenta e tinta, sem copiar os bytes do PDF. **Restaurar backup** valida o arquivo, mostra o tamanho e o espaço disponível, recusa modo demo e arquivos acima de 100 MB, pede confirmação antes de substituir o caderno daquele PDF e avisa quando não há espaço suficiente. Com o mesmo PDF aberto, o leitor recarrega a página e as anotações restauradas; sem PDF aberto, abra depois o mesmo arquivo para ver o caderno. O backup não inclui a cópia do PDF nem a pasta de destino dos PNGs.

Em **Exportar caderno**, **Exportar PDF anotado** cria um novo PDF multipágina na ordem do caderno, com as páginas físicas e as folhas extras, papel, imagens, caixas de texto, destaques e tinta, sem alterar o arquivo original. O resultado é rasterizado em JPEG por página, limitado a 300 páginas e 100 MB, e recebe o sufixo `-anotado.pdf`; no Chromium/Edge vai para a pasta escolhida em **Pasta dos arquivos editados**, ou para Downloads quando não houver pasta ou permissão. No modo demo e com tinta não salva, a exportação avisa e não é feita.

A lista de páginas mostra miniaturas das páginas físicas e das folhas extras na ordem do caderno, desenhadas sob demanda apenas para as linhas visíveis; nas folhas extras aparecem o papel, as imagens, as caixas de texto e a tinta.

Na página física ativa, **Girar página 90°** gira a visualização em 90/180/270 graus e **Restaurar rotação** volta a 0°; o estado aparece como `Rotação: X°/360°` e fica salvo por página do PDF. A tinta, a seleção de texto, a busca, os destaques, as imagens, as caixas de texto, as miniaturas, o PNG e o PDF anotado acompanham a rotação, e a lista de miniaturas é atualizada imediatamente ao girar; o PDF original não é alterado. Folhas extras não têm rotação; no modo demo a rotação fica só na sessão, e o backup do caderno inclui as rotações.

As folhas inseridas aparecem em verde, por exemplo **26 · Extra 1** ou **Início · Extra 1**, e podem receber um título personalizado no campo **Título da folha**. Com uma folha extra selecionada, **Mover ↑** e **Mover ↓** mudam sua posição, **Excluir folha** pede confirmação e **Desfazer exclusão** restaura a folha com a tinta, a nota e as imagens locais; o PDF original nunca é regravado. Escolha **Imagem** ou cole uma captura. Use **Editar imagens** para posicionar, redimensionar, recortar com **Recortar figura**/**Restaurar recorte** e girar a figura em 90° com **Girar figura 90°** (0/90/180/270°), usar **Enviar figura para trás**/**Trazer figura para frente** e **Fixar figura**/**Desafixar figura**, depois **Anotar** para escrever por cima; **Desfazer imagem** e **Refazer imagem** alternam as últimas alterações de imagens e papel. Em **Texto livre**, adicione caixas de texto na página, use **Enviar texto para trás**/**Trazer texto para frente** e **Fixar texto**/**Desafixar texto**, e edite fonte (sem serifa, com serifa ou monoespaçada), alinhamento (esquerda, centro ou direita), tamanho, cor, largura, posição e remoção; **Desfazer texto** e **Refazer texto** alternam as últimas alterações da página, e o conteúdo com fonte e alinhamento entra na impressão, no PNG, nas miniaturas e no PDF anotado. Figuras e caixas fixadas ficam protegidas contra arraste, edição, redimensionamento, rotação, recorte e remoção, sem impedir o desbloqueio; ordem, rotação, recorte e bloqueio persistem no caderno e no backup, e as figuras giradas ou recortadas aparecem assim nas miniaturas e no PDF anotado. Em **Pasta dos arquivos editados**, o Chromium/Edge permite escolher a pasta de destino dos PNGs exportados com **Escolher pasta de destino** e voltar com **Usar Downloads**; o Firefox mantém a pasta padrão. Consulte os [requisitos e limites do editor](PDF-READER.md).

O leitor local da extensão usa PDF.js 6.5.438 para abrir PDFs pelo seletor **Escolher PDF**, salvar a última página e retomar a leitura; um polyfill local (`pdf-compat.js` e `pdf-worker.js`) mantém a abertura no Firefox 140 sem alterar o PDF.js vendorizado. A ferramenta **Caneta** registra traços em uma camada transparente por página; também é possível selecionar a cor e alternar para **Marca-texto**, com traço mais largo e translúcido. O cabeçalho permanece visível ao rolar. O arquivo original não é modificado. Para PDFs abertos no visualizador nativo do navegador, use a opção de abrir no leitor SOAA, pois o Edge não permite que a extensão leia ou altere diretamente a interface interna do visualizador.

Use **Preencher largura** para ocupar todo o espaço entre as laterais ou **Página inteira** para ver a folha completa. À esquerda, **Adicionar página** cria uma folha de resolução logo após a atual e **Adicionar antes da página 1** cria uma folha no início do caderno. O campo **Posição no caderno** e o indicador `Posição no caderno: X de N` mostram a posição da folha no caderno, separados de **Página original** e da lista, que preservam a numeração física do PDF e a âncora da folha extra; reabrir o arquivo restaura a mesma ordem e a página correspondente. Salve as notas e a tinta separadamente. O caderno fica no perfil local do navegador e preserva a numeração original do PDF para o SOAA.

No leitor do Edge, Chrome ou Firefox, clique em **Anotar** para usar caneta com pressão, marca-texto, régua (linha reta), seta, retângulo, elipse, **Laço** ou **Borracha parcial**, que recorta apenas o trecho tocado e preserva o restante do traço. O **Laço** seleciona os traços cercados pelo polígono desenhado; arraste dentro da seleção para mover apenas esses traços e salve a anotação para manter a nova posição. Escolha a espessura, use **Ctrl+Z** e **Ctrl+Y** e clique em **Salvar anotação**. A validação com a MT500 física está pendente.

Clique em **Modo prova** para abrir um painel flutuante com nome, instituição, matéria, data opcional, duração e cronômetro de iniciar, pausar, retomar e finalizar. Arraste o painel pela alça; a posição fica limitada à janela e pode voltar ao padrão. O estado é guardado localmente por PDF, e as notas rápidas vinculam o documento, a página exibida e a sessão de prova ao SOAA pela ponte local. No modo demo, a prova fica só na sessão e as notas não são enviadas; em falha de conexão ou fila offline, o texto digitado é preservado. O contrato do backend do SOAA Desktop já persiste `kind`, `examSessionId`, `examName` e `examSubject` em `pdf_annotations` (schema 25), validado por testes Rust/SQLite, pela ponte HTTP real com o binário debug em execução e banco temporário e pelo E2E integrado da extensão em Edge/Chrome headless (`qa/pdf-exam-bridge.cjs`); a validação visual e o pareamento manual em Edge/Chrome não-headless com o SOAA Desktop instalado continuam pendentes.

O plano do leitor com folhas de resposta, notas e modo prova está em [PDF-READER.md](PDF-READER.md).

As alterações mais recentes corrigem um fundo branco que encobria a página e a sobreposição dos controles durante a rolagem. Recarregue a extensão em `edge://extensions` para receber essa correção. A confirmação visual no Edge real ainda está pendente.

Na área **Curso e matéria**, os seletores carregam os catálogos do SOAA local e permitem associar o vídeo ou a playlist diretamente na página. O vínculo é salvo no armazenamento local antes da sincronização e o painel confirma quando foi salvo, enfileirado para quando o SOAA voltar ou atualizado no modo demo.

O campo **Por que parei? (opcional)** registra até 240 caracteres vinculados à aula, ao vídeo e ao snapshot do foco atual. O motivo é salvo localmente antes da sincronização, inclusive na fila offline, e o painel mantém o texto digitado com erro visível quando a ponte local está indisponível. No modo demo, a ação é confirmada sem persistir nem enviar dados reais.

## Instalação

Baixe ou clone este repositório e escolha a pasta do navegador. O código da extensão está em [firefox](firefox/) e [chromium-edge](chromium-edge/). Para atualizar trilhas, use também o importador da Conta Semente no [SOAA Desktop](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado.).

### Firefox

1. Abra `about:debugging#/runtime/this-firefox`.
2. Selecione **Carregar extensão temporária…**.
3. Escolha `firefox/manifest.json`.
4. Recarregue a página do YouTube que já estava aberta.

Em instalações novas, o ícone da extensão aparece na barra principal do Firefox (`action.default_area: "navbar"`). O Firefox memoriza a posição por ID de extensão; se um perfil que já teve a extensão mantiver o ícone apenas no menu de Extensões, fixe-o manualmente por esse menu.

### Microsoft Edge / Chrome

1. Abra `edge://extensions` ou `chrome://extensions`.
2. Ative **Modo de desenvolvedor**.
3. Escolha **Carregar sem pacote**.
4. Selecione a pasta `chromium-edge/`.
5. Recarregue a página do YouTube.

### Conectar ao SOAA

1. Abra o aplicativo desktop e escolha **Configurações → Conectar extensão**.
2. Copie o código de **Configurações → Extensão** e cole nas opções da extensão em **Pareamento com o SOAA Desktop**.
3. Clique em **Conectar ao SOAA Desktop**. Esse é o login local do SOAA; a extensão mostra se o código foi aceito. O pareamento não é o login Google.
4. Abra uma aula, confira o curso e a matéria, pause o vídeo e registre uma dúvida em **Brain Dump**.
5. Confira o registro no SOAA e reabra o vídeo para testar **Retomar**.

Depois do primeiro pareamento, o SOAA guarda o código no cofre de credenciais do sistema operacional e a extensão tenta reconectar ao abrir o navegador e a cada minuto. Quando a conexão volta, a fila local de progresso e notas é retransmitida. Se a instalação já guardava um código de uma versão anterior do SOAA, faça este teste uma vez e copie o código atual caso ele seja recusado; depois o vínculo permanece estável entre reinícios.

Para conhecer o fluxo sem conectar o aplicativo, ative o **Modo demo** no popup. As anotações de demonstração ficam separadas dos registros reais.

## Tarbol e contas satélites

**A Tarbol administra os canais. As contas satélites facilitam assistir às aulas na Smart TV, no celular e em outros dispositivos.**

No modelo do YouTube Técnico, a **Tarbol** é a conta central, proprietária principal das Contas de Marca vinculadas aos canais de estudo. Por ela, você pode selecionar qualquer um desses canais, alterar suas configurações e definir quem tem acesso. Cada alteração vale para o canal escolhido.

As **satélites** são contas Google que recebem acesso aos canais necessários. Assim, você pode usar uma satélite no app do YouTube da TV ou do celular sem precisar conectar a Tarbol em cada aparelho.

**Exemplo.** No computador, você usa a Tarbol para organizar os canais de Eletrônica e Programação. Na TV, entra com uma satélite que tem acesso a Eletrônica e escolhe esse canal para assistir à aula. No celular, pode usar a mesma satélite. A área de estudo pertence ao canal. A satélite é a conta que dá acesso a ele.

Essa organização é opcional. A extensão funciona no navegador do computador e não registra automaticamente no SOAA o que você assistiu nos aplicativos da TV ou do celular.

[Entenda a gestão de canais e os limites de acesso](YOUTUBE-TECNICO.md#tarbol-e-contas-satélites).

## Conta Semente

A **Conta Semente** é a terceira conta proposta para o YouTube Técnico. A Tarbol administra os canais, as satélites facilitam o acesso em diferentes telas e a Semente prepara o acervo que pode abastecer vários canais.

Exemplo fictício de Gmail para uma futura conta dedicada — `contamaepopulardadosluiz@gmail.com`. O endereço é ilustrativo, sem vínculo com o projeto.

Imagine que você vai abrir um canal de Eletrônica. Na Semente, organize as playlists **01 · Circuitos**, **02 · Sensores** e **03 · Projeto prático**. Você pode usar essa ordem como roteiro ou reunir os vídeos escolhidos em uma playlist única. Para outra pessoa acrescentar aulas, envie um convite de colaboração.

No canal de destino, abra o link da playlist e salve-a na biblioteca. Assim, você reaproveita a seleção sem procurar cada vídeo outra vez. Salvar a lista para uso próprio não a publica para o público do canal.

[Como preparar, emendar e distribuir playlists](YOUTUBE-TECNICO.md#conta-semente).

### Atualizar uma trilha no SOAA

1. Na **Biblioteca**, marque pelo menos duas playlists na ordem desejada. Clique em **Prévia da trilha**. Confira as aulas e as repetições removidas.
2. Dê um nome à trilha e selecione **Salvar e exportar JSON**. A extensão guarda a seleção no perfil atual do navegador. Nenhuma conta Google adicional é necessária.
3. No SOAA, entre em **Trilhas**, selecione o JSON e confira a prévia antes de importar.
4. Para incorporar aulas novas, atualize as playlists na biblioteca. Selecione o nome salvo, clique em **Reabrir trilha** e depois em **Atualizar e exportar JSON**. Ao importar novamente, escolha **Atualizar trilha** para manter o histórico ou **Criar cópia independente** para começar outra trilha.

Se 40 das 100 aulas foram concluídas, adicionar 30 mantém 40 de 130. Uma aula que sai de todas as playlists passa para uma trilha pausada chamada **Arquivo**. Se voltar, recupera o histórico. A edição manual do endereço de um vídeo pode impedir a atualização segura. Nesse caso, crie uma cópia.

A atualização ocorre pela troca do arquivo JSON. A extensão não publica vídeos no YouTube nem monitora as playlists na nuvem. Evite editar a mesma trilha em duas abas ao mesmo tempo.

## Privacidade e funcionamento offline

- O aplicativo guarda os registros em SQLite. A extensão se comunica com a ponte local autenticada em `127.0.0.1:3333`.
- Com o aplicativo fechado, envios pendentes ficam no navegador. A fila comporta os 500 itens mais recentes. Reconecte antes de atingir esse limite para evitar perder registros antigos.
- O histórico local de “por que parei” guarda até 100 motivos no navegador, mais recentes primeiro, para não perder o registro quando a ponte local está offline.
- O acesso opcional à API do YouTube consulta o Google para obter playlists. O pareamento local com o SOAA independe dessa autorização.
- A extensão não automatiza curtidas, inscrições, comentários ou reprodução em segundo plano.

## Desenvolvimento

Consulte as [regras gerais para agentes](AGENTS.md), as regras específicas de [`firefox/`](firefox/AGENTS.md) e [`chromium-edge/`](chromium-edge/AGENTS.md), o [backlog compartilhado](BACKLOG.md) e a [memória do projeto](YOUTUBE-TECNICO.md). O painel usa Shadow DOM. Cada navegador tem seu próprio pacote e o servidor local fica no repositório do SOAA.

## Testes

### Testar reconexão antes de publicar

No Windows com Node, Chrome, Edge e Firefox instalados, execute `npm ci --prefix qa` e depois `node --test qa/connection.test.cjs qa/panel.test.cjs`. O primeiro teste usa perfis temporários e um serviço local de teste com uma nota fictícia. Aguarde o alarme de reconexão, que dispara a cada minuto. O segundo simula 50 ciclos de navegação por navegador.

Requer Node.js 22 ou superior e npm.

```powershell
npm ci
npm run test:firefox
npm run test:chromium
npm run test:panel
```

As suítes automatizadas usam APIs de navegador simuladas. Elas verificam mensagens, fila, estados offline/demo, navegação SPA e remoção dos timers do painel. Elas não substituem testes em Firefox/Edge reais.

## Continuar um curso do TrackMyCourse

1. Exporte o backup JSON v1 no TrackMyCourse. Abra **Biblioteca → TrackMyCourse** na extensão e escolha o arquivo de até 16 MB.
2. Confira os cursos e clique em **Confirmar importação**. Para a mesma playlist, a extensão conserva títulos locais e reúne aulas concluídas nas duas fontes. Uma aula ausente do backup permanece na biblioteca.
3. Se o backup indicar a última aula, use **Continuar no YouTube**. O painel mostra, por exemplo, **Aula 1 de 2 · 05:00 / 10:00 · 50%**. O total depende do contador disponível no YouTube ou da biblioteca. Marque a conclusão separadamente. Uma aula de 1 minuto em um curso de duas aulas de 1 e 3 minutos representa 50% das aulas e 25% da duração.
4. A posição fica no navegador por vídeo e playlist, inclusive para vídeos avulsos, em intervalos de 10 segundos, ao pausar ou buscar. Clique em **Retomar** para voltar. Limpar os dados da extensão remove esses pontos.

O painel lê o contador `X / Y` da playlist pela cópia visível do DOM do YouTube, sem concatenar a cópia oculta do mesmo contador. O backup v1 não traz o segundo exato nem os títulos das aulas. Os rótulos provisórios seguem a ordem dos IDs no arquivo. **Exportar para TrackMyCourse** gera outro JSON v1. A troca entre extensões é manual. Veja [testes de navegador e atribuição](THIRD_PARTY.md).

## Licença

Este repositório separado usa **GPL-3.0-only** (ver [`LICENSE`](LICENSE)). O repositório principal do SOAA continua MIT. A adaptação do TrackMyCourse está documentada em [Componentes de terceiros](THIRD_PARTY.md).

## Próximas melhorias de estudo

O plano de [Aulas do dia e retomada de playlists](AULAS-DO-DIA.md) descreve os vínculos por matéria e como continuar uma aula, playlist ou videoaula. Esses controles estão planejados.

Veja também a proposta de [pesquisa por grade e montagem de playlists grandes](GRADE-CURRICULAR.md).

## Aulas do dia

Na Biblioteca, abra **Aulas do dia**, escolha a data e expanda a aula. **Continuar aula** usa o último contexto daquele dia. **Continuar playlist** abre a última aula registrada na lista. **Continuar videoaula** usa o tempo avulso, quando disponível. Remover ou limpar a agenda preserva os pontos de estudo. No painel do YouTube, escolha o alcance do vínculo antes de selecionar a matéria ou clique em **Salvar vínculo**. A agenda local guarda até 2.000 pontos por perfil e começa a ser preenchida após a atualização.

## Depois de atualizar a extensão

Se o painel pedir para recarregar a aba, confirme que a extensão está ativa e pressione **Ctrl+R** na aba do YouTube. Em uma aba antiga, o acompanhamento pode parar até a recarga. A extensão não recarrega a página automaticamente.

## Mover ou ocultar o botão SOAA no YouTube

Arraste a alça **⠿** à esquerda de **SOAA · estudar** ou selecione a alça com Tab e use as setas. O painel acompanha o botão. O **×** do painel recolhe o conteúdo. O **×** ao lado do atalho esconde os dois sem interromper o registro do progresso. Para reabrir, clique no ícone da extensão e escolha **Estudo → Mostrar SOAA na página**. A posição e a visibilidade ficam salvas no perfil do navegador. Em tela cheia do player, o atalho fica oculto até você sair desse modo.
