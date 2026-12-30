#!/usr/bin/env python3
"""Monta o prompt da auditoria de um servidor. Uso: prompt.py <audit|triage>. Recebe PROJECT pelo ambiente.

Uma parte que falta é erro: um agente com meia instrução parece funcionar.
"""
import os
import sys
from pathlib import Path

SERVERS = Path(__file__).resolve().parent.parent
STAGES = ("audit", "triage")


def build(stage, project):
    if stage not in STAGES or project not in ("api", "bff"):
        raise ValueError(f"Etapa ou projeto desconhecido: {stage}, {project}")
    names = [f"security/{stage}.md", f"{project}/security.md", "security/top10.md"]
    return "\n".join((SERVERS / name).read_text() for name in names)


if __name__ == "__main__":
    print(build(sys.argv[1], os.environ["PROJECT"]))
