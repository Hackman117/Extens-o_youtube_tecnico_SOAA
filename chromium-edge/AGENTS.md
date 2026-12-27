# Regras de agentes — Chrome e Microsoft Edge

Antes de trabalhar, leia nesta ordem:

1. [`../AGENTS.md`](../AGENTS.md) — regras comuns da extensão.
2. [`../BACKLOG.md`](../BACKLOG.md) — estado e tarefas compartilhadas.
3. Este arquivo — particularidades do pacote Chromium/Edge.

## Escopo e compatibilidade

- Esta pasta é a variante Chromium MV3 para Chrome e Microsoft Edge. Preserve o `service_worker` e as APIs declaradas em `manifest.json`.
- O adapter `compat.js` faz parte do contrato: não assuma que `browser.*` é nativo no Chromium nem duplique adapters dentro dos content scripts.
- Não use `contextualIdentities` ou outras APIs exclusivas do Firefox. Perfis do browser e o rótulo de estudo são conceitos separados.
- Faça alterações específicas desta variante aqui. Para mudanças compartilhadas, atualize Firefox também e anote os dois resultados no [`../BACKLOG.md`](../BACKLOG.md).

## Regras de implementação

- Siga TDD: escreva primeiro o teste de comportamento, rode-o e confirme a falha esperada antes de implementar.
- Preserve o SOAA Desktop como fonte persistente. Não crie SQLite, serviço remoto próprio, nem uma segunda fonte de verdade no navegador.
- Valide mensagens, URLs, payloads e respostas da ponte local. O service worker pode ser encerrado a qualquer momento; fila, timers e estado essencial precisam tolerar suspensão e reinício.
- No YouTube, leia apenas metadados do player visível. Só altere o tempo após ação explícita de retomada.
- Não automatize likes, inscrições, comentários, reprodução ou visualizações ocultas.
- Ao fechar o painel, sair de `/watch`, trocar de rota SPA ou desmontar a página, remova timers, listeners, observers e referências antigas.
- Evite polling contínuo no painel fechado. Use permissões mínimas e explique cada host adicional.

## Testes e validação

- Rode a suíte da pasta: `npm run test:chromium` na raiz do pacote separado.
- Para o painel, execute o teste focado Chromium/Edge e meça coverage do código alterado. O runner Node não expõe statements; não registre essa métrica como coberta.
- Cubra interação visível, estados offline/demo, mensagens do service worker, rejeições, fila, navegação SPA e limpeza dos recursos.
- Testes com `chrome.*` simulados não provam compatibilidade real. Não marque validação manual concluída sem carregar a extensão em Chrome e Edge e registrar as versões.
- Atualize o [`../BACKLOG.md`](../BACKLOG.md) com evidência, resultado e limitações. Não marque item concluído só porque o código compila.

## Colaboração

- Um agente por arquivo durante trabalho paralelo. Não altere arquivos atribuídos a outro agente.
- Se a alteração exigir arquivos do repositório principal, siga o `AGENTS.md` raiz do SOAA e registre o contrato entre app e extensão.
- Preserve alterações locais e não faça commit/push sem solicitação explícita.
