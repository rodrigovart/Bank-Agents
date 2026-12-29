## Neste projeto

A Bank-API guarda os dados e é o único serviço que fala com a Pluggy. Quem a chama é o Bank-BFF, nunca o app.

Se o PR for grande demais, comece por autenticação, dinheiro, sincronização, armazenamento e workflows.

- **Passada geral:** todas as áreas de "Procure nesta ordem", do guia, com as seções de arquitetura, regras que não se negociam, testes, e CI e projeto.
- **Passada de servidor:** TypeScript, Node e API, da seção "Especialista em servidor". A seção "BFF" serve aqui para barrar o que é papel do outro serviço.
- **Passada de integração, se o PR mexe em serviço de fora ou no que vem dele:** "Integrações" e a seção do fornecedor.
- **Passada de DevOps, se o PR mexe em `.github/`, em scripts, no `package.json` ou no `package-lock.json`:** a lista da seção "CI e projeto", com o caminho completo de cada gatilho, e "Quem vigia não pode vir do PR".
- **Passada de segurança, em todo PR que muda código, dependência ou `.github/`:** a seção "Segurança" do guia, tentando quebrar o que mudou como em um pentest, com o OWASP API Security Top 10 como lista.
