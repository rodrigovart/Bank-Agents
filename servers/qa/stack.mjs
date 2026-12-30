// Sobe a Bank-API e o Bank-BFF de verdade, como em produção, com chaves novas a cada execução.
// API_DIR e BFF_DIR são as pastas dos projetos; DATABASE_URL é um banco vazio e descartável.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const FAKE_PLUGGY = new URL("./fake-pluggy.mjs", import.meta.url).href;
const PORTS = { api: 3981, bff: 3980 };
const secret = () => randomBytes(24).toString("hex");

export const keys = { api: secret(), bff: secret() };
const pluggySecret = secret();
/** O que nunca pode aparecer em resposta nem em log. */
export const FORBIDDEN = [
  keys.api, keys.bff, pluggySecret, "chave-falsa-da-pluggy", "111.222.333-96", "Pessoa Inventada",
  "aaaaaaaa-0000-4000-8000-000000000001", "dado interno da Pluggy",
];

// Só o que cada serviço precisa: nada do ambiente de quem roda o QA passa para o código testado.
const base = { PATH: process.env.PATH, TZ: "UTC", NODE_ENV: "production", LOG_LEVEL: "info", DOCS: "true" };
const services = {
  api: { dir: process.env.API_DIR, env: { ...base, PORT: PORTS.api, DATABASE_URL: process.env.DATABASE_URL, SERVICE_KEY: keys.api } },
  bff: { dir: process.env.BFF_DIR, env: { ...base, PORT: PORTS.bff, BANK_API_URL: `http://127.0.0.1:${PORTS.api}`, BANK_API_KEY: keys.api, APP_KEY: keys.bff } },
};
/** O BFF antigo entra com uma chave fixa. O novo pareia, e guarda os aparelhos em um banco só dele. */
export const HAS_PAIRING = existsSync(`${process.env.BFF_DIR}/src/commands/pair.ts`);
/** As rotas de categorias, contas fixas e lançamentos à mão. Os dois precisam ter: o outro pode estar em outra versão. */
export const HAS_CHOICES =
  existsSync(`${process.env.API_DIR}/src/routes/recurring-bills.ts`) && existsSync(`${process.env.BFF_DIR}/src/routes/changes.ts`);
const databases = [process.env.DATABASE_URL ?? ""];
if (HAS_PAIRING) {
  const url = new URL(databases[0]);
  url.pathname += "_bff";
  databases.push(url.href);
  services.bff.env.DATABASE_URL = url.href;
  delete services.bff.env.APP_KEY;
}
let isPaired = !HAS_PAIRING;
const running = {};
export let logs = "";

/** `isLogged` fica desligado nos comandos: eles mostram o código de propósito, e isso não é um vazamento. */
function run(dir, args, env, isLogged = true) {
  const child = spawn(process.execPath, args, { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => {
      output += chunk;
      if (isLogged) logs += chunk;
    });
  }
  const exit = new Promise((resolve) => child.once("close", (code, signal) => resolve(code ?? signal)));
  return { child, exit, output: () => output };
}

export async function start(name) {
  if (running[name]) return;
  const { dir, env } = services[name];
  const service = run(dir, ["src/server.ts"], env);
  running[name] = service;
  let exited = null;
  service.exit.then((code) => {
    exited = code;
  });
  for (let attempt = 0; attempt < 150; attempt++) {
    if (exited !== null) break;
    try {
      if ((await fetch(`http://127.0.0.1:${PORTS[name]}/health`)).ok) {
        if (name === "bff" && !isPaired) await pairForChecks();
        return;
      }
    } catch (error) {
      if (error instanceof PairingError) throw error;
      // Ainda subindo.
    }
    await sleep(100);
  }
  await stop(name);
  throw new Error(`O serviço ${name} não subiu:\n${service.output().slice(-1500)}`);
}

class PairingError extends Error {}

/** Roda um comando do BFF, como faz quem administra o servidor. */
export async function command(name, ...args) {
  const { child, exit, output } = run(services.bff.dir, [`src/commands/${name}.ts`, ...args], services.bff.env, false);
  const timer = setTimeout(() => child.kill("SIGKILL"), 30_000);
  const code = await exit;
  clearTimeout(timer);
  return { code, output: output() };
}

/** Abre um pareamento e devolve o código que o comando mostrou. */
export async function openPairing() {
  const { output } = await command("pair");
  const code = /[2-9A-Z]{4}(?:-[2-9A-Z]{4})+/.exec(output)?.[0];
  if (!code) throw new PairingError("O comando de parear não mostrou um código.");
  return code;
}

export const pair = (code, name = "QA") =>
  request("bff", "/v1/devices", { method: "POST", auth: "none", headers: { "content-type": "application/json" }, body: { code, name } });

async function pairForChecks() {
  const { status, json } = await pair(await openPairing());
  if (status !== 201 || !json?.token) throw new PairingError(`O pareamento respondeu ${status}.`);
  keys.bff = json.token;
  FORBIDDEN.push(json.token);
  isPaired = true;
}

/** Pede para fechar, como a hospedagem faz, e devolve o código de saída. */
export async function stop(name) {
  const service = running[name];
  if (!service) return null;
  delete running[name];
  service.child.kill("SIGTERM");
  const timer = setTimeout(() => service.child.kill("SIGKILL"), 10_000);
  const code = await service.exit;
  clearTimeout(timer);
  return code;
}

export async function sync(scenario = "normal") {
  const env = {
    ...services.api.env, QA_SCENARIO: scenario, PLUGGY_CLIENT_ID: "cliente", PLUGGY_CLIENT_SECRET: pluggySecret,
    PLUGGY_ITEM_IDS: "banco-a:aaaaaaaa-0000-4000-8000-000000000001,banco-b:bbbbbbbb-0000-4000-8000-000000000002",
  };
  const { child, exit, output } = run(services.api.dir, ["--import", FAKE_PLUGGY, "src/commands/sync.ts"], env);
  const timer = setTimeout(() => child.kill("SIGKILL"), 60_000);
  const code = await exit;
  clearTimeout(timer);
  return { code, output: output() };
}

/** `auth`: `valid`, `none`, `wrong` ou `other`, que é a chave do outro serviço. */
export async function request(name, path, { method = "GET", auth = "valid", token, headers = {}, body } = {}) {
  const other = name === "api" ? "bff" : "api";
  const key = token ?? { valid: keys[name], wrong: "x".repeat(48), other: keys[other] }[auth];
  const started = performance.now();
  // O endereço é montado como texto: `new URL` arrumaria um caminho estranho antes de ele chegar ao serviço.
  const response = await fetch(`http://127.0.0.1:${PORTS[name]}${path}`, {
    method, redirect: "manual", signal: AbortSignal.timeout(30_000),
    headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Nem toda resposta é JSON, e quem confere decide se isso é um problema.
  }
  return { status: response.status, ms: Math.round(performance.now() - started), text, json };
}

/** Apaga tudo que há no banco. O nome precisa dizer que é de QA: apontar para outro por engano seria perder dados. */
export async function emptyDatabase() {
  const [url] = databases;
  if (!/^\/bank_qa\w*$/.test(new URL(url).pathname)) throw new Error("O banco do QA precisa se chamar bank_qa.");
  const { default: pg } = await import(pathToFileURL(createRequire(`${services.api.dir}/package.json`).resolve("pg")).href);
  for (const connectionString of databases) {
    const client = new pg.Client({ connectionString });
    try {
      await client.connect();
    } catch (error) {
      // 3D000: o banco não existe. O dos aparelhos é criado aqui, a partir do principal.
      if (error.code !== "3D000" || connectionString === url) throw error;
      const main = new pg.Client({ connectionString: url });
      await main.connect();
      await main.query(`CREATE DATABASE "${new URL(connectionString).pathname.slice(1)}"`);
      await main.end();
      continue;
    }
    await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
    await client.end();
  }
  isPaired = !HAS_PAIRING;
}

export const stopAll = () => Promise.all(Object.keys(running).map(stop));
