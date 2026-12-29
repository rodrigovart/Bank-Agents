// Executa os passos que o agente escreveu em steps.json e mostra o que cada um respondeu.
// O agente escreve dados, e não código: aqui só existem estas cinco ações.
import { readFile } from "node:fs/promises";
import { SCENARIOS } from "./scenarios.mjs";
import { emptyDatabase, HAS_PAIRING, openPairing, request, start, stop, stopAll, sync } from "./stack.mjs";

const MAX_STEPS = 60;
const MAX_TIMES = 50;
const MAX_TEXT = 3000;
const MAX_FULL_TEXT = 30_000;

function validate({ steps, ...options }) {
  const problems = [];
  const service = (value) => ["api", "bff"].includes(value);
  if (!Array.isArray(steps) || steps.length === 0) problems.push("`steps` precisa ser uma lista com ao menos um passo.");
  else if (steps.length > MAX_STEPS) problems.push(`No máximo ${MAX_STEPS} passos.`);
  else {
    steps.forEach((step, index) => {
      const say = (text) => problems.push(`Passo ${index + 1}: ${text}`);
      const actions = ["request", "sync", "stop", "start", "pair"].filter((name) => name in step);
      if (actions.length !== 1) say("use uma ação: `request`, `sync`, `stop`, `start` ou `pair`.");
      if ("pair" in step && (step.pair !== true || !HAS_PAIRING)) say("`pair` só aceita `true`, e o BFF precisa ter o pareamento.");
      if (step.request && (!service(step.request.service) || !String(step.request.path).startsWith("/")))
        say('`request` pede `service` ("api" ou "bff") e `path` começando com "/".');
      if ("sync" in step && !SCENARIOS.includes(step.sync)) say(`cenários: ${SCENARIOS.join(", ")}.`);
      for (const name of ["stop", "start"]) if (name in step && !service(step[name])) say('o serviço é "api" ou "bff".');
      if ("times" in step && !(Number.isInteger(step.times) && step.times >= 1 && step.times <= MAX_TIMES))
        say(`\`times\` vai de 1 a ${MAX_TIMES}.`);
    });
  }
  const unknown = Object.keys(options).filter((name) => name !== "empty");
  if (unknown.length) problems.push(`Opção desconhecida: ${unknown.join(", ")}.`);
  return problems;
}

/** O código do último `pair`. O agente escreve os passos antes de ele existir, e usa `{{code}}` no lugar. */
let code = "";

async function perform(step) {
  if (step.pair) {
    code = await openPairing();
    return `código: ${code}`;
  }
  if (step.stop) return `parou com código ${await stop(step.stop)}`;
  if (step.start) {
    await start(step.start);
    return "no ar";
  }
  const once = step.request
    ? async () => {
        const { service, path, ...options } = JSON.parse(JSON.stringify(step.request).replaceAll("{{code}}", code));
        const { status, ms, text } = await request(service, path, options);
        const limit = step.full ? MAX_FULL_TEXT : MAX_TEXT;
        return { label: `${status} em ${ms} ms`, text: text.length > limit ? `${text.slice(0, limit)}… (${text.length} caracteres)` : text };
      }
    : async () => {
        const { code, output } = await sync(step.sync);
        return { label: `terminou com código ${code}`, text: output.trim() };
      };
  // Repetição é sempre ao mesmo tempo: é assim que uma corrida aparece.
  const results = await Promise.all(Array.from({ length: step.times ?? 1 }, once));
  const different = new Map(results.map(({ text }) => [text, 0]));
  for (const { text } of results) different.set(text, different.get(text) + 1);
  const labels = results.map(({ label }) => label).join(", ");
  return [labels, ...[...different].map(([text, count]) => (results.length > 1 ? `[${count} vezes] ${text}` : text))].join("\n");
}

let plan;
try {
  plan = JSON.parse(await readFile(process.env.STEPS, "utf8"));
} catch (error) {
  console.log(`steps.json não pôde ser lido: ${error.message}`);
  process.exit(2);
}
const problems = plan && typeof plan === "object" ? validate(plan) : ["O arquivo precisa ter um objeto com `steps`."];
if (problems.length) {
  console.log(problems.join("\n"));
  process.exit(2);
}

try {
  await emptyDatabase();
  await start("api");
  await start("bff");
  if (!plan.empty) await sync();
  for (const [index, step] of plan.steps.entries()) {
    console.log(`\n### ${index + 1}. ${JSON.stringify(step)}`);
    try {
      console.log(await perform(step));
    } catch (error) {
      console.log(`Falhou: ${error.message}`);
    }
  }
} finally {
  await stopAll();
}
