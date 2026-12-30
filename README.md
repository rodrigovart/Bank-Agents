# Bank-Agents

Os agentes de revisão, QA e segurança do [Bank](https://github.com/rodrigovart/Bank) e do [Bank-DesignSystem](https://github.com/rodrigovart/Bank-DesignSystem).

Eles ficam fora dos projetos por um motivo: quem julga um PR não pode ser alterado por esse PR. O workflow do projeto busca os agentes aqui na hora de rodar, em um commit fixado, e as regras do projeto (`AGENTS.md`) vêm sempre da `develop`.

## Agentes

| Workflow | O que faz | Resultado |
|---|---|---|
| [`review.yml`](.github/workflows/review.yml) | Revisa o PR: Swift, arquitetura, uso do design system, DevOps e segurança | Comentários nas linhas e uma revisão |
| [`qa.yml`](.github/workflows/qa.yml) | Roda os testes de interface e explora no simulador o que mudou | Um comentário com capturas de tela e, se está tudo certo, a aprovação do PR |
| [`server-review.yml`](.github/workflows/server-review.yml) | Revisa o PR da Bank-API ou do Bank-BFF | Comentários nas linhas e uma revisão |
| [`server-qa.yml`](.github/workflows/server-qa.yml) | Sobe a Bank-API e o Bank-BFF com dados inventados, roda as verificações prontas e explora o que mudou | Um comentário e, se está tudo certo, a aprovação do PR |
| [`server-security.yml`](.github/workflows/server-security.yml) | Audita a versão inteira da Bank-API ou do Bank-BFF pelo OWASP API Security Top 10 | Um relatório no PR da versão e um veredito, que o projeto confere antes de gerar a tag |
| [`security.yml`](.github/workflows/security.yml) | Audita o projeto pelo OWASP Mobile Top 10 | Issues com a label `security` |

Nenhum deles faz merge ou impede um merge. O veredito da auditoria de servidor segura a tag, e não o merge.

## Como um projeto usa

```yaml
on:
  pull_request:
    types: [opened, reopened, ready_for_review, synchronize]

permissions:
  contents: read

jobs:
  review:
    permissions:
      contents: read
      pull-requests: write
      issues: write
    uses: rodrigovart/Bank-Agents/.github/workflows/review.yml@<commit> # versão
    with:
      project: bank
    secrets:
      CLAUDE_CODE_OAUTH_TOKEN: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
```

- O `uses:` aponta para o commit de uma tag, com a versão em comentário. Uma tag pode mudar de lugar; um commit, não.
- Para atualizar, troque o commit em um PR do projeto. É assim que uma mudança daqui chega lá.
- O gatilho e a concorrência ficam no projeto. As permissões também: o agente só recebe o que o projeto der.
- Sem o segredo, os agentes não rodam.
- O QA e a segurança usam as actions `prepare-ios` e `install-xcodegen`, em `.github/actions` do projeto.

## Pastas

- `review/`, `qa/` e `security/`: instruções e scripts comuns.
- `projects/<projeto>/`: o que muda de um projeto para o outro. `project.env` tem nomes e caminhos, e os `.md` completam as instruções.
- `prompt.py`: junta as duas partes. `guide.sh`: busca o `AGENTS.md` da `develop`. `design-system.sh`: baixa a versão publicada do design system que o projeto usa, para a revisão cobrar os componentes que já existem.

Para incluir um projeto, crie a pasta dele em `projects/`. Os testes conferem se não falta nada.

## O que isto não protege

- **Quem já escreve no repositório.** O workflow que chama o agente ainda está no projeto, e um PR pode trocar o commit ou apagar a chamada. A mudança fica visível no PR, e a revisão procura por ela. PR de fork não recebe o segredo.
- **Código do PR no QA e na auditoria.** Para testar o app, é preciso rodá-lo na mesma máquina do agente. O job que escreve no repositório é outro e não toca nesse código.

## Desenvolvimento

```bash
python3 -m unittest discover -s tests
PROJECT=bank PR=1 REPO=dono/repo python3 prompt.py review
```

O fluxo é o mesmo dos outros repositórios: `feature/*` entra em `develop`, `release/*` entra em `master`, e toda entrada na `master` ganha uma tag com a versão do arquivo `VERSION`.
