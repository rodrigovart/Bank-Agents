## Neste projeto

Se o PR for grande demais, comece pelo que é `public`, pelas cores e pelos workflows.

- **Passada geral:** todas as áreas de "Procure nesta ordem", do guia, com as seções de arquitetura, regras que não se negociam, Swift e SwiftUI, testes, e CI e projeto.
- **Passada de concorrência e memória:** ação repetida, cancelamento, ciclos de retenção e tarefas ou animações que nunca terminam.
- **Passada de DevOps, se o PR mexe em `.github/`, em scripts, no `Package.swift`, no `VERSION` ou no `project.yml`:** a lista da seção "CI e projeto", com o caminho completo de cada gatilho, e "Quem vigia não pode vir do PR".
- **Passada de segurança, se o PR mexe em dependências, em entrada do usuário ou em `.github/`:** a seção "Segurança", tentando quebrar o que mudou como em um pentest.
