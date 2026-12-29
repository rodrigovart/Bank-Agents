#!/usr/bin/env python3
"""Junta a análise do agente ao relatório do QA de servidor.

Uso: agent-report.py <saída do agente em JSON> <pasta do relatório>

Usa o do app, que já limpa o texto do modelo e decide a aprovação. Aqui só entra o que muda: não há
captura de tela, e o problema é no serviço.
"""
import importlib.util
import json
import sys
from pathlib import Path

spec = importlib.util.spec_from_file_location("app_report", Path(__file__).resolve().parents[2] / "qa" / "agent-report.py")
app_report = importlib.util.module_from_spec(spec)
spec.loader.exec_module(app_report)


def main(agent_output, report):
    output, path = Path(agent_output), Path(report, "report.md")
    try:
        content = json.loads(output.read_text())
        for problem in content["structured_output"]["problems"]:
            problem["image"] = ""
        output.write_text(json.dumps(content))
    except (OSError, ValueError, KeyError, TypeError):
        pass  # Análise que não terminou: o relatório do app já avisa.
    app_report.main(output, report)
    if path.exists():
        title, separator, body = path.read_text().partition("\n")
        path.write_text(title.replace(" no app, mas ", " no serviço, mas ") + separator + body)


if __name__ == "__main__":
    main(*sys.argv[1:])
