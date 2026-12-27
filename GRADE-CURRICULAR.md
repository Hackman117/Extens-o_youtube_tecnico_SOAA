# Da grade curricular ao canal temático

**Proposta para a extensão e o SOAA.** O estudante escolhe uma grade, pesquisa fontes para as disciplinas e inicia uma sequência de estudos no canal temático. O objetivo é facilitar o estudo e verificar se, com o uso real, as recomendações do YouTube se aproximam das matérias. Não há garantia de mudança nas recomendações.

## Exemplo de uso

Luiz escolhe **Engenharia Aeroespacial** no SOAA e envia as matérias do semestre para a extensão. No perfil do YouTube que já usa para esse tema, confere o canal ativo, seleciona as disciplinas e clica em **Pesquisar playlists**. A extensão cria uma seção por matéria, mostra os resultados e permite revisar e salvar fontes. O mesmo processo vale para Engenharia Civil ou qualquer outra grade.

As disciplinas a seguir são exemplos para demonstrar a busca. A lista real e os pré-requisitos vêm da grade escolhida.

| Disciplina | Busca sugerida | Preferência de seleção |
| --- | --- | --- |
| Cálculo I | cálculo diferencial integral curso completo engenharia | Limites antes de derivadas e integrais |
| Mecânica dos Fluidos | mecânica dos fluidos graduação aulas | Sequência com fundamentos e exercícios |
| Aerodinâmica | aerodinâmica subsônica perfis aerodinâmicos aulas | Relação com escoamento e sustentação |
| Mecânica Orbital | mecânica orbital astrodinâmica curso | Exemplos de órbitas e manobras |
| Propulsão | propulsão aeroespacial motores foguetes aulas | Separar fundamentos de aplicações |

## Fluxo a implementar

1. **Enviar grade à extensão.** O SOAA envia pela ponte local pareada os identificadores de curso, versão da grade, período, disciplina, pré-requisitos e tópicos disponíveis. Permitir revisar, incluir ou excluir matérias antes da pesquisa. Se a ponte estiver offline, manter a grade já importada.
2. **Escolher o contexto.** Mostrar o curso e o canal temático indicado pelo usuário. Se a identidade não puder ser verificada, pedir que o estudante confira o perfil ativo. Manter as listas separadas por contexto. Não trocar contas automaticamente.
3. **Pesquisar playlists.** Gerar consultas editáveis por disciplina, com idioma, nível e termos da ementa. Priorizar playlists e permitir procurar videoaulas avulsas. Reutilizar buscas recentes, limitar consultas e mostrar quais matérias ficaram pendentes quando faltar conexão ou cota. Permitir pausar, cancelar e continuar de onde parou.
4. **Revisar fontes.** Mostrar título, canal, quantidade de aulas e duração quando disponíveis. Explicar a relação com a ementa, sinalizar repetição e permitir comparar, salvar, descartar e buscar novamente. Se não houver resultado adequado, não criar um vínculo fictício.
5. **Vincular à matéria.** Salvar uma playlist inteira, uma videoaula ou ambas. Permitir mais de uma fonte por disciplina. Reaproveitar o catálogo da Conta Semente quando houver material disponível. Preservar vínculos e progresso ao reenviar a grade.
6. **Montar a fila de estudo.** Respeitar pré-requisitos e tempo disponível. Mostrar uma prévia da ordem, permitir reorganizar e enviar as aulas escolhidas a [Aulas do dia](AULAS-DO-DIA.md). Ao clicar em **Começar sessão**, abrir a primeira aula escolhida em uma aba visível. Oferecer **Próxima aula**, **Pausar sessão** e **Continuar playlist**. Não abrir várias abas nem simular visualizações, curtidas ou inscrições. Só registrar progresso observado durante o estudo.
7. **Avaliar as recomendações.** Antes e depois de algumas sessões, o estudante pode classificar manualmente uma amostra de recomendações como pertinente, repetida ou fora do tema. Exibir a proporção pertinente e o tamanho da amostra. Exemplo ilustrativo de 3 em 10 para 6 em 10. A comparação não prova que a extensão causou a mudança.

## Critérios de aceite

- [ ] Importar duas grades com uma disciplina em comum e manter o vínculo correto para cada curso e canal.
- [ ] Pesquisar cinco matérias, cancelar após duas e continuar pelas três restantes sem duplicar resultados.
- [ ] Revisar uma playlist compartilhada por duas matérias e vincular um vídeo isolado a uma delas.
- [ ] Conferir que importar, pesquisar e salvar não iniciam reprodução nem contabilizam estudo.
- [ ] Iniciar uma sessão, parar no meio da aula e retomar pelo curso, disciplina e playlist corretos.
- [ ] Reenviar uma grade alterada sem zerar o progresso. Arquivar fontes removidas preservando o histórico.
- [ ] Testar sem conexão, sem token, com cota esgotada, playlist privada, aula indisponível e perfil divergente.
- [ ] Verificar que limpar a fila de hoje preserva a grade, as fontes e o histórico.
## Emendar playlists no computador

O estudante relatou já ter combinado várias playlists em sequências de 100 e 500 vídeos. Na captura fornecida, a lista privada **populando**, de **Engenharia Aeroespacial**, está no item **64 de 110**. Essa posição não significa que 64 aulas foram concluídas. A imagem não informa o tempo do vídeo atual. Os tamanhos são exemplos de teste e não limites oficiais do YouTube.

### Montagem e execução

- [ ] Criar **Emendar playlists** no catálogo da Conta Semente. Aceitar várias listas e vídeos avulsos, inclusive os selecionados na pesquisa por grade. Mostrar blocos com origem, matéria, quantidade, disponibilidade e duração conhecida.
- [ ] Permitir arrastar blocos e aulas, inverter a ordem de um bloco e inserir vídeos entre blocos. Manter a ordem das fontes por padrão. Informar repetições e oferecer manter todas ou retirar duplicatas da compilação sem alterar as fontes.
- [ ] Guardar para cada ocorrência o ID do vídeo, a playlist de origem, índice na origem, disciplina e posição na lista resultante. Distinguir cópia independente de sequência vinculada. Ao atualizar uma fonte, exibir diferenças e preservar os pontos já estudados.
- [ ] Montar a compilação localmente em lotes. Mostrar progresso e permitir cancelar e retomar sem perder a montagem. Não exigir que todas as aulas ou players estejam abertos ao mesmo tempo.
- [ ] Usar **Começar sessão** no computador para abrir a lista em uma única aba visível, com reprodução normal, pausa, avanço e retomada pelo estudante. A sessão serve para estudar e descobrir conteúdo pertinente ao canal. Não gerar tráfego artificial, reproduzir ocultamente ou contabilizar uma fila montada como aulas assistidas.
- [ ] Avaliar criação de uma playlist na conta do YouTube pelas APIs oficiais. Antes de gravar, verificar permissões, cotas, restrições e canal de destino. Mostrar prévia com nome, visibilidade privada por padrão e total de itens. Só criar ou atualizar após confirmação. Em caso de falha, manter a fila local e identificar o último item gravado.
- [ ] Diferenciar a fila local de uma playlist já criada no YouTube. Para compartilhar ou continuar em uma conta satélite, verificar o acesso legítimo à lista e a cada vídeo. Não publicar nem compartilhar listas privadas automaticamente.

### Aceite para listas grandes

1. Emendar blocos de 40, 50 e 20 vídeos. Conferir 110 itens. O item global 64 corresponde ao item 24 do segundo bloco. Mostrar as duas posições e a matéria.
2. Pausar o item 64 em um tempo de teste, fechar o navegador e retomar na mesma ocorrência e segundo. Se a ordem mudar, localizar a ocorrência antes de escolher o novo índice.
3. Testar listas com 100 e 500 itens, repetições entre matérias, vídeos privados ou removidos, falha de rede no meio de um lote e novo clique em salvar. Não duplicar itens por falha de reenvio.
4. Manter o progresso ao trocar a aula do dia e ao limpar a fila diária. Não alterar as playlists originais.
