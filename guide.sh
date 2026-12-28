#!/bin/bash
# Guarda em .guide/AGENTS.md as regras do projeto, lidas da `develop`.
# As do código analisado não servem: um PR mudaria as regras que o julgam.
# Recebe GH_TOKEN e REPO pelo ambiente.
set -euo pipefail
rm -rf .guide
mkdir .guide
gh api -H "Accept: application/vnd.github.raw+json" "repos/$REPO/contents/AGENTS.md?ref=develop" > .guide/AGENTS.md
[ -s .guide/AGENTS.md ] || { echo "::error::O AGENTS.md da develop está vazio."; exit 1; }
