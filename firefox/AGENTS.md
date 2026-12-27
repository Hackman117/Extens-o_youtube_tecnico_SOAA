# Regras de agentes — Firefox

Antes de trabalhar, leia nesta ordem:

1. [`../AGENTS.md`](../AGENTS.md) — regras comuns da extensão.
2. [`../BACKLOG.md`](../BACKLOG.md) — estado e tarefas compartilhadas.
3. Este arquivo — particularidades do pacote Firefox.

## Escopo e compatibilidade

- Esta pasta é a variante Firefox da extensão SOAA. Preserve o Manifest V3 e a arquitetura de background declarada em `manifest.json`.
- Use `browser.*` e as APIs Firefox suportadas pelo manifesto. Não introduza dependências de APIs exclusivas de Chromium.
- Mantenha o suporte a Firefox Multi-Account Containers quando já previsto pelo fluxo; trate identidade/container ausente sem quebrar estudo ou sincronização.
- Faça alterações específicas do Firefox aqui. Se o comportamento também pertence ao Chromium/Edge, registre a tarefa no [`../BACKLOG.md`](../BACKLOG.md) e implemente/teste a outra variante separadamente.

## Regras de implementação

- Siga TDD: primeiro escreva um teste que reproduza o comportamento, execute-o e observe a falha esperada; depois implemente.
- Preserve o SOAA Desktop como fonte persistente. Não guarde SQLite, credenciais ou uma segunda cópia permanente dos dados de estudo na extensão.
- Valide mensagens, URLs, payloads e respostas da ponte local. A fila offline deve sobreviver ao reinício do browser, respeitar limites e não descartar itens silenciosamente.
- No YouTube, leia apenas os metadados do player visível. Só mude o tempo do player após ação explícita de retomada.
- Não automatize likes, inscrições, comentários, reprodução ou visualizações ocultas.
- Ao fechar o painel, sair de `/watch`, trocar de rota SPA ou desmontar a página, remova timers, listeners, observers e referências antigas.
- Não solicite permissões amplas sem justificativa e teste de fronteira.

## Testes e validação

- Rode a suíte da pasta: `npm run test:firefox` na raiz do pacote separado.
- Para o painel, execute o teste focado da variante Firefox; meça coverage do código alterado. Não declare statements quando o runner Node não os expõe.
- Cubra interação visível, estados offline/demo, entradas inválidas, falhas da ponte, fila, navegação SPA e limpeza de recursos.
- Testes simulados não provam compatibilidade com Firefox real. Não marque validação manual concluída sem carregar o pacote e registrar a versão do browser.
- Atualize o [`../BACKLOG.md`](../BACKLOG.md) com evidência, resultado e limitações. Não marque item concluído só porque o código compila.

## Colaboração

- Um agente por arquivo durante trabalho paralelo. Não altere os arquivos atribuídos a outra pessoa/agente.
- Se uma mudança exigir arquivos compartilhados do repositório principal, siga o `AGENTS.md` raiz do SOAA e documente o contrato antes de editar.
- Preserve alterações locais e não faça commit/push sem solicitação explícita.
