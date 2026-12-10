"""DP-014: seed safety and architecture sync checks.

Runs with ``python3 -m unittest scripts/tests/test_seed_supabase.py`` (or pytest
when available); the website has no pytest dependency of its own.
"""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS_DIR))

import seed_supabase  # noqa: E402
import sync_graph_with_code  # noqa: E402


class SeedSafetyTests(unittest.TestCase):
    def test_intake_defaults_do_not_overwrite_custom_values(self):
        resume = {"intake": {"engines": ["custom-engine"], "custom": True}}
        defaults = {"engines": ["default-engine"], "newField": 42}

        merged = seed_supabase.merge_intake_defaults(resume, defaults)

        self.assertEqual(merged["engines"], ["custom-engine"])
        self.assertTrue(merged["custom"])
        self.assertEqual(merged["newField"], 42)

    def test_intake_defaults_seed_when_absent(self):
        resume = {}
        merged = seed_supabase.merge_intake_defaults(resume, {"goals": ["a"]})
        self.assertEqual(merged, {"goals": ["a"]})
        self.assertIs(resume["intake"], merged)

    def test_parse_failure_never_clears_certificates(self):
        calls = []
        with (
            patch.object(seed_supabase, "upsert", side_effect=lambda *a: calls.append("upsert")),
            patch.object(seed_supabase, "clear_table", side_effect=lambda *a: calls.append("clear")),
        ):
            seed_supabase.sync_certificates([], parsed_ok=False)

        self.assertEqual(calls, [])

    def test_explicitly_empty_certificates_clear(self):
        calls = []
        with (
            patch.object(seed_supabase, "upsert", side_effect=lambda *a: calls.append("upsert")),
            patch.object(seed_supabase, "clear_table", side_effect=lambda *a: calls.append("clear")),
        ):
            seed_supabase.sync_certificates([], parsed_ok=True)

        self.assertEqual(calls, ["clear"])

    def test_valid_certificates_upsert_without_clearing(self):
        calls = []
        with (
            patch.object(seed_supabase, "upsert", side_effect=lambda *a: calls.append("upsert")),
            patch.object(seed_supabase, "clear_table", side_effect=lambda *a: calls.append("clear")),
        ):
            seed_supabase.sync_certificates([{"slug": "c1"}], parsed_ok=True)

        self.assertEqual(calls, ["upsert"])

    def test_bad_certificate_json_is_reported_as_unparsed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "src" / "data").mkdir(parents=True)
            (root / "src" / "data" / "certificates.json").write_text(
                "{not json", encoding="utf-8"
            )
            rows, ok = seed_supabase.load_certificates(str(root))

        self.assertEqual(rows, [])
        self.assertFalse(ok)

    def test_sync_key_has_no_hardcoded_fallback(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("SYNC_API_KEY", None)
            with self.assertRaises(RuntimeError):
                seed_supabase.require_sync_api_key()

        with patch.dict(os.environ, {"SYNC_API_KEY": "real-secret"}):
            self.assertEqual(seed_supabase.require_sync_api_key(), "real-secret")


class GraphSyncSafetyTests(unittest.TestCase):
    def test_empty_inventory_fails(self):
        with self.assertRaises(SystemExit) as ctx:
            sync_graph_with_code.verify_inventory([], ["/api/x"])
        self.assertNotEqual(ctx.exception.code, 0)

        with self.assertRaises(SystemExit):
            sync_graph_with_code.verify_inventory(["/"], [])

    def test_paths_are_derived_from_the_script(self):
        expected = Path(sync_graph_with_code.__file__).resolve().parents[1]
        self.assertEqual(sync_graph_with_code.WEBSITE_DIR, expected)
        source = Path(sync_graph_with_code.__file__).read_text(encoding="utf-8")
        self.assertNotIn("/Users/", source)

    def test_repository_inventory_is_not_empty(self):
        app_routes = sync_graph_with_code.scan_app_routes()
        api_routes = sync_graph_with_code.scan_api_routes()
        self.assertTrue(app_routes)
        self.assertTrue(api_routes)
        self.assertIn("/api/rag/tenant", api_routes)

    def test_generator_failure_is_fatal(self):
        with patch.object(
            sync_graph_with_code.subprocess,
            "run",
            return_value=type(
                "Result", (), {"returncode": 2, "stdout": "", "stderr": "boom"}
            )(),
        ):
            with self.assertRaises(SystemExit) as ctx:
                sync_graph_with_code.run_generator("audit_contracts.py")
        self.assertNotEqual(ctx.exception.code, 0)


if __name__ == "__main__":
    unittest.main()
