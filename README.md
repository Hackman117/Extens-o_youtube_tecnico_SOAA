<div align="center">

<img src="assets/youtube-tecnico.svg" width="960" alt="YouTube Técnico — da aula no navegador à sua trilha de estudos no SOAA Academic Center">

# YouTube Técnico · Extensão para o SOAA

**Volte ao minuto em que parou, com a dúvida que deixou anotada.**

[SOAA Academic Center](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado.) · [Painel](#painel) · [Instalação](#instalação) · [Contas satélites](#tarboll-e-contas-satélites) · [Testes](#testes)

Firefox 140+ · Chrome e Edge · Manifest V3 · GPL-3.0-only

</div>

## Por que usar com o SOAA?

Você interrompe uma aula de circuitos para consultar o livro. No dia seguinte, o título do vídeo ainda está no histórico. Mas em qual minuto surgiu a dúvida? A qual matéria ela pertence? Qual exercício você queria resolver?

O **YouTube Técnico** registra o ponto da aula e permite anotar a dúvida ali mesmo. O [**SOAA Academic Center**](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado.) reúne esses registros no computador, junto do curso, da matéria e do planejamento de estudo. Ao voltar ao vídeo, confira o ponto salvo e clique em **Retomar**.

![Exemplo de eletrônica. Escolha a aula do MIT, anote aos 08:12 por que a corrente se divide e retome para resolver o circuito.](assets/sessao.svg)

## Painel

Abra o painel na página da aula para consultar o contexto do SOAA sem trocar de janela. O painel atualiza os dados enquanto está aberto. A posição do vídeo só muda quando você escolhe retomar.

| Área | O que aparece no painel |
|---|---|
| Curso e matéria | Associação existente entre vídeo/playlist, matéria e curso |
| Aula e progresso | Título, posição atual e posição da playlist quando disponível |
| Retomar | Checkpoint salvo; a ação acontece somente ao clicar em “Retomar” |
| Foco | Estado do Pomodoro ou Deep Focus, com iniciar, pausar e retomar via ponte local |
| Brain Dump | Nota vinculada à aula, playlist, matéria e curso |
| Conexão | Estado do SOAA, modo demo e próximo compromisso disponível |

## Instalação

Esta primeira publicação contém a documentação e as ilustrações. Para carregar a extensão, use uma cópia de desenvolvimento que contenha as pastas indicadas abaixo.

### Firefox

1. Abra `about:debugging#/runtime/this-firefox`.
2. Selecione **Carregar extensão temporária…**.
3. Escolha `firefox/manifest.json`.
4. Recarregue a página do YouTube que já estava aberta.

### Microsoft Edge / Chrome

1. Abra `edge://extensions` ou `chrome://extensions`.
2. Ative **Modo de desenvolvedor**.
3. Escolha **Carregar sem pacote**.
4. Selecione a pasta `chromium-edge/`.
5. Recarregue a página do YouTube.

### Conectar ao SOAA

1. Abra o aplicativo desktop e escolha **Configurações → Conectar extensão**.
2. Copie o código temporário e cole nas opções da extensão em **Conexão autenticada com o SOAA**. Repita o pareamento após reiniciar o aplicativo.
3. Abra uma aula, confira o curso e a matéria, pause o vídeo e registre uma dúvida em **Brain Dump**.
4. Confira o registro no SOAA e reabra o vídeo para testar **Retomar**.

Para conhecer o fluxo sem conectar o aplicativo, ative o **Modo demo** no popup. As anotações de demonstração ficam separadas dos registros reais.

## Tarboll e contas satélites

Uma **conta satélite** é uma conta que você reserva para uma área de estudo. Por exemplo, os canais de circuitos ficam em Eletrônica e as aulas de programação em Software. Essa divisão facilita a escolha de fontes sem exigir uma conta para cada disciplina.

**Tarboll** é o nome dado à conta central de revisão. Ao estudar um sensor conectado a uma API, você pode reunir ali o vídeo de eletrônica e a aula de Java que escolheu nas satélites. No SOAA, registre a tarefa de integrar as duas partes.

A seleção é manual. Tarboll não recebe automaticamente históricos, senhas ou playlists privadas. O nome do silo na extensão é um rótulo local. Confira o canal conectado no YouTube ao mudar de sessão. **Uma conta basta para usar a extensão.**

[Veja o exemplo completo de Tarboll e das satélites](YOUTUBE-TECNICO.md#tarboll-e-as-contas-satélites).

## Privacidade e funcionamento offline

- O aplicativo guarda os registros em SQLite. A extensão se comunica com a ponte local autenticada em `127.0.0.1:3333`.
- Com o aplicativo fechado, envios pendentes ficam no navegador. A fila comporta os 500 itens mais recentes. Reconecte antes de atingir esse limite para evitar perder registros antigos.
- O acesso opcional à API do YouTube consulta o Google para obter playlists. O pareamento local com o SOAA independe dessa autorização.
- A extensão não automatiza curtidas, inscrições, comentários ou reprodução em segundo plano.

## Desenvolvimento

Consulte as [regras de contribuição](AGENTS.md), o [backlog](BACKLOG.md) e a [memória do projeto](YOUTUBE-TECNICO.md). O painel usa Shadow DOM. Cada navegador tem seu próprio pacote e o servidor local fica no repositório do SOAA.

## Testes

Requer Node.js 22 ou superior e npm.

```powershell
npm install
npm run test:firefox
npm run test:chromium
npm run test:panel
```

As suítes automatizadas usam APIs de navegador simuladas. Elas verificam mensagens, fila, estados offline/demo, navegação SPA e remoção dos timers do painel. Elas não substituem testes em Firefox/Edge reais.

## Licença

Este repositório separado usa **GPL-3.0-only** (ver [`LICENSE`](LICENSE)). O repositório principal do SOAA continua MIT. Nenhum código do TrackMyCourse foi copiado para este projeto; a referência de produto foi usada apenas para comparar fluxo e escopo.
