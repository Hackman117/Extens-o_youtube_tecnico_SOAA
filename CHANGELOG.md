# Histórico de alterações

## PDF local · acesso e gravação

- O leitor usa o seletor de arquivos ou as cópias do navegador. O popup encaminha endereços locais ao histórico. A gravação local e o envio ao SOAA têm mensagens distintas.

## Retomada do PDF em outro perfil

- A consulta do histórico usa POST autenticado para evitar a recusa por origem ausente no Chromium. A página retomada do SOAA é preservada ao reabrir pelo seletor.
- Teste conjunto da ponte Rust com SQLite temporário e dois perfis isolados. No SOAA, defina SOAA_EXTENSION_REPO com o diretório desta extensão e execute `cargo test --manifest-path src-tauri/Cargo.toml --lib pdf_bridge_browser_roundtrip -- --ignored --nocapture` após instalar as dependências de QA.

## Leitor PDF · páginas extras, imagens e histórico

- Folhas extras verdes com numeração por página original, papel pautado e quadriculado. Camada de imagens independente da tinta, exportação PNG e impressão da página atual.
- PDFs recentes reúne o histórico local e a consulta autenticada do SOAA. Uma cópia opcional no navegador permite retomar sem escolher o arquivo novamente.

## TrackMyCourse · primeira integração

- Firefox e Chromium importam e exportam backups v1. O painel distingue posição, tempo do vídeo e aulas concluídas. A biblioteca abre a última aula indicada no backup. Limpar dados remove os pontos locais.

## Conta Semente · integração com o SOAA

Compatível com o [importador do SOAA a partir de 2875443](https://github.com/Hackman117/SOAA-Sistema_Operacional_de_Autodidatismo_Avan-ado./commit/2875443f22a7952dca03ca6256319c406ff6cafd).

- A Biblioteca permite combinar playlists, remover repetições e revisar a ordem antes de exportar. A trilha salva mantém o identificador quando é reaberta. A cópia recebe um identificador próprio.
- O JSON v2 inclui seedVersion 1 na trilha e sourcePlaylistIds por vídeo. Uma nova trilha começa sem progresso. Ao atualizar, o SOAA preserva o histórico local e arquiva as aulas removidas.
- A extensão verifica se a seleção mudou desde a prévia. Chrome e Edge podem mudar a ordem das propriedades no armazenamento. Essa mudança não gera mais um falso conflito entre abas.
- Os testes de PDF agora aguardam a mensagem de registro antes de validar seus campos.

## Leitura de PDFs e páginas com rolagem interna

- O [leitor local para Chrome e Edge](chromium-edge/README.md) registra a página exibida e permite retomar sem depender do visualizador nativo.
- Marcar leitura, Topo e retomada acompanham a janela ou o painel de conteúdo. A barra indica o percentual e o botão mostra o resultado do envio.
- A fila mantém a última posição para a mesma origem e o mesmo contexto de estudo, preservando as notas.
- No leitor PDF do Edge/Chrome, a camada da caneta agora é transparente e não esconde o conteúdo do documento. O cabeçalho recebe uma camada visual superior para que os controles não desapareçam atrás da página durante a rolagem.
- Cabeçalho de 32 px, duas laterais recolhíveis, página inteira e preenchimento de 100% da largura livre. O caderno ganhou favoritas, notas locais, folhas de resolução e modo só caneta.
- O leitor ganhou espessura variável por pressão, três tamanhos, borracha por traço e histórico de 30 alterações por página.
- A escrita permite selecionar **Caneta** ou **Marca-texto** e uma cor; o pointer capture mantém o traço durante o gesto e o modo/cor são salvos com cada anotação. O plano completo de leitor, incluindo folhas entre páginas e modo prova, está em [PDF-READER.md](PDF-READER.md).
