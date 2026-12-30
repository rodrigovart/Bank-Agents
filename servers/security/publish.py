#!/usr/bin/env python3
"""Comenta o relatório da auditoria no PR da versão e decide se ela passa.

Uso: publish.py <pasta com triage.json e, se algo faltou, missing.txt>. Recebe GH_TOKEN, REPO, PR, HEAD_SHA,
RUN_URL e AUDIT_SCOPE pelo ambiente. Sai com erro se a versão não pode ser gerada.
"""
import importlib.util
import json
import os
import sys
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "app_publish", Path(__file__).resolve().parent.parent.parent / "security" / "publish.py")
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
base.TOP10_NAME = "OWASP API Security Top 10"
base.TOP10 = {
    "API1": "Acesso a objeto de outro", "API2": "Autenticação", "API3": "Campos a mais",
    "API4": "Consumo sem limite", "API5": "Função de outro papel", "API6": "Fluxo sensível",
    "API7": "Chamada forjada pelo servidor", "API8": "Configuração insegura", "API9": "Rotas esquecidas",
    "API10": "Confiança em terceiro",
}
GRAVE = ("crítica", "alta")


def accepted_issues(findings):
    """Das issues citadas, as que o dono fechou. O estado vem do GitHub, e não do agente."""
    accepted = set()
    for number in {finding["known_issue"] for finding in findings if finding["known_issue"]}:
        issue = base.api(f"issues/{int(number)}")
        labels = [label["name"] for label in issue["labels"]]
        if issue["state"] == "closed" and "security" in labels and "pull_request" not in issue:
            accepted.add(number)
    return accepted


def reasons_to_block(triage, missing, accepted):
    reasons = [f"Achado de gravidade {f['severity']}: {base.text(f['title'])}" for f in triage["findings"]
               if f["severity"] in GRAVE and f["known_issue"] not in accepted]
    return reasons + [f"Não rodou: {base.text(part)}" for part in missing]


def main(folder):
    triage = json.loads(Path(folder, "triage.json").read_text())
    missing_file = Path(folder, "missing.txt")
    missing = missing_file.read_text().splitlines() if missing_file.exists() else []
    findings = sorted(triage["findings"], key=lambda finding: base.SEVERITIES.index(finding["severity"]))
    accepted = accepted_issues(findings)
    reasons = reasons_to_block(triage, missing, accepted)

    title = "❌ Auditoria de segurança: a versão não pode ser gerada" if reasons else "✅ Auditoria de segurança aprovada"
    reported = []
    for finding in findings:
        note = f"\n\nJá decidido na issue {finding['known_issue']}, fechada." if finding["known_issue"] in accepted else ""
        reported.append(f"### {base.text(finding['title'])}{note}\n\n{base.finding_body(finding)}")
    body = "\n".join([
        base.AUDIT_MARKER, f"## {title}", "", f"Commit auditado: `{os.environ['HEAD_SHA'][:7]}`.", "",
        *[f"- {reason}" for reason in reasons], "",
        *base.audit_lines(triage, reported or ["Nenhum achado."]),
    ])
    pull_request = os.environ["PR"]
    comments = base.read_all(f"issues/{pull_request}/comments?per_page=100")
    base.upsert(comments, f"issues/{pull_request}/comments", "issues/comments/{0[id]}", base.AUDIT_MARKER,
                {"body": body[:65000]})
    with open(os.environ.get("GITHUB_STEP_SUMMARY", os.devnull), "a") as file:
        file.write(body + "\n")
    return 1 if reasons else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
