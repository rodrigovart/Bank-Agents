#!/usr/bin/env python3
"""Monta o prompt da revisão de um servidor: a parte comum, a do projeto, a especialidade e as integrações.

Recebe PROJECT, PR e REPO pelo ambiente. Uma parte ou um valor que falta é erro: um agente com meia
instrução parece funcionar.
"""
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Uma integração nova ganha um arquivo em integrations/ e entra na lista de quem a usa.
INTEGRATIONS = {
    "api": ["servers/integrations/pluggy.md"],
    "bff": [],
}


def build(environment):
    project = environment["PROJECT"]
    names = ["review/prompt.md", f"servers/{project}/review.md", "servers/node.md", *INTEGRATIONS[project]]
    text = "\n".join((ROOT / name).read_text() for name in names)
    return re.sub(r"\{\{([A-Z_]+)\}\}", lambda match: environment[match.group(1)], text)


if __name__ == "__main__":
    print(build(os.environ))
