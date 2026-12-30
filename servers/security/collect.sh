#!/bin/bash
# Reúne em .security/ o que a conferência lê, e anota em missing.txt o que não rodou.
# Recebe GH_TOKEN e REPO pelo ambiente. Uso: collect.sh <pasta do CodeQL> <resposta do npm audit>
set -euo pipefail
mkdir -p .security/codeql
rm -f .security/missing.txt

for language in javascript actions; do
  if [ -s "$1/$language.sarif" ]; then
    cp "$1/$language.sarif" .security/codeql/
  else
    echo "CodeQL de $language" >> .security/missing.txt
  fi
done

# Com vulnerabilidade, o npm sai com erro mas responde. Sem rede, a resposta não tem a lista.
if jq -e 'has("vulnerabilities")' "$2" > /dev/null 2>&1; then
  cp "$2" .security/npm-audit.json
else
  echo "npm audit" >> .security/missing.txt
fi

gh api --paginate "repos/$REPO/issues?labels=security&state=all&per_page=100" \
  --jq '.[] | select(.pull_request == null) | {number, state, title, body}' | jq -s . > .security/issues.json
