# Componentes de terceiros

## TrackMyCourse

Em 26/12/2026, a extensão incorporou uma adaptação de [src/shared/utils.js](https://github.com/AlokYadavCodes/track-my-course/blob/ffa44e1741473722271591a8b81ea0a86c16facb/src/shared/utils.js) de AlokYadavCodes e colaboradores. A revisão [ffa44e1](https://github.com/AlokYadavCodes/track-my-course/tree/ffa44e1741473722271591a8b81ea0a86c16facb) de 01/11/2026 usa a [GNU GPL v3](LICENSE).

As cópias de `lib/track-course.js` em Firefox e Chromium adaptam conversão de duração, porcentagem e links de reprodução para a biblioteca SOAA. Acrescentamos validação do backup v1, união por ID, contagem por aula e cálculo por duração. O formato foi conferido no [exportador](https://github.com/AlokYadavCodes/track-my-course/blob/ffa44e1741473722271591a8b81ea0a86c16facb/src/popup/popup.js) e no [importador](https://github.com/AlokYadavCodes/track-my-course/blob/ffa44e1741473722271591a8b81ea0a86c16facb/src/pages/import/import.js).

O projeto de origem não fornece um script de testes nessa revisão. Usamos testes próprios com backups sintéticos. A extensão mantém seu painel, armazenamento e permissões. Nenhuma dependência de execução do TrackMyCourse foi adicionada. O código adaptado fica no repositório GPL da extensão, separado do aplicativo SOAA MIT.

## Verificação

Na raiz, após `npm ci`, execute `node --test firefox/tests/track-course.test.cjs chromium-edge/tests/track-course.test.cjs`. Para os testes de navegador, instale Chrome, Edge e Firefox e execute `npm ci --prefix qa` e `npm test --prefix qa`. O Selenium precisa localizar o driver do Firefox.

Os testes de biblioteca e PDF carregam o pacote Chromium em perfis temporários. O teste de painel usa os scripts em uma página local com vídeo e ponte simulados nos três navegadores. Registra nós, ouvintes e memória JavaScript no Chromium. Não acessa sua conta do YouTube.
