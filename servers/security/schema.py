#!/usr/bin/env python3
"""Escreve o formato da resposta: o mesmo da auditoria do app, com os itens do OWASP para APIs.

Uso: schema.py <analysis|triage>.
"""
import json
import sys
from pathlib import Path

FOLDER = Path(__file__).resolve().parent.parent.parent / "security"
IDS = [f"API{number}" for number in range(1, 11)]
SOURCES = ["análise do código", "CodeQL", "npm audit"]


def adapt(node):
    if isinstance(node, list):
        return [adapt(item) for item in node]
    if not isinstance(node, dict):
        return node
    if "M1" in node.get("enum", []):
        return {**node, "enum": IDS}
    if "white box" in node.get("enum", []):
        return {**node, "enum": SOURCES}
    return {key: adapt(value) for key, value in node.items()}


def build(name):
    text = (FOLDER / f"{name}.schema.json").read_text()
    text = text.replace("de M1 a M10", "de API1 a API10").replace(", ou onde aparece no app compilado", "")
    return adapt(json.loads(text))


if __name__ == "__main__":
    print(json.dumps(build(sys.argv[1]), ensure_ascii=False))
