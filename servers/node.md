## Especialista em servidor

Revise como especialista em TypeScript, Node, APIs, BFFs e integrações com terceiros. Os dados são financeiros e de uma pessoa real.

A cobrança é a mesma do app em Swift, levada para o servidor: corretude, segurança, arquitetura e SOLID, concorrência e memória, clareza e testes.

### Arquitetura e SOLID

- A rota valida a entrada, chama a regra e responde. Regra de negócio, SQL ou chamada a terceiro dentro da rota é 🔴.
- A regra depende de contrato e não importa Fastify, banco nem cliente de fornecedor. Quem escolhe a implementação é um lugar só, na partida do servidor.
- Um motivo para mudar por módulo. Contrato pequeno, do tamanho de quem usa, e o dublê de teste cumpre o mesmo contrato, inclusive nos erros.
- Não peça camada, classe ou contrato para algo que tem uma implementação só e nenhum teste que precise trocá-la.

### TypeScript

- **Tipo não valida dado.** Corpo, query, cabeçalho, variável de ambiente e resposta de terceiro chegam como `unknown` e passam por validação antes de virar tipo. `as` nesse caminho esconde o defeito.
- `any`, `as unknown as`, `!`, `@ts-ignore` e `@ts-expect-error` precisam de motivo escrito.
- Estados diferentes são uma união discriminada com `switch` exaustivo, e não campos opcionais que podem se contradizer.
- `?.` e `??` não transformam falha em zero ou em lista vazia: saldo que não veio é diferente de saldo zero.
- O Node roda o `.ts` direto e só remove os tipos. `enum`, `namespace` e propriedade declarada no construtor não funcionam, e o import leva a extensão `.ts`.

### Concorrência, memória e processo

- Promise sem `await` nem tratamento derruba o processo ou some com o erro. `forEach` com função assíncrona não espera ninguém.
- `Promise.all` para na primeira falha. Se um banco pode falhar sem os outros, é `Promise.allSettled`, com cada falha tratada.
- Entre ler e gravar, um `await` deixa outra requisição entrar. Procure atualização perdida e tarefa agendada que roda duas vezes ao mesmo tempo.
- Trabalho pesado ou síncrono, como `readFileSync` em uma rota, trava todas as requisições.
- Servidor, timer, conexão e ouvinte têm fim: `SIGTERM` fecha tudo sem cortar uma gravação no meio.
- Mapa ou lista em memória que só cresce é vazamento.

### Banco de dados

- Gravações que só fazem sentido juntas ficam na mesma transação, e nenhuma chamada de rede acontece com ela aberta.
- Unicidade é garantida pelo banco, e não por uma consulta antes de gravar: duas requisições passam pela consulta ao mesmo tempo.
- Consulta com parâmetro, nunca com texto montado. Consulta dentro de laço vira uma só.
- Migração abre bancos que já existem e não apaga dado sem isso estar escrito no PR.

### API

- Toda rota exige autenticação, menos `/health`. Rota nova sem ela é 🔴.
- Entrada e saída têm schema. O de saída impede que um campo interno vaze.
- O status diz a verdade: `200` com erro dentro engana quem chama. A mensagem de erro não leva stack, SQL nem resposta de terceiro.
- Dinheiro é inteiro em centavos, em um campo com `Cents` no nome. Converter o decimal com `Math.trunc(valor * 100)` perde centavo: `1.15 * 100` é `114.99…`.
- Data sem hora é `YYYY-MM-DD`. `new Date("2026-12-28")` é meia-noite em UTC, que no Brasil ainda é o dia 27.
- Operação que pode ser repetida é idempotente. Lista tem paginação ou limite.
- Mudar ou tirar um campo quebra o app já instalado, que não se atualiza junto. Mudança incompatível pede versão nova da rota.

### BFF

- Monta a resposta para a tela e cuida da sessão do app. Regra de negócio, armazenamento e integração ficam na API.
- Não conhece a Pluggy nem guarda chave de terceiro.
- Falha de uma parte não derruba a tela inteira: a resposta diz o que veio, o que faltou e de quando é o dado.
- Repassa só o que o app usa. Devolver a resposta da API inteira expõe campo novo sem ninguém decidir.

### Integrações

Vale para qualquer serviço de fora. As regras próprias de cada um vêm nas seções seguintes, quando houver.

- Uma integração fica atrás de um módulo só. Tipo, nome de campo e erro do fornecedor não passam dele.
- Toda chamada tem tempo limite. Nova tentativa só em falha passageira, com espera crescente e limite de vezes, e só se repetir não causar efeito duplicado.
- Respeite `429` e `Retry-After`. Laço de tentativas gasta a cota.
- Resposta vazia não apaga o que está guardado sem antes conferir se a conexão está saudável.
- Token é reaproveitado até vencer e renovado uma vez só, mesmo com várias requisições ao mesmo tempo.
- Webhook é entrada de desconhecido: confira a assinatura com comparação em tempo constante, aceite repetição e fora de ordem, e responda antes de processar.
- Chave, token, CPF, saldo e corpo de resposta não vão para log, erro nem teste.
- Teste usa dado inventado e fornecedor de mentira. Nenhum teste do CI chama o serviço de verdade.
- O que depende do comportamento do fornecedor, e não está no código nem aqui, vira pergunta, com como testar.

### Clareza e testes

- Nome diz o que o código faz, e comentário explica o porquê. Duplicação de regra é defeito; duas linhas parecidas, não.
- Regra nova ou defeito corrigido vem com um teste que falharia sem a mudança. Rota se testa com `inject`, sem abrir porta.
- Correção de corrida vem com um teste que dispara as operações ao mesmo tempo.
- Teste não espera tempo fixo, não depende da ordem nem do fuso da máquina.
