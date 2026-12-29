#!/bin/bash
# Publica o relatório do QA de servidor no PR: atualiza o comentário anterior ou cria um.
# Uso: publish.sh <pasta do relatório>. Recebe GH_TOKEN, REPO, PR e COMMIT pelo ambiente.
set -euo pipefail

report="$1"
marker="<!-- qa -->"
body=$(mktemp)
{
  echo "$marker"
  if [ -f "$report/report.md" ]; then
    cat "$report/report.md"
  else
    printf '## ⚠️ QA: as verificações não rodaram\n\nA instalação ou a preparação da máquina falhou. O motivo está na execução.\n\n'
  fi
  echo "Commit ${COMMIT:0:7} · [ver a execução](https://github.com/$REPO/actions/runs/${GITHUB_RUN_ID:-0}) · para rodar de novo, ponha a label \`qa\`."
} > "$body"

comment=$(gh api --paginate --slurp "repos/$REPO/issues/$PR/comments?per_page=100" | jq -r --arg marker "$marker" \
  '[.[][] | select(.user.login == "github-actions[bot]" and (.body | startswith($marker)))] | last | .id // empty')
if [ -n "$comment" ]; then
  gh api -X PATCH "repos/$REPO/issues/comments/$comment" -F body=@"$body" --jq .html_url
else
  gh api "repos/$REPO/issues/$PR/comments" -F body=@"$body" --jq .html_url
fi
