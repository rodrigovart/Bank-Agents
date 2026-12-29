## Neste projeto

O Bank-BFF é a porta de entrada do app: cuida da sessão e monta as respostas das telas com o que vem da Bank-API.

Se o PR for grande demais, comece por login e sessão, contrato com o app, chamadas à Bank-API e workflows.

- **Passada geral:** todas as áreas de "Procure nesta ordem", do guia, com as seções de arquitetura, regras que não se negociam, testes, e CI e projeto.
- **Passada de servidor:** TypeScript, Node, API e BFF, da seção "Especialista em servidor".
- **Passada de integração, se o PR mexe nas chamadas à Bank-API ou a outro serviço:** a parte "Integrações". A Bank-API também conta como serviço de fora.
- **Passada de DevOps, se o PR mexe em `.github/`, em scripts, no `package.json` ou no `package-lock.json`:** a lista da seção "CI e projeto", com o caminho completo de cada gatilho, e "Quem vigia não pode vir do PR".
- **Passada de segurança, em todo PR que muda código, dependência ou `.github/`:** a seção "Segurança" do guia, tentando quebrar o que mudou como em um pentest, com o OWASP API Security Top 10 como lista.
