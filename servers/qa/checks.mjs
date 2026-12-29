// As verificações prontas, iguais em todo PR. Mostra o relatório em Markdown e sai com erro se algo falhar.
// Só usa o que os serviços mostram para fora: comandos, rotas e log.
import assert from "node:assert/strict";
import { command, emptyDatabase, FORBIDDEN, HAS_PAIRING, logs, openPairing, pair, request, start, stop, stopAll, sync } from "./stack.mjs";

const ALL = "/v1/transactions?from=2000-01-01&to=2099-12-31";
const month = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()).slice(0, 7);
const responses = [];

async function call(...args) {
  const response = await request(...args);
  responses.push(response.text);
  return response;
}
async function ok(...args) {
  const response = await call(...args);
  assert.equal(response.status, 200, `${args[1]} respondeu ${response.status}`);
  return response.json;
}
/** Tudo o que a API guarda, menos o horário da leitura, que muda a cada vez. */
async function stored() {
  const { banks } = await ok("api", "/v1/banks");
  const { transactions } = await ok("api", ALL);
  return { banks: banks.map(({ syncedAt, ...bank }) => bank), transactions };
}
const byId = (items) => items.map(({ id }) => id).sort();

/** Só para o BFF que pareia. Saem da condição quando ele estiver na `develop` e na `master`. */
const pairingChecks = {
  "O código pareia um aparelho só, mesmo usado ao mesmo tempo": async () => {
    const code = await openPairing();
    const answers = await Promise.all(Array.from({ length: 10 }, () => pair(code)));
    assert.deepEqual(answers.map(({ status }) => status).sort(), [201, ...Array(9).fill(401)]);
    assert.equal((await pair(code)).status, 401);
  },
  "Código errado, ou trocado por um novo, não pareia nem impede o certo": async () => {
    const old = await openPairing();
    const code = await openPairing();
    for (const wrong of [old, "2222-2222-2222", "x"]) assert.equal((await pair(wrong)).status, 401);
    assert.equal((await pair(code.toLowerCase().replaceAll("-", " "))).status, 201);
    for (const name of ["", "x".repeat(61), "a\u001b[2J"]) assert.equal((await pair(code, name)).status, 400);
  },
  "Aparelho cancelado perde o acesso na hora, e os outros não": async () => {
    const { json } = await pair(await openPairing(), "Aparelho perdido");
    await ok("bff", "/v1/home", { token: json.token });
    const { output } = await command("devices");
    assert.ok(!output.includes(json.token), "O comando mostrou a chave");
    const id = output.split("\n").find((line) => line.includes("Aparelho perdido")).split(" ")[0];
    assert.equal((await command("devices", "remove", id)).code, 0);
    assert.equal((await call("bff", "/v1/home", { token: json.token })).status, 401);
    await ok("bff", "/v1/home");
  },
  "O pareamento sobrevive a uma troca de versão do servidor": async () => {
    assert.equal(await stop("bff"), 0, "O BFF não fechou com SIGTERM");
    await start("bff");
    await ok("bff", "/v1/home");
  },
};

const checks = {
  "API e BFF sobem e respondem": async () => {
    await start("api");
    await start("bff");
  },
  "Antes da primeira leitura, as telas vêm vazias, e não com erro": async () => {
    assert.deepEqual((await ok("api", "/v1/banks")).banks, []);
    assert.deepEqual((await ok("bff", "/v1/home")).banks, []);
  },
  "Toda rota documentada pede a chave certa": async () => {
    for (const service of ["api", "bff"]) {
      const { paths } = await ok(service, "/docs/json", { auth: "none" });
      const routes = Object.entries(paths).filter(([path]) => path !== "/health");
      assert.ok(routes.length > 0, `Nenhuma rota documentada em ${service}`);
      for (const [path, operations] of routes) {
        const url = path.replace(/\{\w+\}/g, "11111111-2222-4333-8444-555555555555");
        for (const method of Object.keys(operations)) {
          // O pareamento é aberto: a credencial é o código, conferido em outra verificação.
          if (service === "bff" && method === "post" && path === "/v1/devices") continue;
          for (const auth of ["none", "wrong", "other"]) {
            const { status } = await call(service, url, { method: method.toUpperCase(), auth });
            assert.equal(status, 401, `${service} ${method} ${path} com a chave "${auth}" respondeu ${status}`);
          }
        }
      }
    }
  },
  ...(HAS_PAIRING ? pairingChecks : {}),
  "A sincronização guarda bancos, contas e lançamentos": async () => {
    const { code, output } = await sync();
    assert.equal(code, 0, output);
    const { banks, transactions } = await stored();
    assert.deepEqual(banks.map(({ bank, accounts }) => [bank, accounts.length]), [["banco-a", 2], ["banco-b", 2]]);
    assert.equal(transactions.length, 12);
  },
  "Repetir a leitura não duplica nem troca identificadores": async () => {
    const before = await stored();
    assert.equal((await sync()).code, 0);
    assert.deepEqual(await stored(), before);
  },
  "Duas leituras ao mesmo tempo não duplicam": async () => {
    const before = await stored();
    const results = await Promise.all([sync(), sync(), sync()]);
    assert.ok(results.some(({ code }) => code === 0), "Nenhuma das leituras terminou bem");
    assert.deepEqual(await stored(), before);
  },
  "Compra perto da meia-noite cai no dia de Brasília": async () => {
    const { transactions } = await ok("api", ALL);
    const late = transactions.find(({ description }) => description === "Fim do mês passado");
    assert.ok(late && !late.day.startsWith(month), `Caiu em ${late?.day}`);
  },
  "Banco fora do ar, dados quebrados ou leitura vazia não apagam nada": async () => {
    const before = await stored();
    for (const scenario of ["bank_down", "malformed", "wrong_key", "empty"]) {
      await sync(scenario);
      assert.deepEqual((await stored()).transactions, before.transactions, scenario);
    }
    await sync();
    assert.deepEqual(await stored(), before);
  },
  "Banco que precisa reconectar avisa e mantém o último saldo": async () => {
    const before = await stored();
    await sync("needs_reconnection");
    const after = await stored();
    assert.equal(after.banks[0].state, "needs_reconnection");
    assert.deepEqual(after.banks[0].accounts, before.banks[0].accounts);
    assert.deepEqual(after.transactions, before.transactions);
    await sync();
  },
  "Reconectar um banco mantém os identificadores": async () => {
    const before = await stored();
    assert.equal((await sync("reconnected")).code, 0);
    assert.deepEqual(byId((await stored()).transactions), byId(before.transactions));
    await sync();
    assert.deepEqual(await stored(), before);
  },
  "Lançamento que some do banco sai da lista e volta o mesmo": async () => {
    const before = await stored();
    await sync("missing_transaction");
    assert.equal((await stored()).transactions.length, before.transactions.length - 1);
    await sync();
    assert.deepEqual(await stored(), before);
  },
  "As páginas trazem cada lançamento uma vez": async () => {
    const { transactions } = await stored();
    const seen = [];
    let after = "";
    for (let page = 0; page < 30; page++) {
      const body = await ok("api", `${ALL}&limit=5${after}`);
      seen.push(...body.transactions);
      if (body.next === null) break;
      after = `&after=${encodeURIComponent(body.next)}`;
    }
    assert.deepEqual(seen, transactions);
  },
  "As somas do Início ignoram fatura paga e transferência própria": async () => {
    const home = await ok("bff", "/v1/home");
    // Salário. Saídas: 2 × 12,50 + 100,01 + 250,25 + 40,00.
    assert.equal(home.summary.incomeCents, 300_000);
    assert.equal(home.summary.expenseCents, 41_526);
    assert.equal(home.summary.balanceCents, 258_474);
    assert.equal(home.accountsTotalCents, 148_005);
    assert.deepEqual(home.missing, []);
  },
  "O Extrato bate com o Início e com a API": async () => {
    const home = await ok("bff", "/v1/home");
    const statement = await ok("bff", `/v1/statement?month=${month}`);
    assert.deepEqual(statement.summary, home.summary);
    const days = statement.days.map(({ day }) => day);
    assert.deepEqual(days, [...days].sort().reverse());
    const { transactions } = await stored();
    const ofMonth = transactions.filter(({ day }) => day.startsWith(month));
    assert.deepEqual(byId(statement.days.flatMap((day) => day.transactions)), byId(ofMonth));
  },
  "Entrada inválida é erro de quem chamou, e nunca do servidor": async () => {
    const wrong = [
      ["api", "/v1/transactions"], ["api", "/v1/transactions?from=2026-02-31&to=2026-03-01"],
      ["api", `${ALL}&limit=0`], ["api", `${ALL}&limit=1e9`], ["api", `${ALL}&after=%00`],
      ["api", `${ALL}&accountId='%20OR%201=1`], ["api", "/v1/cards/1/bills"],
      ["api", "/v1/cards/11111111-2222-4333-8444-555555555555/bills"],
      ["bff", "/v1/statement"], ["bff", "/v1/statement?month=2026-13"], ["bff", "/v1/statement?month=../../x"],
      ["bff", "/v1/naoexiste"], ["bff", "/v1/home", { method: "DELETE" }], ["bff", "/%E0%A4%A"],
    ];
    for (const [service, path, options] of wrong) {
      const { status } = await call(service, path, options);
      assert.ok(status >= 400 && status < 500, `${service} ${path} respondeu ${status}`);
    }
  },
  "Com a API fora do ar, o BFF avisa e depois se recupera": async () => {
    assert.equal(await stop("api"), 0, "A API não fechou com SIGTERM");
    const { status, json } = await call("bff", "/v1/home");
    assert.equal(status, 503);
    assert.deepEqual(Object.keys(json), ["error"]);
    await start("api");
    await ok("bff", "/v1/home");
  },
  "Chaves, CPF e identificadores da Pluggy não aparecem em resposta nem em log": async () => {
    // Pelo número, e não pelo valor: este texto é publicado.
    const inResponse = FORBIDDEN.findIndex((value) => responses.some((text) => text.includes(value)));
    const inLog = FORBIDDEN.findIndex((value) => logs.includes(value));
    assert.equal(inResponse, -1, `O item ${inResponse} de FORBIDDEN apareceu em uma resposta`);
    assert.equal(inLog, -1, `O item ${inLog} de FORBIDDEN apareceu no log`);
  },
};

const rows = [];
const failures = [];
try {
  await emptyDatabase();
  for (const [name, check] of Object.entries(checks)) {
    const started = performance.now();
    let error = null;
    try {
      await check();
    } catch (caught) {
      error = caught;
      failures.push({ name, message: String(caught?.message ?? caught).slice(0, 1200) });
    }
    rows.push(`| ${name} | ${error ? "❌" : "✅"} | ${((performance.now() - started) / 1000).toFixed(1).replace(".", ",")} s |`);
    // Sem os serviços de pé, todo o resto falharia pelo mesmo motivo.
    if (error && rows.length === 1) break;
  }
} finally {
  await stopAll();
}

const title = failures.length
  ? `❌ QA: verificações com falha: ${failures.length} de ${rows.length}`
  : `✅ QA: as ${rows.length} verificações passaram`;
const lines = [`## ${title}`, "", "Bank-API, Bank-BFF e PostgreSQL de verdade, com dados inventados.", "", "<!-- agente -->", ""];
if (failures.length) {
  lines.push("### Falhas", "");
  for (const { name, message } of failures) lines.push(`**${name}**`, "", "```", message.replaceAll("```", "'''"), "```", "");
}
lines.push("<details><summary>Verificações</summary>", "", "| Verificação | Resultado | Tempo |", "|---|---|---|", ...rows, "", "</details>", "", "");
console.log(lines.join("\n"));
process.exitCode = failures.length ? 1 : 0;
