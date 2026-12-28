## Neste projeto

Se o PR for grande demais, comece por dinheiro, autenticação, persistência, ViewModels e workflows.

- **Passada geral:** todas as áreas de "Procure nesta ordem", do guia, com as seções de arquitetura, SOLID, regras que não se negociam, Swift e SwiftUI, testes, e CI e projeto.
- **Passada de concorrência e memória:** race condition, reentrância de actor, cancelamento, ciclos de retenção e tarefas que nunca terminam.
- **Passada de DevOps, se o PR mexe em `.github/`, em scripts ou no `project.yml`:** a lista da seção "CI e projeto", com o caminho completo de cada gatilho, e "Quem vigia não pode vir do PR".
- **Passada de segurança, se o PR mexe em autenticação, Pix, dados pessoais, armazenamento, entrada do usuário, dependências ou `.github/`:** a seção "Segurança", tentando quebrar o que mudou como em um pentest.
