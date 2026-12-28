# Aulas do dia e retomada de playlists

## Pedido e situação atual

A Biblioteca reúne os pontos locais de aulas com matéria. O painel aceita vínculo da videoaula, da playlist ou de ambos. A retomada entre perfis e a reconciliação de listas alteradas ainda precisam de validação com o SOAA.

**Requisito registrado:** a extensão deve acompanhar vídeo e playlist. O acompanhamento do vídeo atual (posição e tempo assistido) e o da playlist (última aula acessada, posição na lista e tempo) devem coexistir, ser retomados de forma explícita e manter tempos independentes por contexto.

## P0 · Retomar os estudos

- [x] No painel do YouTube, mostrar a matéria e o curso. Ao associar, permitir escolher **Esta videoaula**, **Playlist inteira** ou **Ambos** quando os dois IDs existirem. Não remover um vínculo anterior ao salvar o outro.
- [ ] Em **Aulas do dia**, listar as atividades de hoje por matéria e curso, com título da aula, nome da playlist, posição, tempo assistido, duração e última atualização. Incluir vídeo avulso, playlist e aula vinculada ao SOAA.
- [x] Permitir selecionar uma atividade e mostrar apenas os comandos que têm destino válido.

| Comando | Resultado ao clicar |
| --- | --- |
| Continuar aula | Retomar o último contexto usado naquela aula no dia selecionado. O vídeo avulso e cada playlist guardam tempos independentes. |
| Continuar playlist | Abrir a última aula estudada daquela lista, com a fila do YouTube, a posição atual e o segundo salvo. |
| Continuar videoaula | Retomar o vídeo escolhido no segundo salvo, sem trocar para outro vídeo nem alterar a posição de outra lista. |

- [x] Permitir **Remover de hoje** e **Limpar lista do dia** com confirmação e opção de desfazer. Remover apenas os itens da agenda diária. Preservar biblioteca, histórico, notas, vínculos, conclusões, progresso e dados do YouTube.
- [x] Permitir adicionar novamente uma aula removida e consultar dias anteriores. Usar a data local do estudante e evitar duplicação ao reabrir a mesma aula.

## P0 · Progresso e sincronização

- [x] Registrar separadamente o ponto por vídeo, a ocorrência na playlist e a última aula efetivamente estudada na lista. Registrar IDs do vídeo e da playlist, posição, total quando disponível, segundo atual, duração, matéria, curso e data de atualização.
- [ ] Atualizar durante a reprodução, ao pausar, avançar, trocar de aula ou sair. Ignorar anúncios. Não substituir o ponto anterior por zero durante carregamento ou navegação interna do YouTube.
- [ ] Exibir separadamente o percentual do vídeo, o número da aula e as conclusões da playlist. Não marcar o curso como concluído só porque a última aula foi aberta. Se faltar o total, mostrar apenas os dados conhecidos.
- [ ] Usar o armazenamento local e a fila autenticada do SOAA. Ao reconectar, impedir que um envio antigo faça a leitura retroceder. O modo demo não altera o histórico real.
- [ ] Reconciliar mudanças da playlist pelo ID do vídeo e pela ocorrência quando repetido. Preservar o progresso em reordenações, arquivar aulas removidas e oferecer escolha de outra aula quando a original ficar indisponível.
- [ ] Não iniciar reprodução, mudar a posição do player ou navegar para outra aba sem clique do estudante.

## Testes de aceite em Firefox, Edge e Chrome

1. Associar uma lista de duas aulas e a primeira videoaula à mesma matéria. Parar em 05:00 de 10:00. Reabrir a extensão e conferir **Aula 1 de 2 · 05:00 / 10:00 · 50% do vídeo**. A aula ainda não foi marcada como concluída.
2. Abrir a segunda aula e parar em 02:15. **Continuar playlist** deve voltar à aula 2 em 02:15. Selecionar a primeira e usar **Continuar videoaula** deve retornar a 05:00.
3. Estudar o mesmo vídeo em duas listas com tempos distintos. Retomar cada uma e conferir que os pontos não se misturam. Repetir com vídeo avulso e lista reordenada.
4. Remover uma atividade de hoje, limpar a agenda e verificar que as aulas continuam na biblioteca com seus tempos e vínculos. Desfazer a remoção e conferir a lista.
5. Repetir sem o SOAA, reconectar e verificar a posição mais recente em outro perfil. Verificar ausência de reprodução automática e duplicatas.

## Origem das atividades

Uma atividade poderá vir da [grade curricular ou de playlists emendadas](GRADE-CURRICULAR.md). Mostrar a posição global e a posição na fonte. Guardar o ponto de cada ocorrência, mesmo se o vídeo se repetir.
