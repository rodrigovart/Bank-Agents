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
