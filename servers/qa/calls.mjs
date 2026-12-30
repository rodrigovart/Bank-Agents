// O que as verificações usam para chamar os serviços. Guarda toda resposta: a última verificação procura segredos nelas.
import assert from "node:assert/strict";
import { request } from "./stack.mjs";

export const ALL = "/v1/transactions?from=2000-01-01&to=2099-12-31";
export const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
export const month = today.slice(0, 7);
export const responses = [];

export async function call(...args) {
  const response = await request(...args);
  responses.push(response.text);
  assert.notEqual(response.status, 429, "O QA passou do limite de chamadas por minuto do BFF");
  return response;
}

export async function ok(...args) {
  const response = await call(...args);
  assert.equal(response.status, 200, `${args[1]} respondeu ${response.status}`);
  return response.json;
}

/** Muda algo pelo BFF, como o app, e devolve só o status. */
export async function change(method, path, body) {
  const headers = body === undefined ? {} : { "content-type": "application/json" };
  return (await call("bff", path, { method, headers, body })).status;
}

/** Tudo o que a API guarda, menos o horário da leitura, que muda a cada vez. */
export async function stored() {
  const { banks } = await ok("api", "/v1/banks");
  const { transactions } = await ok("api", ALL);
  return { banks: banks.map(({ syncedAt, ...bank }) => bank), transactions };
}

export const byId = (items) => items.map(({ id }) => id).sort();
