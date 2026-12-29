#!/usr/bin/env python3
"""Monta o prompt de um agente: a parte comum, a parte do projeto e os valores do ambiente.

Uso: prompt.py <agente>. Recebe PROJECT, e o que o texto pedir em {{NOME}}, pelo ambiente.
Uma parte ou um valor que falta é erro: um agente com meia instrução parece funcionar.
"""
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
AUDIT = ["security/top10.md", "projects/{project}/security.md"]
PROMPTS = {
    "review": ["review/prompt.md", "projects/{project}/review.md"],
    "qa": ["qa/prompt.md", "projects/{project}/qa.md"],
    "white-box": ["projects/{project}/white-box.md", *AUDIT],
    "black-box": ["projects/{project}/black-box.md", *AUDIT],
    "dynamic-white-box": ["projects/{project}/dynamic-white-box.md", "projects/{project}/dynamic.md", *AUDIT],
    "dynamic-black-box": ["projects/{project}/dynamic-black-box.md", "projects/{project}/dynamic.md", *AUDIT],
    "triage": ["security/triage.md", *AUDIT],
}


def extra_parts(project):
    """Especialidades e integrações que a revisão do projeto usa: PARTS, no project.env."""
    lines = (ROOT / "projects" / project / "project.env").read_text().splitlines()
    return next((line.removeprefix("PARTS=").split() for line in lines if line.startswith("PARTS=")), [])


def build(agent, environment):
    project = environment["PROJECT"]
    names = [part.format(project=project) for part in PROMPTS[agent]]
    if agent == "review":
        names += extra_parts(project)
    parts = [ROOT / name for name in names]
    text = "\n".join(part.read_text() for part in parts)
    return re.sub(r"\{\{([A-Z_]+)\}\}", lambda match: environment[match.group(1)], text)


if __name__ == "__main__":
    print(build(sys.argv[1], os.environ))
