// O agente escreve os passos antes de eles rodarem. O que só existe depois, ele cita por um nome entre chaves.
let code = "";
const ids = new Map();

/** O código do último `pair`. */
export function rememberCode(value) {
  code = value;
}

/** Guarda o `id` de tudo que apareceu com um nome em uma resposta. */
export function rememberIds(value) {
  if (value === null || typeof value !== "object") return;
  const name = value.description ?? value.name;
  if (typeof value.id === "string" && typeof name === "string" && !ids.has(name)) ids.set(name, value.id);
  for (const child of Object.values(value)) rememberIds(child);
}

/** Troca `{{code}}` e `{{id:Nome}}` em qualquer texto do pedido. */
export function fill(value) {
  if (typeof value === "string") {
    return value.replaceAll("{{code}}", () => code).replace(/\{\{id:(.+?)\}\}/g, (_, name) => {
      if (!ids.has(name)) throw new Error(`Nenhuma resposta anterior trouxe um item chamado "${name}".`);
      return ids.get(name);
    });
  }
  if (Array.isArray(value)) return value.map(fill);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, fill(child)]));
}
