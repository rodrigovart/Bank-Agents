// Pluggy de mentira, carregada com `node --import` antes do código da Bank-API. Troca o `fetch`: o código
// testado é o de verdade, sem mudança, e nada sai da máquina. Todos os dados são inventados.
// O cenário vem de QA_SCENARIO. Os valores somados aqui são conferidos em checks.mjs.
import { SCENARIOS } from "./scenarios.mjs";

const scenario = process.env.QA_SCENARIO ?? "normal";
if (!SCENARIOS.includes(scenario)) throw new Error(`Cenário desconhecido: ${scenario}`);

const HOST = "https://api.pluggy.ai";
const KEY = "chave-falsa-da-pluggy";
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const [year, month] = today.split("-").map(Number);
/** Todo lançamento do mês cai no dia 1º, que existe e já passou em qualquer dia em que o teste rodar. */
const FIRST = `${today.slice(0, 7)}-01`;
const shift = (day, days) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);

// O banco A muda conforme o cenário. O B fica sempre igual: um problema em um não pode atingir o outro.
const renamed = (id) => (scenario === "reconnected" && id.startsWith("a") ? `${id}-novo` : id);
const at = (day, time = "15:00:00") => `${day}T${time}.000Z`;

function transaction(id, accountId, fields) {
  const { amount, type = "DEBIT", description, date = at(FIRST), ...rest } = fields;
  return {
    id: renamed(id), accountId: renamed(accountId), description, date, type, status: "POSTED", currencyCode: "BRL",
    // Na conta, a saída vem negativa. No cartão, a compra vem positiva.
    amount: accountId.endsWith("card") === (type === "DEBIT") ? amount : -amount,
    categoryId: "08000000", ...rest,
  };
}

const banks = {
  "aaaaaaaa-0000-4000-8000-000000000001": {
    accounts: [
      { id: "a-conta", subtype: "CHECKING_ACCOUNT", name: "Conta A", currencyCode: "BRL", balance: 1500.1, owner: "Pessoa Inventada", taxNumber: "111.222.333-96" },
      { id: "a-card", subtype: "CREDIT_CARD", name: "Cartão A", currencyCode: "BRL", balance: 900, creditData: { creditLimit: 5000, availableCreditLimit: 4100 } },
    ],
    transactions: [
      transaction("a1", "a-conta", { amount: 3000, type: "CREDIT", description: "Salário" }),
      // Duas compras iguais, no mesmo dia, são duas compras.
      transaction("a2", "a-conta", { amount: 12.5, description: "Padaria" }),
      transaction("a3", "a-conta", { amount: 12.5, description: "Padaria" }),
      transaction("a4", "a-conta", { amount: 200, description: "Pix para 111.222.333-96", categoryId: "04020000" }),
      // 0h30 em UTC ainda é a véspera em Brasília: este cai no mês passado.
      transaction("a5", "a-conta", { amount: 77, description: "Fim do mês passado", date: at(FIRST, "00:30:00") }),
      transaction("a6", "a-conta", { amount: 500, description: "Boleto 0231" }),
      transaction("a7", "a-card", { amount: 100.01, description: "Loja parcelada", creditCardMetadata: { installmentNumber: 1, totalInstallments: 2, billId: renamed("a-fatura") } }),
      transaction("a8", "a-card", { amount: 100.01, description: "Loja parcelada", date: at(nextMonth), status: "PENDING", creditCardMetadata: { installmentNumber: 2, totalInstallments: 2 } }),
      transaction("a9", "a-card", { amount: 50, description: "Loja no exterior", currencyCode: "USD", amountInAccountCurrency: 250.25 }),
    ],
    bills: [{ id: renamed("a-fatura"), dueDate: at(shift(today, 10), "00:00:00"), billClosingDate: at(shift(today, 3), "00:00:00"), totalAmount: 350.26, minimumPaymentAmount: 50, totalAmountCurrencyCode: "BRL" }],
  },
  "bbbbbbbb-0000-4000-8000-000000000002": {
    accounts: [
      { id: "b-conta", subtype: "CHECKING_ACCOUNT", name: "Conta B", currencyCode: "BRL", balance: -20.05 },
      { id: "b-card", subtype: "CREDIT_CARD", name: "Cartão B", currencyCode: "BRL", balance: 0, creditData: { creditLimit: 1000, availableCreditLimit: 1000 } },
    ],
    transactions: [
      transaction("b1", "b-conta", { amount: 200, type: "CREDIT", description: "Pix recebido", categoryId: "04020000" }),
      transaction("b2", "b-conta", { amount: 40, description: "Farmácia" }),
      // Pago pela conta do banco A, que só diz "boleto".
      transaction("b3", "b-card", { amount: 500, type: "CREDIT", description: "Pagamento recebido", categoryId: "05100000" }),
    ],
    bills: [],
  },
};
const [first] = Object.values(banks);
if (scenario === "missing_transaction") first.transactions = first.transactions.filter(({ id }) => id !== "a3");
if (scenario === "new_transaction") first.transactions.push(transaction("a10", "a-conta", { amount: 9.99, description: "Café" }));
// Ao fechar a fatura, a parcela pendente some e depois volta lançada, com outro identificador e o dia da cobrança.
if (scenario.startsWith("bill_clos")) {
  const pending = first.transactions.find(({ id }) => id === "a8");
  first.transactions = first.transactions.filter((one) => one !== pending);
  if (scenario === "bill_closed") {
    const creditCardMetadata = { ...pending.creditCardMetadata, billId: "a-fatura" };
    first.transactions.push({ ...pending, id: "a8-lancada", date: at(today), status: "POSTED", creditCardMetadata });
  }
}
if (scenario === "malformed") delete first.transactions[1].amount;
if (scenario === "empty") Object.assign(first, { accounts: [], transactions: [], bills: [] });
for (const account of first.accounts) account.id = renamed(account.id);

const json = (body, status = 200) => Response.json(body, { status });
const page = (results) => json({ results, page: 1, totalPages: 1, total: results.length });

function item(id) {
  const broken = scenario === "needs_reconnection" && banks[id] === first;
  return {
    id, status: broken ? "LOGIN_ERROR" : "UPDATED", executionStatus: broken ? "INVALID_CREDENTIALS" : "SUCCESS",
    lastUpdatedAt: at(today, "06:00:00"), consentExpiresAt: "9999-12-31T00:00:00.000Z", connector: { name: "MeuPluggy" },
  };
}

function answer(url, init) {
  const { pathname, searchParams: query } = url;
  if (pathname === "/auth") return scenario === "wrong_key" ? json({}, 401) : json({ apiKey: KEY });
  if (new Headers(init?.headers).get("x-api-key") !== KEY) return json({}, 403);
  const all = Object.entries(banks);
  const [, id] = /^\/items\/(.+)$/.exec(pathname) ?? [];
  const accountId = query.get("accountId");
  const [bankId, bank] = id
    ? [id, banks[id]]
    : (all.find(([key, value]) => key === query.get("itemId") || value.accounts.some((a) => a.id === accountId)) ?? []);
  if (!bank) return json({}, 404);
  if (scenario === "bank_down" && bank === first) return json({ message: "dado interno da Pluggy" }, 500);
  if (id) return json(item(bankId));
  if (pathname === "/accounts") return page(bank.accounts);
  if (pathname === "/bills") return page(accountId.includes("card") ? bank.bills : []);
  if (pathname === "/v2/transactions") {
    // Páginas de 3, para a paginação ser sempre exercitada.
    const mine = bank.transactions.filter((one) => one.accountId === accountId);
    const start = Number(query.get("after") ?? 0);
    const more = start + 3 < mine.length;
    return json({ results: mine.slice(start, start + 3), next: more ? `accountId=${accountId}&after=${start + 3}` : null });
  }
  return json({}, 404);
}

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin !== HOST) throw new Error("O QA não acessa a internet.");
  return answer(url, init);
};
