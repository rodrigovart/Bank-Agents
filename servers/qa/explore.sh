#!/bin/bash
# Executa os passos que o agente escreveu em .qa/explore/steps.json. É o único comando que ele pode rodar.
set -uo pipefail
limit=10
here=$(dirname "$0")
attempt=$(($(cat .qa/attempts 2> /dev/null || echo 0) + 1))
if [ "$attempt" -gt "$limit" ]; then
  echo "Limite de $limit execuções atingido. Conclua com o que já viu."
  exit 1
fi
echo "$attempt" > .qa/attempts
echo "Execução $attempt de $limit."
"$here/run.sh" explore.mjs 2>&1
