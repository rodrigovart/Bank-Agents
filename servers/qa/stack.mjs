// Sobe a Bank-API e o Bank-BFF de verdade, como em produção, com chaves novas a cada execução.
// API_DIR e BFF_DIR são as pastas dos projetos; DATABASE_URL é um banco vazio e descartável.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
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
const running = {};
export let logs = "";

function run(dir, args, env) {
  const child = spawn(process.execPath, args, { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => {
      output += chunk;
      logs += chunk;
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
      if ((await fetch(`http://127.0.0.1:${PORTS[name]}/health`)).ok) return;
    } catch {
      // Ainda subindo.
    }
    await sleep(100);
  }
  await stop(name);
  throw new Error(`O serviço ${name} não subiu:\n${service.output().slice(-1500)}`);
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
export async function request(name, path, { method = "GET", auth = "valid", headers = {}, body } = {}) {
  const other = name === "api" ? "bff" : "api";
  const key = { valid: keys[name], wrong: "x".repeat(48), other: keys[other] }[auth];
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
  const url = process.env.DATABASE_URL ?? "";
  if (!/^\/bank_qa\w*$/.test(new URL(url).pathname)) throw new Error("O banco do QA precisa se chamar bank_qa.");
  const { default: pg } = await import(pathToFileURL(createRequire(`${services.api.dir}/package.json`).resolve("pg")).href);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  await client.end();
}

export const stopAll = () => Promise.all(Object.keys(running).map(stop));
