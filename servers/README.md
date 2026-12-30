# Agente de revisão dos servidores

Revisa os PRs da [Bank-API](https://github.com/rodrigovart/Bank-API) e do [Bank-BFF](https://github.com/rodrigovart/Bank-BFF). É especialista em TypeScript, Node, APIs, BFFs e integrações com terceiros.

Fica separado do agente do app: tem workflow, instruções e testes próprios. Os dois só dividem o roteiro de como revisar um PR, em `review/prompt.md`, e o `guide.sh`, que busca o `AGENTS.md` da `develop`.

O workflow nasceu como cópia do `review.yml`. Uma correção de segurança em um deles precisa ser levada para o outro à mão.

```yaml
uses: rodrigovart/Bank-Agents/.github/workflows/server-review.yml@<commit> # versão
with:
  project: api # ou bff
```

- `node.md`: a especialidade, usada nos dois servidores.
- `api/` e `bff/`: o que muda de um para o outro.
- `integrations/`: o que a revisão precisa saber de cada serviço de fora.
- `prompt.py`: junta as partes.

Para uma integração nova, crie o arquivo em `integrations/` e inclua o caminho em `INTEGRATIONS`, no `prompt.py`.

# Agente de QA dos servidores

Testa a Bank-API e o Bank-BFF juntos, em cada PR de um deles. O outro vem da `develop`, e assim aparece quando uma mudança em um quebra o outro.

```yaml
uses: rodrigovart/Bank-Agents/.github/workflows/server-qa.yml@<commit> # versão
with:
  project: api # ou bff
```

- **Sem dado real:** a Pluggy é falsa, e o banco de dados nasce e morre na execução. O código do PR roda em um contêiner sem internet e sem segredos.
- `qa/checks.mjs`: as verificações prontas, iguais em todo PR. Rota ou regra nova que não pode quebrar ganha uma aqui.
- `qa/choice-checks.mjs`: as de categorias, contas fixas, lançamento à mão e busca. Só rodam quando os dois servidores já têm essas rotas.
- `qa/fake-pluggy.mjs` e `qa/scenarios.mjs`: os dados e os problemas que a Pluggy falsa imita.
- `qa/explore.mjs`: executa os passos que o agente escreve. São dados, e não código.
- `qa/prompt.md`: as instruções do agente.
- Se o PR muda `src/` e a exploração não rodou, o QA avisa no título e não aprova.
- `qa/approve.sh` é cópia do QA do app, com outro texto. Os testes de um valem para o outro.

Para rodar as verificações no Mac, com os dois projetos instalados ao lado deste:

```bash
createdb bank_qa
API_DIR=$PWD/../Bank-API BFF_DIR=$PWD/../Bank-BFF DATABASE_URL=postgresql://$USER@localhost/bank_qa node servers/qa/checks.mjs
```

O banco é apagado a cada execução. Por isso ele precisa se chamar `bank_qa`, e outro nome é recusado. O dos aparelhos do BFF, `bank_qa_bff`, é criado sozinho.

# Auditoria de segurança dos servidores

Roda no PR de cada versão, de `release/*` ou `hotfix/*` para a `master`, e lê o código inteiro, e não só o que mudou.

```yaml
uses: rodrigovart/Bank-Agents/.github/workflows/server-security.yml@<commit> # versão
with:
  project: api # ou bff
```

- **O que roda:** um agente que segue cada rota, o CodeQL e o `npm audit`. Outra passada do agente confere os achados e descarta alarme falso. Nada do projeto é executado.
- **Relatório:** um comentário no PR, atualizado a cada execução. Segredo encontrado aparece só pelo lugar, nunca pelo valor.
- **Veredito:** o job `Veredito` reprova com achado de gravidade crítica ou alta, e também se alguma parte não rodou. Média e baixa aparecem no relatório e não reprovam.
- **Quem decide a tag é o projeto:** o workflow de tag dele só cria a versão se o `Veredito` daquele commit passou.
- **Risco aceito pelo dono:** fica em uma issue fechada, com a label `security`. A auditoria seguinte a reconhece e não reprova por ela. O estado da issue é lido do GitHub, e não do que o agente diz.
- `security/prompt.py` junta as instruções, e `security/schema.py` adapta o formato de resposta da auditoria do app.
