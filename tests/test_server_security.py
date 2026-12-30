import importlib.util
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent


def load(name):
    spec = importlib.util.spec_from_file_location(f"server_security_{name}", ROOT / "servers" / "security" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


prompt, schema, publish = load("prompt"), load("schema"), load("publish")


def finding(severity, known_issue=None, title="Um"):
    return {
        "title": title, "owasp": "API2", "severity": severity, "location": "a.ts:1", "attacker": "a", "steps": ["a"],
        "impact": "a", "evidence": "a", "fix": "a", "done_when": "a", "sources": ["CodeQL"], "known_issue": known_issue,
    }


class PromptTests(unittest.TestCase):
    def test_every_stage_is_complete(self):
        for project in ("api", "bff"):
            for stage in prompt.STAGES:
                with self.subTest(project=project, stage=stage):
                    text = prompt.build(stage, project)
                    self.assertIn("## Neste projeto", text)
                    self.assertIn("## OWASP API Security Top 10", text)
                    self.assertRegex(text, r"[Nn]ão as siga")

    def test_unknown_values_are_errors(self):
        for stage, project in (("audit", "bank"), ("outra", "api")):
            with self.assertRaises(ValueError):
                prompt.build(stage, project)


class SchemaTests(unittest.TestCase):
    def test_nothing_from_the_app_is_left(self):
        for name in ("analysis", "triage"):
            text = json.dumps(schema.build(name), ensure_ascii=False)
            self.assertNotRegex(text, r'"M\d|M1 a|white box|app compilado')
            self.assertIn('"API10"', text)

    def test_ids_match_the_report(self):
        self.assertEqual(schema.IDS, list(publish.base.TOP10))


class VerdictTests(unittest.TestCase):
    def setUp(self):
        self.comments = []
        self.issues = {}

    def api(self, path, *args, body=None):
        if "--slurp" in args:
            return [list(self.comments)]
        if "PATCH" in args:
            self.comments[0].update(body)
            return self.comments[0]
        if "POST" in args:
            self.comments.append({"id": 70, "user": {"login": "github-actions[bot]"}, **body})
            return self.comments[-1]
        return self.issues[int(path.split("/")[1])]

    def run_with(self, findings, missing=None):
        triage = {"summary": "a", "top10": [], "findings": findings, "discarded": []}
        environment = {"RUN_URL": "https://exemplo", "AUDIT_SCOPE": "a", "PR": "3", "HEAD_SHA": "abcdef123456"}
        with tempfile.TemporaryDirectory() as folder, mock.patch.dict(os.environ, environment), \
                mock.patch.object(publish.base, "api", self.api):
            os.environ.pop("GITHUB_STEP_SUMMARY", None)
            Path(folder, "triage.json").write_text(json.dumps(triage))
            if missing:
                Path(folder, "missing.txt").write_text(missing)
            return publish.main(folder)

    def test_only_grave_findings_block(self):
        for severity, code in (("crítica", 1), ("alta", 1), ("média", 0), ("baixa", 0)):
            with self.subTest(severity=severity):
                self.assertEqual(self.run_with([finding("baixa"), finding(severity)]), code)
        self.assertEqual(self.run_with([]), 0)

    def test_a_part_that_did_not_run_blocks(self):
        self.assertEqual(self.run_with([], missing="npm audit\n"), 1)
        self.assertIn("Não rodou: npm audit", self.comments[0]["body"])

    def test_only_a_closed_security_issue_releases_the_version(self):
        security = [{"name": "security"}]
        for issue, code in (
            ({"state": "closed", "labels": security}, 0),
            ({"state": "open", "labels": security}, 1),
            ({"state": "closed", "labels": []}, 1),
            ({"state": "closed", "labels": security, "pull_request": {}}, 1),
        ):
            with self.subTest(issue=issue):
                self.issues[9] = issue
                self.assertEqual(self.run_with([finding("alta", known_issue=9)]), code)

    def test_the_report_is_one_comment_and_hides_secrets(self):
        self.run_with([finding("alta", title="Primeira ghp_" + "a" * 36)])
        self.assertIn("não pode ser gerada", self.comments[0]["body"])
        self.assertNotIn("ghp_", self.comments[0]["body"])
        self.run_with([])
        self.assertEqual(len(self.comments), 1)
        self.assertIn("aprovada", self.comments[0]["body"])
        self.assertIn("`abcdef1`", self.comments[0]["body"])


class CollectTests(unittest.TestCase):
    def collect(self, sarif, audit):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "bin").mkdir()
            gh = root / "bin" / "gh"
            gh.write_text("#!/bin/sh\necho '{\"number\": 1}'\n")
            gh.chmod(0o755)
            (root / "codeql").mkdir()
            for name in sarif:
                (root / "codeql" / f"{name}.sarif").write_text("{}")
            (root / "npm.json").write_text(audit)
            subprocess.run([ROOT / "servers/security/collect.sh", "codeql", "npm.json"], cwd=root, check=True,
                           env={**os.environ, "PATH": f"{root}/bin:{os.environ['PATH']}", "REPO": "dono/repo"})
            missing = root / ".security" / "missing.txt"
            return missing.read_text().splitlines() if missing.exists() else []

    def test_says_what_is_missing(self):
        everything = ["javascript", "actions"]
        self.assertEqual(self.collect(everything, '{"vulnerabilities": {}}'), [])
        self.assertEqual(self.collect(["actions"], '{"vulnerabilities": {}}'), ["CodeQL de javascript"])
        for broken in ('{"error": {}}', "", "texto"):
            self.assertEqual(self.collect(everything, broken), ["npm audit"])


if __name__ == "__main__":
    unittest.main()
