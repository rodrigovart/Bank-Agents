#!/bin/bash
# Baixa em .design-system a versão publicada do design system que o projeto usa, para a revisão saber
# quais componentes existem. Vem da `master` dele, e não do código analisado: um PR esconderia o componente que não usou.
# Recebe PROJECT pelo ambiente. Projeto sem DESIGN_SYSTEM no project.env não tem o que baixar.
set -euo pipefail
repo=$(sed -n 's/^DESIGN_SYSTEM=//p' "$(dirname "$0")/projects/$PROJECT/project.env")
rm -rf .design-system
[ -n "$repo" ] || exit 0
git clone --quiet --depth 1 --branch master "https://github.com/$repo.git" .design-system
ls .design-system/Sources/*/Components/*.swift > /dev/null || { echo "::error::Nenhum componente encontrado em $repo."; exit 1; }
