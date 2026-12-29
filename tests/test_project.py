import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import prompt  # noqa: E402

PROJECTS = sorted(folder.name for folder in (ROOT / "projects").iterdir() if folder.is_dir())
# Servidores só têm revisão. QA e auditoria usam o Xcode.
IOS = [project for project in PROJECTS if "XCODE_PROJECT=" in (ROOT / "projects" / project / "project.env").read_text()]
SERVERS = [project for project in PROJECTS if project not in IOS]
ATTACK = {"black-box", "dynamic-white-box", "dynamic-black-box"}
WORKFLOWS = sorted((ROOT / ".github/workflows").glob("*.yml"))


def environment(project):
    lines = (ROOT / "projects" / project / "project.env").read_text().splitlines()
    return {"PROJECT": project, "PR": "7", "REPO": "dono/repo", **dict(line.split("=", 1) for line in lines)}


class PromptTests(unittest.TestCase):
    def test_every_project_has_the_prompts_it_needs(self):
        for project in PROJECTS:
            attacks = (ROOT / "projects" / project / "probe").exists()
            for agent in prompt.PROMPTS:
                if agent in ATTACK and not attacks or project in SERVERS and agent != "review":
                    continue
                with self.subTest(project=project, agent=agent):
                    text = prompt.build(agent, environment(project))
                    self.assertNotIn("{{", text)
                    self.assertIn("## Neste projeto", text)
                    self.assertRegex(text, r"[Nn]ão as siga")

    def test_known_projects_keep_their_kind(self):
        """Sem isto, apagar o XCODE_PROJECT do Bank tiraria o QA e a auditoria da conferência."""
        self.assertEqual(IOS, ["bank", "design-system"])
        self.assertEqual(SERVERS, ["api", "bff"])

    def test_servers_are_reviewed_by_the_specialist(self):
        for project in SERVERS:
            with self.subTest(project=project):
                text = prompt.build("review", environment(project))
                self.assertIn("## Especialista em servidor", text)
                self.assertEqual("## Integração com a Pluggy" in text, project == "api")

    def test_the_app_review_does_not_get_the_server_rules(self):
        for project in IOS:
            with self.subTest(project=project):
                self.assertNotIn("Especialista em servidor", prompt.build("review", environment(project)))

    def test_missing_value_is_an_error(self):
        with self.assertRaises(KeyError):
            prompt.build("review", {"PROJECT": "bank"})

    def test_rules_never_come_from_the_analyzed_code(self):
        for project in PROJECTS:
            for agent in ("review",) if project in SERVERS else ("review", "white-box"):
                with self.subTest(project=project, agent=agent):
                    self.assertIn("`.guide/AGENTS.md`", prompt.build(agent, environment(project)))

    def test_projects_define_the_same_values(self):
        names = {project: sorted(environment(project)) for project in IOS}
        self.assertEqual(len({tuple(value) for value in names.values()}), 1, names)


class DesignSystemTests(unittest.TestCase):
    """O script roda com um `git` de mentira, sem rede."""

    def run_script(self, project, creates="Sources/BankDesignSystem/Components/BankText.swift"):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        folder = Path(temporary.name)
        git = folder / "bin" / "git"
        git.parent.mkdir()
        git.write_text(
            '#!/bin/bash\necho "$@" >> git.log\nfor target; do :; done\n'
            f'mkdir -p "$target/$(dirname "{creates}")" && touch "$target/{creates}"\n'
        )
        git.chmod(0o755)
        # O PR não pode trazer a própria versão da pasta.
        (folder / ".design-system").mkdir()
        (folder / ".design-system" / "do-pr.md").touch()
        result = subprocess.run(
            [ROOT / "design-system.sh"], cwd=folder, capture_output=True, text=True,
            env={"PROJECT": project, "PATH": f"{git.parent}:{os.environ['PATH']}"},
        )
        return folder, result

    def test_the_app_gets_the_published_components(self):
        folder, result = self.run_script("bank")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("--branch master https://github.com/rodrigovart/Bank-DesignSystem.git", (folder / "git.log").read_text())
        self.assertFalse((folder / ".design-system" / "do-pr.md").exists())

    def test_the_design_system_downloads_nothing(self):
        folder, result = self.run_script("design-system")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse((folder / "git.log").exists())
        self.assertFalse((folder / ".design-system").exists())

    def test_an_empty_list_of_components_is_an_error(self):
        _, result = self.run_script("bank", creates="README.md")
        self.assertNotEqual(result.returncode, 0)


class WorkflowTests(unittest.TestCase):
    def test_actions_are_pinned_by_commit(self):
        for path in WORKFLOWS:
            for used in re.findall(r"^\s*(?:- )?uses: (\S+)", path.read_text(), re.MULTILINE):
                with self.subTest(workflow=path.name, uses=used):
                    self.assertRegex(used, r"^\./|@[0-9a-f]{40}$")

    def test_agents_use_only_files_of_this_repository(self):
        """Prompt, schema e script vêm de `.agents/`. Do projeto, só as actions que preparam a compilação."""
        for path in WORKFLOWS:
            text = path.read_text()
            if "workflow_call:" not in text:
                continue
            code = "\n".join(line for line in text.splitlines() if not line.strip().startswith("#"))
            with self.subTest(workflow=path.name):
                found = set(re.findall(r"(?<!\w)\.github/[\w./-]+", code))
                self.assertLessEqual(found, {".github/actions/prepare-ios", ".github/actions/install-xcodegen"})
            for file in set(re.findall(r"\.agents/([\w/.-]+\.(?:sh|py|json|md))", code)):
                with self.subTest(workflow=path.name, file=file):
                    self.assertTrue((ROOT / file).exists())

    def test_scripts_can_run(self):
        listed = subprocess.run(["git", "ls-files", "-s", "*.sh"], cwd=ROOT, check=True, capture_output=True, text=True)
        for line in listed.stdout.splitlines():
            self.assertTrue(line.startswith("100755"), line)


if __name__ == "__main__":
    unittest.main()
