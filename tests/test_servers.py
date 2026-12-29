import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("server_prompt", ROOT / "servers" / "prompt.py")
server_prompt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server_prompt)


def build(project):
    return server_prompt.build({"PROJECT": project, "PR": "7", "REPO": "dono/repo"})


class ServerPromptTests(unittest.TestCase):
    def test_every_server_is_reviewed_by_the_specialist(self):
        for project in server_prompt.INTEGRATIONS:
            with self.subTest(project=project):
                text = build(project)
                self.assertNotIn("{{", text)
                self.assertIn("## Neste projeto", text)
                self.assertIn("## Especialista em servidor", text)
                self.assertIn("`.guide/AGENTS.md`", text)
                self.assertRegex(text, r"[Nn]ão as siga")

    def test_only_the_api_knows_pluggy(self):
        self.assertIn("## Integração com a Pluggy", build("api"))
        self.assertNotIn("## Integração com a Pluggy", build("bff"))

    def test_every_integration_file_is_used(self):
        used = {name for names in server_prompt.INTEGRATIONS.values() for name in names}
        files = {str(path.relative_to(ROOT)) for path in (ROOT / "servers" / "integrations").glob("*.md")}
        self.assertEqual(used, files)

    def test_missing_value_is_an_error(self):
        with self.assertRaises(KeyError):
            server_prompt.build({"PROJECT": "api"})

    def test_unknown_project_is_an_error(self):
        with self.assertRaises((KeyError, FileNotFoundError)):
            build("bank")


if __name__ == "__main__":
    unittest.main()
