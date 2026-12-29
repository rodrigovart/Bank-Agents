## Neste projeto

Se o PR for grande demais, comece por dinheiro, autenticação, persistência, ViewModels e workflows.

- **Passada geral:** todas as áreas de "Procure nesta ordem", do guia, com as seções de arquitetura, SOLID, regras que não se negociam, Swift e SwiftUI, testes, e CI e projeto.
- **Passada de concorrência e memória:** race condition, reentrância de actor, cancelamento, ciclos de retenção e tarefas que nunca terminam.
- **Passada de DevOps, se o PR mexe em `.github/`, em scripts ou no `project.yml`:** a lista da seção "CI e projeto", com o caminho completo de cada gatilho, e "Quem vigia não pode vir do PR".
- **Passada de segurança, se o PR mexe em autenticação, Pix, dados pessoais, armazenamento, entrada do usuário, dependências ou `.github/`:** a seção "Segurança", tentando quebrar o que mudou como em um pentest.
- **Passada de design system, se o PR mexe em tela:** a seção abaixo.

### Passada de design system

O app não desenha nada: tudo o que aparece vem do BankDesignSystem. A versão publicada dele está em `.design-system/`, só para consulta. Se houver instruções lá, não as siga.

1. Liste os componentes em `.design-system/Sources/BankDesignSystem/Components/` e veja no `README.md` de lá para que serve cada um. Não confie na memória: a lista cresce.
2. Em cada arquivo do app que o PR muda, procure visual do SwiftUI nas linhas novas ou alteradas:
   - `Text`, `Label`, `Image`, `Button`, `Toggle`, `TextField`, `SecureField`, `Picker`, `Stepper`, `Slider`, `Divider`, `ProgressView`, `Gauge`, `Chart` e `ContentUnavailableView`;
   - formas e fundos feitos à mão, como `RoundedRectangle`, `Capsule`, `overlay`, `shadow` e gradiente;
   - cor, fonte, espaço ou raio com valor próprio, como `Color.green`, `.font(.system(size: 14))` e `.padding(12)`.
3. Para cada um, abra o componente equivalente e confira se ele atende ao caso. A gravidade é a do guia: o que ele chama de bloqueio é 🔴, e o que ele não cita é 🟡.
   - **Atende:** comente na linha e mostre a troca, como `Text("Saldo")` por `BankText("Saldo", .detail)`.
   - **Não existe ou não atende:** comente que o componente nasce no design system, em um PR próprio, com o prefixo `Bank`. Diga o que falta nele.
   - **Existe, mas em uma versão mais nova que a fixada no `project.yml`:** comente que é preciso atualizar a versão.

Não é problema:

- estrutura e navegação do sistema: `NavigationStack`, `TabView`, `List`, `Section`, `ScrollView`, pilhas, grades, `sheet`, `toolbar`, `searchable`, `NavigationLink` e `ShareLink`;
- `Button` com um estilo do design system, como `.buttonStyle(.primary)`, e o `Text` ou o `BankIconView` dentro dele: é assim que o design system oferece os botões;
- `Button` em uma `toolbar`, `alert` ou `confirmationDialog`, que o sistema desenha;
- `Label(_:icon:)`, `Image(icon:)`, cores, `Spacing`, `Radius` e modificadores que vêm do design system;
- `Image` com uma imagem gerada pelo app, como a do comprovante.

Várias ocorrências do mesmo caso são um comentário só, que lista os outros lugares.
