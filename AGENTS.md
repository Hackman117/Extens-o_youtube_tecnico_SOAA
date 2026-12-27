# Regras para agentes — extensão SOAA

Leia este arquivo e `BACKLOG.md` antes de qualquer tarefa nesta pasta. Para alterações no app desktop, volte ao repositório principal e siga o `AGENTS.md` raiz e `docs/PROJECT_RULES.md`.

## Escopo e contratos

- Esta pasta é o pacote separado da extensão. `firefox/` e `chromium-edge/` são alvos de distribuição diferentes; mantenha os manifests e APIs de background corretos para cada browser.
- SOAA desktop é a fonte de verdade persistente. A extensão é cliente local; não duplique SQLite nem envie dados de estudo a serviços externos.
- A ponte usa `http://127.0.0.1:3333/api/extension` e token de pareamento. Valide origem, endpoint, payload, tamanho e erros nas fronteiras.
- Preserve compatibilidade Firefox/Edge. Firefox pode usar containers; Edge não deve depender de APIs exclusivas do Firefox.
- No YouTube, só leia metadados do player visível. Alteração de posição é permitida somente depois de ação explícita de retomada pelo usuário.
- Nunca automatize like, inscrição, comentários, visualizações ocultas ou outras ações de engajamento.

## TDD e cobertura

1. Inspecione o fluxo, testes e manifesto antes de editar.
2. Escreva o teste de comportamento primeiro e rode-o para observar a falha esperada.
3. Para UI, teste clique, rótulo acessível, mudança visível e falhas. Para background, teste mensagem, autorização, fila e demo. Para o painel, teste rotas SPA, erro de conexão e limpeza de listeners/timers.
4. Execute a suíte do navegador afetado e cobertura disponível. O Node informa linhas, funções e branches; não declare statement coverage se o runner não a expuser.
5. Cada nova função precisa de cobertura de 100% nas métricas instrumentadas do recorte alterado. Não reduza limiares nem esconda código ativo.
6. Não diga que Firefox ou Edge real foi testado sem carregar a extensão e executar o fluxo no browser.

## Memória e desempenho

- Não crie timers globais contínuos quando o painel estiver fechado.
- Ao fechar painel, sair da página, destruir frame ou trocar rota SPA, remova listeners, timers, observadores e referências do vídeo anterior.
- Evite observers em árvore inteira, polling frequente e handlers duplicados. Repetir navegação deve manter uma única instância.
- Faça testes de ciclo repetido e registre perfil de memória real quando disponível; teste Node não mede memória do browser real.

## Open source e licença

- Pesquise alternativa mantida antes de criar funcionalidade equivalente; anote licença, atividade, testes e o que foi aceito ou rejeitado.
- Não copie código de TrackMyCourse sem auditoria de origem, dependências, compatibilidade e notices. A comparação atual não autoriza copiar sua implementação.
- Este pacote separado é GPL-3.0-only. O repositório principal do SOAA permanece MIT. Preserve `LICENSE` e cabeçalhos de terceiros.
- Não altere remotos Git nem publique commits/push sem pedido explícito do responsável pelo produto.

## Entrega

- Mantenha tarefas pequenas e diffs locais.
- Atualize `BACKLOG.md`, changelog e README quando comportamento, testes, licença ou comandos mudarem.
- Preserve alterações preexistentes; nunca use reset/clean para resolver conflito.
- Explique resultados em português claro, incluindo testes executados, falhas, cobertura e validação manual ainda pendente.

### Tarbol e contas satélites

- Use Tarbol para a conta proprietária principal das Contas de Marca vinculadas. Descreva as satélites como contas com acesso delegado para facilitar o uso em Smart TVs, celulares e outros dispositivos.
- Diferencie conta, canal temático, aparelho e silo local. Não deduza um deles pelo nome do outro. A gestão de canais não dá controle sobre as contas Google pessoais.
- Preserve o uso com uma única conta. Não automatize troca de identidade nem atribua ao SOAA progresso da TV ou do celular sem uma fonte de dados verificada.

### Conta Semente

- Mantenha o catálogo independente de login fixo. O e-mail de exemplo não é uma credencial nem uma configuração padrão.
- Diferencie link de leitura, convite de colaboração e importação local. Nunca exporte convites privados junto da trilha.
- Ao combinar playlists, preserve a ordem escolhida, as origens e os registros existentes. Mostre as repetições antes da confirmação e não atribua progresso por importar.
