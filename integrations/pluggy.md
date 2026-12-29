## Integração com a Pluggy

Conferido na documentação em 2026-12-28. Se o PR trouxer uma fonte mais nova, ela vale mais que esta lista.

**Acesso**

- O uso é pessoal, pelo Pluggy Passport: os bancos são conectados no site, e cada um tem um `itemId`. Connect token, widget, `POST /items` e webhook não fazem parte desse caminho. Se aparecerem, pergunte o motivo.
- `POST /auth` troca `clientId` e `clientSecret` por uma `apiKey`, que dura 2 horas e dá acesso total. Ela fica só em memória.
- Chaves e `itemId` vêm do ambiente. Qualquer um deles no repositório, mesmo em teste ou exemplo, é 🔴. Diga onde está e não repita o valor.

**Conexão**

- Antes de ler um banco, confira o item. Com `LOGIN_ERROR`, as listas voltam vazias: isso é "reconecte o banco", nunca saldo zero, e não pode apagar o que está guardado.
- Uma conexão por banco. Conectar de novo gasta o limite mensal do Open Finance e troca todos os identificadores.

**Transações**

- Use `GET /v2/transactions`, com cursor, até `next` ser `null`. O `/transactions` sem `v2` acaba em 2026-12-31.
- Lançamento chega dias depois com data antiga. Buscar novidade por `dateFrom` o perde.
- Um lançamento muda de `PENDING` para `POSTED`, some e volta com outro `id`. A sincronização compara com o que está guardado e não duplica nem perde a categoria escolhida pela pessoa.

**Cartão**

- `balance` da conta de cartão é o limite usado, não a fatura.
- A fatura aberta é a soma das compras `PENDING` sem `billId`, e parcela futura também vem `PENDING`.
- A data de fechamento vem vazia: quem informa é a pessoa.
- Pagar a fatura não é gasto: o gasto é cada compra.
- Não existe identificador que junte as parcelas de uma compra. Agrupar é uma estimativa, e o código precisa tratá-la assim.
