#!/bin/bash
# Roda checks.mjs ou explore.mjs em um contêiner sem internet, que enxerga só o banco de dados do QA.
# Uso: run.sh <script>. Recebe API_DIR, BFF_DIR e NODE_IMAGE pelo ambiente.
#
# O código do PR roda lá dentro: não vê os segredos do job, não escreve no disco e não alcança a rede.
set -euo pipefail
script="$1"
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p .qa/explore
docker run --rm --init --network container:qa-db --user "$(id -u):$(id -g)" \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges --memory 2g --pids-limit 256 \
  -v "$API_DIR:/api:ro" -v "$BFF_DIR:/bff:ro" -v "$here:/qa:ro" -v "$PWD/.qa/explore:/explore:ro" \
  -e API_DIR=/api -e BFF_DIR=/bff -e STEPS=/explore/steps.json \
  -e DATABASE_URL=postgresql://postgres@127.0.0.1:5432/bank_qa \
  "$NODE_IMAGE" node "/qa/$script"
