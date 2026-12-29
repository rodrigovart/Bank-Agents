#!/bin/bash
# Cópia do approve.sh do app, com outro texto: uma correção em um vai para o outro.
# Aprova o PR quando as verificações passaram e a análise não achou problema novo. Se o QA encontrou algo,
# retira a aprovação que ele deu antes.
# Uso: approve.sh <pasta do relatório>. Recebe GH_TOKEN, REPO, PR, COMMIT e RESULT (o resultado do
# job de testes) pelo ambiente.
set -euo pipefail

report="$1"
marker="<!-- qa -->"

# Sem relatório, a preparação da máquina parou: isso não diz nada sobre o serviço.
if [ ! -f "$report/report.md" ]; then
  echo "Sem resultado de testes: a aprovação fica como está."
  exit 0
fi

reviews=$(gh api --paginate --slurp "repos/$REPO/pulls/$PR/reviews?per_page=100" |
  jq '[.[][] | select(.user.login == "github-actions[bot]")]')

if [ "$RESULT" != success ] || [ ! -f "$report/approved" ]; then
  echo "O QA não aprovou este PR. O motivo está no comentário."
  jq -r --arg marker "$marker" \
    '.[] | select(.state == "APPROVED" and (.body | startswith($marker))) | .id' <<< "$reviews" |
    while read -r id; do
      gh api -X PUT "repos/$REPO/pulls/$PR/reviews/$id/dismissals" --silent \
        -f message="O QA rodou de novo e encontrou algo a corrigir." < /dev/null ||
        echo "::warning::A aprovação anterior do QA não foi retirada."
    done
  exit 0
fi

# O teste valeu para um commit. Se já existe outro, ele ainda não foi testado.
head=$(gh api "repos/$REPO/pulls/$PR" | jq -r .head.sha)
if [ "$head" != "$COMMIT" ]; then
  echo "::notice::O PR recebeu commits depois do teste. Ponha a label qa para testar de novo."
  exit 0
fi

# A revisão usa o mesmo usuário, e o GitHub só mostra a última avaliação de cada um: aprovar agora
# esconderia o pedido de mudança.
last=$(jq -r --arg marker "$marker" \
  '[.[] | select((.state == "APPROVED" or .state == "CHANGES_REQUESTED") and (.body | startswith($marker) | not))]
   | last | .state // empty' <<< "$reviews")
if [ "$last" = CHANGES_REQUESTED ]; then
  echo "::notice::O QA passou, mas a revisão pediu mudanças. A aprovação fica para depois delas."
  exit 0
fi

gh api -X POST "repos/$REPO/pulls/$PR/reviews" --silent -f event=APPROVE -f commit_id="$COMMIT" \
  -f body="$marker
✅ **QA aprovado.** As verificações passaram, e a análise não encontrou problema novo no commit ${COMMIT:0:7}. Os detalhes estão no comentário do QA." ||
  echo "::warning::O GitHub recusou a aprovação. Confira Settings > Actions > General > Workflow permissions."
