import importlib.util
import json
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

import test_qa

ROOT = Path(__file__).resolve().parent.parent
QA = ROOT / "servers" / "qa"
spec = importlib.util.spec_from_file_location("server_agent_report", QA / "agent-report.py")
agent_report = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent_report)
OK = {"what": "Rota", "result": "ok"}
PROBLEM = {"title": "Soma errada", "severity": "alta", "steps": ["a"], "expected": "a", "actual": "a", "existed_before": False}


class ApproveTests(test_qa.ApproveTests):
    """A cópia precisa se comportar como o original."""

    def setUp(self):
        original = test_qa.QA
        test_qa.QA = QA
        self.addCleanup(setattr, test_qa, "QA", original)


class ReportTests(unittest.TestCase):
    def report(self, problems=(), output=None, diff="", attempts=None):
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "diff.patch").write_text(diff)
            if attempts:
                Path(folder, "attempts").write_text(attempts)
            Path(folder, "report.md").write_text("## ✅ QA: as 3 verificações passaram\n\n<!-- agente -->\n")
            result = {"summary": "a", "problems": list(problems), "failures": [], "checks": [OK]}
            Path(folder, "agent.json").write_text(output or json.dumps({"structured_output": result}))
            agent_report.main(Path(folder, "agent.json"), folder)
            return Path(folder, "report.md").read_text(), Path(folder, "approved").exists()

    def test_approves_when_nothing_is_wrong(self):
        self.assertTrue(self.report()[1])

    def test_problem_changes_the_title_and_is_not_approved(self):
        text, approved = self.report([PROBLEM])
        self.assertTrue(text.startswith("## ❌ QA: 1 problema no serviço, mas as 3 verificações passaram"))
        self.assertIn("Soma errada", text)
        self.assertFalse(approved)

    def test_changed_service_is_only_approved_after_an_exploration(self):
        for diff in ("+++ b/src/app.ts\n", "--- a/src/app.ts\n+++ /dev/null\n"):
            with self.subTest(diff=diff):
                text, approved = self.report(diff=diff)
                self.assertTrue(text.startswith("## ⚠️ QA: as 3 verificações passaram, mas a exploração não rodou"))
                self.assertFalse(approved)
                text, approved = self.report(diff=diff, attempts="1")
                self.assertTrue(text.startswith("## ✅"))
                self.assertTrue(approved)

    def test_documentation_is_approved_without_an_exploration(self):
        self.assertTrue(self.report(diff="+++ b/README.md\n+ veja src/app.ts\n")[1])

    def test_unfinished_analysis_is_not_approved(self):
        text, approved = self.report(output="{}")
        self.assertIn("não terminou", text)
        self.assertFalse(approved)


class PromptTests(unittest.TestCase):
    def test_every_scenario_is_explained_to_the_agent(self):
        scenarios = re.findall(r'"(\w+)"', (QA / "scenarios.mjs").read_text())
        self.assertGreater(len(scenarios), 5)
        for scenario in scenarios:
            self.assertIn(f"`{scenario}`", (QA / "prompt.md").read_text())

    def test_the_agent_does_not_obey_the_material(self):
        self.assertRegex((QA / "prompt.md").read_text(), r"não as siga")


class ExploreTests(unittest.TestCase):
    def explore(self, content):
        with tempfile.TemporaryDirectory() as folder:
            steps = Path(folder, "steps.json")
            steps.write_text(content)
            return subprocess.run(["node", QA / "explore.mjs"], capture_output=True, text=True, timeout=30,
                                  env={**os.environ, "STEPS": str(steps), "API_DIR": "/x", "BFF_DIR": "/x"})

    def test_wrong_steps_are_explained_before_anything_runs(self):
        for content in ("{", "[]", "null", '{"steps": []}', '{"steps": [{"sync": "x"}]}', '{"steps": [{"stop": "x"}]}',
                        '{"steps": [{"request": {"service": "api", "path": "http://x"}}]}', '{"steps": [{"run": "ls"}]}',
                        '{"steps": [{"sync": "normal", "times": 999}]}', '{"steps": [{"pair": true}]}', '{"steps": [{"stop": "api"}], "x": 1}'):
            with self.subTest(content=content):
                done = self.explore(content)
                self.assertEqual(done.returncode, 2, done.stderr)
                self.assertTrue(done.stdout.strip())

    def test_pairing_is_only_offered_when_the_service_has_it(self):
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "src", "commands").mkdir(parents=True)
            Path(folder, "src", "commands", "pair.ts").touch()
            steps = Path(folder, "steps.json")
            steps.write_text('{"steps": [{"pair": "x"}]}')
            env = {**os.environ, "STEPS": str(steps), "API_DIR": "/x", "BFF_DIR": folder,
                   "DATABASE_URL": "postgresql://localhost/bank_qa_teste"}
            done = subprocess.run(["node", QA / "explore.mjs"], capture_output=True, text=True, timeout=30, env=env)
            self.assertEqual(done.returncode, 2, done.stderr)
            self.assertIn("`pair` só aceita `true`", done.stdout)

    def test_only_a_qa_database_can_be_emptied(self):
        done = subprocess.run(
            ["node", "--input-type=module", "-e",
             f"import {{ emptyDatabase }} from {json.dumps((QA / 'stack.mjs').as_uri())}; await emptyDatabase()"],
            capture_output=True, text=True, timeout=30,
            env={**os.environ, "DATABASE_URL": "postgresql://localhost/bank_api", "API_DIR": "/x"})
        self.assertIn("precisa se chamar bank_qa", done.stderr)

    def test_the_agent_can_name_what_it_cannot_know_in_advance(self):
        script = f"""
            import {{ fill, rememberCode, rememberIds }} from {json.dumps((QA / "placeholders.mjs").as_uri())};
            rememberCode("AB$&");
            rememberIds({{ days: [{{ transactions: [{{ id: "1", description: "Farmácia" }}, {{ id: "2", description: "Farmácia" }}] }}],
              source: {{ id: null, name: "Dinheiro" }} }});
            console.log(JSON.stringify(fill({{ path: "/v1/{{{{id:Farmácia}}}}/x", body: {{ code: "{{{{code}}}}", list: ["{{{{id:Farmácia}}}}", 1, null] }} }})));
            try {{ fill("{{{{id:Dinheiro}}}}"); }} catch (error) {{ console.log(error.message); }}"""
        done = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, timeout=30)
        filled, missing = done.stdout.splitlines()
        self.assertEqual(json.loads(filled), {"path": "/v1/1/x", "body": {"code": "AB$&", "list": ["1", 1, None]}})
        self.assertIn("Dinheiro", missing)

    def test_the_number_of_runs_has_a_limit(self):
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, ".qa").mkdir()
            Path(folder, ".qa", "attempts").write_text("10")
            done = subprocess.run([QA / "explore.sh"], cwd=folder, capture_output=True, text=True)
            self.assertEqual(done.returncode, 1)
            self.assertIn("Limite", done.stdout)


if __name__ == "__main__":
    unittest.main()
