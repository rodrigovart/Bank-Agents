/** O que a Pluggy falsa sabe imitar. Fica à parte porque carregar `fake-pluggy.mjs` já troca o `fetch`. */
export const SCENARIOS = [
  "normal", "bank_down", "needs_reconnection", "reconnected", "empty", "missing_transaction", "new_transaction",
  "malformed", "wrong_key",
];
