// O que a pessoa escolhe e lança: categorias, contas fixas, lançamentos à mão e busca. Tudo pelo BFF, como o app.
// Cada verificação desfaz o que criou, e assim uma não muda o resultado da outra. Se falha no meio, `checks.mjs` recomeça.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { byId, call, change, month, ok, stored, today } from "./calls.mjs";
import { logs, start, stop, sync } from "./stack.mjs";

/** Basta para uma corrida aparecer. O BFF recusa quem passa de 300 chamadas por minuto, e o QA inteiro divide esse limite. */
const TAPS = 5;
/** O mesmo pedido várias vezes ao mesmo tempo, como um toque duplo ou uma nova tentativa. */
const tap = (...args) => Promise.all(Array.from({ length: TAPS }, () => change(...args)));
const everyTap = (status) => Array(TAPS).fill(status);

const monthsAgo = (count) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 - count, 1)).toISOString().slice(0, 7);
};
const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);

const expense = async () => (await ok("bff", "/v1/home")).summary.expenseCents;
const categories = async () => (await ok("bff", "/v1/categories")).categories;
const bills = () => ok("bff", "/v1/recurring-bills");
const search = async (text) => {
  const headers = { "content-type": "application/json" };
  const { days } = await ok("bff", "/v1/statement/search", { method: "POST", headers, body: { text } });
  return days.flatMap(({ transactions }) => transactions);
};
async function find(description) {
  const { transactions } = await stored();
  const found = transactions.find((one) => one.description === description);
  assert.ok(found, `Não achei "${description}"`);
  return found;
}
const accountOf = async (kind) => {
  const { sources } = await ok("bff", "/v1/entry-options");
  return sources.find((source) => source.kind === kind && source.bankName === "banco-a").id;
};

const entry = (fields) => ({
  id: randomUUID(), description: "Feira", amountCents: 1234, direction: "out", categoryId: "groceries",
  accountId: null, day: today, repeatsMonthly: false, ...fields,
});
const bill = (fields) => ({
  id: randomUUID(), name: "Assinatura inventada", amountCents: 999, amountVaries: false, dayOfMonth: 31,
  categoryId: "subscriptions", accountId: null, ...fields,
});
const category = (fields) => ({ id: randomUUID(), name: "Viagem", symbol: "gifts", monthlyLimitCents: null, ...fields });

export const choiceChecks = {
  "Categoria: toque duplo cria uma só, e nome repetido é recusado": async () => {
    const before = await categories();
    const trip = category();
    assert.deepEqual(await tap("POST", "/v1/categories", trip), everyTap(204));
    assert.equal((await categories()).length, before.length + 1);
    assert.equal(await change("POST", "/v1/categories", { ...trip, name: "Passeio" }), 409, "Mesmo pedido com outros dados");
    assert.equal(await change("POST", "/v1/categories", category({ name: " VIÁGEM " })), 409, "Mesmo nome");
    assert.equal(await change("POST", "/v1/categories", category({ name: "  " })), 422, "Nome vazio");
    assert.equal(await change("DELETE", "/v1/categories/other?moveTo=rent"), 409, "A que recebe o resto");
    assert.equal(await change("DELETE", `/v1/categories/${trip.id}?moveTo=other`), 204);
    assert.deepEqual(await categories(), before);
  },
  "Apagar uma categoria leva os lançamentos e as contas fixas para a outra": async () => {
    const spent = await expense();
    const trip = category();
    const bus = entry({ description: "Ônibus", categoryId: trip.id });
    const insurance = bill({ name: "Seguro", categoryId: trip.id });
    assert.equal(await change("POST", "/v1/categories", trip), 204);
    assert.equal(await change("POST", "/v1/transactions", bus), 204);
    assert.equal(await change("POST", "/v1/recurring-bills", insurance), 204);
    assert.equal(await change("DELETE", `/v1/categories/${trip.id}?moveTo=transport`), 204);
    assert.equal((await ok("bff", `/v1/transactions/${bus.id}`)).transaction.category.id, "transport");
    assert.equal((await bills()).pending.find(({ id }) => id === insurance.id).category.id, "transport");
    assert.equal(await expense(), spent + bus.amountCents);
    assert.equal(await change("DELETE", `/v1/transactions/${bus.id}`), 204);
    assert.equal(await change("DELETE", `/v1/recurring-bills/${insurance.id}`), 204);
  },
  "Lançamento à mão entra uma vez nas somas, mesmo com toque duplo, e dá para apagar": async () => {
    const before = await stored();
    const spent = await expense();
    const market = entry();
    assert.deepEqual(await tap("POST", "/v1/transactions", market), everyTap(204));
    assert.equal(await expense(), spent + market.amountCents);
    assert.equal(await change("POST", "/v1/transactions", { ...market, amountCents: 1 }), 409, "Mesmo pedido com outro valor");
    const { transaction } = await ok("bff", `/v1/transactions/${market.id}`);
    assert.deepEqual([transaction.isManual, transaction.source.kind, transaction.amountCents], [true, "cash", market.amountCents]);
    assert.equal(await change("DELETE", `/v1/transactions/${market.id}`), 204);
    assert.equal(await change("DELETE", `/v1/transactions/${market.id}`), 404);
    assert.deepEqual(await stored(), before);
  },
  "Lançamento à mão recusa o que não pode existir, e o do banco não se apaga": async () => {
    const before = await stored();
    assert.equal(await change("POST", "/v1/transactions", entry({ day: tomorrow })), 422, "Dia que não chegou");
    const onCard = entry({ direction: "in", accountId: await accountOf("card") });
    assert.equal(await change("POST", "/v1/transactions", onCard), 422, "Entrada em cartão");
    assert.equal(await change("POST", "/v1/transactions", entry({ categoryId: "naoexiste" })), 404, "Categoria que não existe");
    assert.equal(await change("POST", "/v1/transactions", entry({ accountId: randomUUID() })), 404, "Conta que não existe");
    assert.equal(await change("DELETE", `/v1/transactions/${(await find("Farmácia")).id}`), 409, "Lançamento do banco");
    assert.deepEqual(await stored(), before);
  },
  "A leitura dos bancos não desfaz as escolhas nem apaga o que foi lançado à mão": async () => {
    const spent = await expense();
    const pharmacy = await find("Farmácia");
    const bakery = await find("Padaria");
    const market = entry({ accountId: await accountOf("account") });
    const choose = (id, categoryId, countsInTotals) =>
      change("PUT", `/v1/transactions/${id}/choices`, { categoryId, countsInTotals, placeRule: "keep" });
    assert.equal(await choose(pharmacy.id, "health", false), 204);
    assert.equal(await choose(bakery.id, "restaurants", true), 204);
    assert.equal(await change("POST", "/v1/transactions", market), 204);
    const chosen = await stored();
    assert.equal(await expense(), spent - pharmacy.amountCents + market.amountCents);
    for (const scenario of ["bank_down", "needs_reconnection", "empty", "reconnected", "normal"]) {
      await sync(scenario);
      assert.deepEqual((await stored()).transactions, chosen.transactions, scenario);
    }
    assert.equal(await choose(pharmacy.id, "other", true), 204);
    assert.equal(await choose(bakery.id, "other", true), 204);
    assert.equal(await change("DELETE", `/v1/transactions/${market.id}`), 204);
    assert.equal(await expense(), spent);
  },
  "A parcela que some e volta lançada quando a fatura fecha mantém as escolhas": async () => {
    const spent = await expense();
    const installment = async () => (await stored()).transactions.find((one) => one.installment?.number === 2);
    const pending = await installment();
    const choices = { categoryId: "gifts", countsInTotals: false };
    assert.equal(await change("PUT", `/v1/transactions/${pending.id}/choices`, { ...choices, placeRule: "keep" }), 204);
    await sync("bill_closing");
    assert.equal(await installment(), undefined);
    await sync("bill_closed");
    const { id, status, day, categoryId, countsInTotals } = await installment();
    assert.deepEqual({ id, status, day, categoryId, countsInTotals }, { id: pending.id, status: "posted", day: today, ...choices });
    assert.equal(await expense(), spent);
    await sync();
    assert.equal((await installment()).status, "pending");
    assert.equal(await expense(), spent);
  },
  "A regra de um lugar vale para o próximo lançamento dele que vier do banco": async () => {
    // O banco manda "Café". A regra nasce de um lançamento à mão, escrito de outro jeito.
    const coffee = entry({ description: "CAFE", categoryId: "restaurants" });
    assert.equal(await change("POST", "/v1/transactions", coffee), 204);
    const rule = (placeRule) =>
      change("PUT", `/v1/transactions/${coffee.id}/choices`, { categoryId: "restaurants", countsInTotals: true, placeRule });
    assert.equal(await rule("set"), 204);
    assert.deepEqual((await ok("bff", "/v1/entry-options")).placeRules, [{ place: "cafe", categoryId: "restaurants" }]);
    await sync("new_transaction");
    assert.equal((await find("Café")).categoryId, "restaurants");
    await sync();
    assert.equal(await rule("remove"), 204);
    assert.deepEqual((await ok("bff", "/v1/entry-options")).placeRules, []);
    assert.equal(await change("DELETE", `/v1/transactions/${coffee.id}`), 204);
  },
  "Conta fixa paga à mão conta uma vez, e dá lugar ao lançamento do banco": async () => {
    const spent = await expense();
    // O mesmo valor e a mesma conta do "Café", que o banco manda no cenário `new_transaction`.
    const subscription = bill({ accountId: await accountOf("account") });
    assert.deepEqual(await tap("POST", "/v1/recurring-bills", subscription), everyTap(204));
    const waiting = await bills();
    assert.deepEqual([byId(waiting.pending), waiting.pendingTotalCents], [[subscription.id], subscription.amountCents]);
    assert.equal(waiting.pending[0].dueDay, (await ok("bff", "/v1/budget")).lastDay, "O dia 31 é o último do mês");

    const pay = (isPaid) => ["PUT", `/v1/recurring-bills/${subscription.id}/payment`, { isPaid }];
    assert.deepEqual(await tap(...pay(true)), everyTap(204));
    const paid = await bills();
    assert.deepEqual([paid.pending, byId(paid.paid), paid.totalCents], [[], [subscription.id], subscription.amountCents]);
    assert.equal(await expense(), spent + subscription.amountCents);
    assert.deepEqual(await tap(...pay(false)), everyTap(204));
    assert.equal(await expense(), spent, "Desfazer tira o gasto");

    assert.equal(await change(...pay(true)), 204);
    await sync("new_transaction");
    const coffee = await find("Café");
    assert.equal((await bills()).paid[0].payment.transactionId, coffee.id);
    assert.equal(await expense(), spent + coffee.amountCents, "O do app e o do banco são o mesmo gasto");

    assert.equal(await change("DELETE", `/v1/recurring-bills/${subscription.id}`), 204);
    assert.equal((await find("Café")).recurringBillId, null, "O lançamento continua, sem a conta");
    await sync();
    assert.equal(await expense(), spent);
  },
  "Um gasto que se repete vira sugestão uma vez, e não volta depois de recusado": async () => {
    const gym = [1, 2, 3].map((count) => entry({ description: "Academia", day: `${monthsAgo(count)}-05` }));
    for (const one of gym) assert.equal(await change("POST", "/v1/transactions", one), 204);
    const { suggestion } = await bills();
    assert.deepEqual([suggestion?.name, suggestion?.monthCount, suggestion?.dayOfMonth], ["Academia", 3, 5]);
    assert.equal(await change("POST", "/v1/recurring-bills/suggestion/dismissal", { name: suggestion.name }), 204);
    assert.equal((await bills()).suggestion, null);
    for (const { id } of gym) assert.equal(await change("DELETE", `/v1/transactions/${id}`), 204);
  },
  "O orçamento bate com o Início, com as contas a pagar e com o limite": async () => {
    const limit = (monthlyLimitCents) =>
      change("PUT", "/v1/categories/other", { name: "Despesas eventuais", symbol: "other", monthlyLimitCents });
    const internet = bill({ name: "Internet", amountCents: 5000, categoryId: "other" });
    assert.equal(await limit(100_000), 204);
    assert.equal(await change("POST", "/v1/recurring-bills", internet), 204);
    const spent = await expense();
    const budget = await ok("bff", "/v1/budget");
    assert.deepEqual(
      [budget.limitCents, budget.spentCents, budget.pendingCents, budget.freeCents],
      [100_000, spent, 5000, 100_000 - spent - 5000],
    );
    const detail = await ok("bff", "/v1/budget/categories/other");
    assert.equal(detail.transactions.reduce((sum, { amountCents }) => sum + amountCents, 0), spent);
    assert.deepEqual(byId(detail.pendingBills), [internet.id]);
    assert.equal(await change("DELETE", `/v1/recurring-bills/${internet.id}`), 204);
    assert.equal(await limit(null), 204);
  },
  "O ano bate com o Início e com o mês passado": async () => {
    const { summary } = await ok("bff", "/v1/home");
    const { months } = await ok("bff", "/v1/year");
    assert.deepEqual(months.map((one) => one.month), Array.from({ length: 12 }, (_, index) => monthsAgo(11 - index)));
    const [last, current] = months.slice(-2);
    assert.deepEqual([current.incomeCents, current.expenseCents], [summary.incomeCents, summary.expenseCents]);
    assert.equal(last.expenseCents, 7700);
  },
  "A busca acha em qualquer mês, sem ligar para acento, e o texto não vai para o log": async () => {
    const descriptions = async (text) => (await search(text)).map(({ description }) => description);
    assert.deepEqual(await descriptions("FARMACIA"), ["Farmácia"]);
    assert.deepEqual(await descriptions("fim do mês"), ["Fim do mês passado"]);
    // No banco de dados, `%` e `_` sozinhos achariam tudo.
    for (const text of ["%", "_", "\\", "'"]) assert.deepEqual(await descriptions(text), [], text);
    await search("busca-secreta-do-qa");
    assert.ok(!logs.includes("busca-secreta-do-qa"), "O texto da busca apareceu no log");
  },
  "Mudança com formato errado é recusada e não grava nada": async () => {
    const before = [await stored(), await categories(), await bills()];
    const id = (await find("Farmácia")).id;
    const wrong = [
      ...[0, -1, 1.5, 1e15, "dez", null].map((amountCents) => ["POST", "/v1/transactions", entry({ amountCents })]),
      ...["2026-02-31", "0000-01-01", "hoje"].map((day) => ["POST", "/v1/transactions", entry({ day })]),
      ["POST", "/v1/transactions", entry({ id: `urn:uuid:${randomUUID()}` })],
      ["POST", "/v1/transactions", entry({ description: "a\u0000b" })],
      ["POST", "/v1/transactions", entry({ description: "x".repeat(5000) })],
      ["POST", "/v1/transactions", {}], ["POST", "/v1/transactions", "{"],
      ["PUT", `/v1/transactions/${id}/choices`, { categoryId: "health" }],
      ["PUT", `/v1/transactions/${id}/choices`, { categoryId: "health", countsInTotals: true, placeRule: "x" }],
      ["POST", "/v1/categories", category({ monthlyLimitCents: 0 })],
      ["POST", "/v1/categories", category({ symbol: "../x" })],
      ["DELETE", "/v1/categories/rent"], ["DELETE", "/v1/categories/rent?moveTo=rent"],
      ...[0, 32].map((dayOfMonth) => ["POST", "/v1/recurring-bills", bill({ dayOfMonth })]),
      ["PUT", `/v1/recurring-bills/${randomUUID()}/payment`, { isPaid: true }],
      ["POST", "/v1/statement/search", { text: "  " }], ["POST", "/v1/statement/search", { text: "a\u0000" }],
    ];
    for (const [index, args] of wrong.entries()) {
      const status = await change(...args);
      assert.ok(status >= 400 && status < 500, `Pedido ${index + 1}, ${args[0]} ${args[1]}, respondeu ${status}`);
    }
    assert.deepEqual([await stored(), await categories(), await bills()], before);
  },
  "Com a API fora do ar, gravar avisa, e tentar de novo grava uma vez": async () => {
    const spent = await expense();
    const market = entry();
    await stop("api");
    const { status, json } = await call("bff", "/v1/transactions", {
      method: "POST", headers: { "content-type": "application/json" }, body: market,
    });
    assert.equal(status, 503);
    assert.deepEqual(Object.keys(json), ["error"]);
    await start("api");
    assert.deepEqual(await tap("POST", "/v1/transactions", market), everyTap(204));
    assert.equal(await expense(), spent + market.amountCents);
    assert.equal(await change("DELETE", `/v1/transactions/${market.id}`), 204);
  },
};
