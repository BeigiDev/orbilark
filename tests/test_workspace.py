"""Run from the root with python3 tests/test_workspace.py."""

from contextlib import closing
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]


class Workspace(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.workspace = Path(tmp.name)
        self.dashboard = self.workspace / "data"
        self.atlas = self.workspace / "rag/data"
        self.dashboard.mkdir()
        self.atlas.mkdir(parents=True)
        for directory, name, schemas in [
            (self.dashboard, "rove", ["server/schema", "server/verticals", "server/multilingual"]),
            (self.atlas, "atlas", ["rag/server/schema"]),
        ]:
            db = sqlite3.connect(directory / (name + ".sqlite"))
            self.addCleanup(db.close)
            for schema in schemas:
                db.executescript((ROOT / (schema + ".sql")).read_text(encoding="utf-8"))
            db.execute("PRAGMA journal_mode=WAL")
            if name == "rove":
                db.execute("INSERT INTO jobs(firstSeen, saved, notes) VALUES('2026',1,'saved note')")
            else:
                db.execute("PRAGMA user_version=3")
                db.execute("INSERT INTO chats(title,updated) VALUES('Conversation','2026')")
            db.commit()
        self.zip = self.workspace / "workspace.zip"
        self.target = self.workspace / "recovered"
        self.target.mkdir()

    def cli(self, op, success=True):
        result = subprocess.run(
            [sys.executable, ROOT / "scripts/workspace.py", op, self.zip,
             "--dashboard-dir", "data", "--atlas-dir", "rag/data"],
            cwd=self.target if op == "restore" else self.workspace,
            text=True, capture_output=True,
        )
        self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)

    def test_round_trip_includes_live_wal_and_excludes_secrets(self):
        (self.dashboard / "key.env").write_text("private")
        self.cli("backup")
        self.cli("verify")
        self.cli("backup", False)
        with ZipFile(self.zip) as bundle:
            self.assertCountEqual(bundle.namelist(), ["manifest.json", "rove.sqlite", "atlas.sqlite"])
        self.cli("restore")
        self.cli("restore", False)
        with closing(sqlite3.connect(self.target / "data/rove.sqlite")) as db:
            self.assertEqual(db.execute("SELECT saved,notes FROM jobs").fetchall(), [(1, "saved note")])
        with closing(sqlite3.connect(self.target / "rag/data/atlas.sqlite")) as db:
            self.assertEqual(db.execute("SELECT title FROM chats").fetchall(), [("Conversation",)])

    def test_corruption_and_traversal_are_rejected_before_publication(self):
        self.cli("backup")
        with ZipFile(self.zip) as bundle:
            content = {name: bundle.read(name) for name in bundle.namelist()}
        manifest = json.loads(content["manifest.json"])
        manifest["files"]["atlas.sqlite"]["sha256"] = "0" * 64
        content["manifest.json"] = json.dumps(manifest)
        with ZipFile(self.zip, "w") as bundle:
            for name, value in content.items():
                bundle.writestr(name, value)
        self.cli("verify", False)
        self.cli("restore", False)
        self.assertFalse((self.target / "data/rove.sqlite").exists())
        with ZipFile(self.zip, "a") as bundle:
            bundle.writestr("../bad", "unexpected")
        self.cli("restore", False)
        self.assertFalse((self.workspace / "bad").exists())

    def test_stale_sidecars_prevent_partial_restore(self):
        self.cli("backup")
        stale = self.target / "rag/data/atlas.sqlite-wal"
        stale.parent.mkdir(parents=True)
        stale.write_text("stale")
        self.cli("restore", False)
        self.assertEqual(stale.read_text(), "stale")
        self.assertFalse((self.target / "data/rove.sqlite").exists())


if __name__ == "__main__":
    unittest.main()
