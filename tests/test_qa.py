import importlib.util
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

QA = Path(__file__).resolve().parent.parent / "qa"
spec = importlib.util.spec_from_file_location("agent_report", QA / "agent-report.py")
agent_report = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent_report)

HEAD = "a" * 40
OK = {"what": "Tela", "result": "ok"}
# Responde como a API e anota o que foi escrito. Com FAIL_WRITE, recusa a escrita.
FAKE_GH = """#!/bin/bash
case "$*" in
  *"-X POST"*|*"-X PUT"*)
    [ -z "${FAIL_WRITE:-}" ] || exit 1
    echo "$*" >> "$FOLDER/calls" ;;
  *"/reviews?"*) cat "$FOLDER/reviews.json" ;;
  *) cat "$FOLDER/pr.json" ;;
esac
"""


def problem(existed_before=False):
    return {
        "title": "Texto cortado", "severity": "baixa", "steps": ["a"], "expected": "a", "actual": "a",
        "image": "", "existed_before": existed_before,
    }


def review(number, state, body="Revisei tudo.", user="github-actions[bot]"):
    return {"id": number, "state": state, "body": body, "user": {"login": user}}


class ReportTests(unittest.TestCase):
    """O relatório só libera a aprovação quando os testes e a análise dão certo."""

    def approved(self, title="✅ QA: os 3 testes de interface passaram", problems=(), checks=(OK,), output=None):
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "report.md").write_text(f"## {title}\n\n<!-- agente -->\n")
            result = {"summary": "a", "problems": list(problems), "failures": [], "checks": list(checks)}
            Path(folder, "agent.json").write_text(output or json.dumps({"structured_output": result}))
            agent_report.main(Path(folder, "agent.json"), folder)
            return Path(folder, "approved").exists()

    def test_approves_when_nothing_is_wrong(self):
        self.assertTrue(self.approved())

    def test_new_problem_is_not_approved(self):
        self.assertFalse(self.approved(problems=[problem()]))

    def test_problem_from_before_does_not_count(self):
        self.assertTrue(self.approved(problems=[problem(True)], checks=[{"what": "a", "result": "problema"}]))

    def test_check_with_a_problem_nobody_described_is_not_approved(self):
        self.assertFalse(self.approved(checks=[{"what": "a", "result": "problema"}]))

    def test_failed_tests_are_not_approved(self):
        self.assertFalse(self.approved(title="❌ QA: testes de interface com falha: 1 de 3"))
        self.assertFalse(self.approved(title="⚠️ QA: nenhum teste de interface rodou"))

    def test_unfinished_analysis_is_not_approved(self):
        self.assertFalse(self.approved(output="{}"))


class ApproveTests(unittest.TestCase):
    def run_script(self, reviews=(), approved=True, result="success", head=HEAD, report=True, **environment):
        with tempfile.TemporaryDirectory() as folder:
            gh = Path(folder, "gh")
            gh.write_text(FAKE_GH)
            gh.chmod(0o755)
            Path(folder, "reviews.json").write_text(json.dumps([list(reviews)]))
            Path(folder, "pr.json").write_text(json.dumps({"head": {"sha": head}}))
            if report:
                Path(folder, "report.md").touch()
            if approved:
                Path(folder, "approved").touch()
            done = subprocess.run(
                [QA / "approve.sh", folder], capture_output=True, text=True,
                env={**os.environ, "PATH": f"{folder}:{os.environ['PATH']}", "FOLDER": folder, "REPO": "dono/repo",
                     "PR": "3", "COMMIT": HEAD, "RESULT": result, **environment},
            )
            self.assertEqual(done.returncode, 0, done.stderr)
            calls = Path(folder, "calls")
            return calls.read_text() if calls.exists() else "", done.stdout

    def test_approves_the_tested_commit(self):
        calls, _ = self.run_script([review(1, "APPROVED")])
        self.assertIn("event=APPROVE", calls)
        self.assertIn(f"commit_id={HEAD}", calls)

    def test_never_hides_a_request_for_changes(self):
        calls, _ = self.run_script([review(1, "APPROVED"), review(2, "CHANGES_REQUESTED"), review(3, "COMMENTED")])
        self.assertEqual(calls, "")

    def test_request_for_changes_already_solved_does_not_count(self):
        calls, _ = self.run_script([review(1, "CHANGES_REQUESTED"), review(2, "APPROVED")])
        self.assertIn("event=APPROVE", calls)

    def test_old_approval_is_not_taken_as_the_answer_to_a_request(self):
        """A aprovação do próprio QA não prova que a revisão mudou de ideia."""
        calls, _ = self.run_script([review(1, "CHANGES_REQUESTED"), review(2, "APPROVED", "<!-- qa -->\nok")])
        self.assertNotIn("event=APPROVE", calls)

    def test_newer_commit_is_not_approved(self):
        calls, _ = self.run_script(head="b" * 40)
        self.assertEqual(calls, "")

    def test_failure_removes_only_its_own_approval(self):
        reviews = [review(1, "APPROVED"), review(2, "APPROVED", "<!-- qa -->\nok"),
                   review(3, "APPROVED", "<!-- qa -->\nok", user="alguem"), review(4, "DISMISSED", "<!-- qa -->\nok")]
        for environment in ({"approved": False}, {"result": "failure"}):
            with self.subTest(**environment):
                calls, _ = self.run_script(reviews, **environment)
                self.assertEqual(calls.count("dismissals"), 1)
                self.assertIn("reviews/2/dismissals", calls)
                self.assertNotIn("event=APPROVE", calls)

    def test_run_without_a_result_keeps_the_approval(self):
        """Faltar máquina não diz nada sobre o app."""
        calls, _ = self.run_script([review(2, "APPROVED", "<!-- qa -->\nok")], approved=False, report=False, result="failure")
        self.assertEqual(calls, "")

    def test_refused_approval_is_only_a_warning(self):
        _, output = self.run_script(FAIL_WRITE="1")
        self.assertIn("::warning::", output)


if __name__ == "__main__":
    unittest.main()
