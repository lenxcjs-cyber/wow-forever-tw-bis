"""Offline build status tests: no external data or native engine needed."""
import importlib.util
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("site_status", Path(__file__).resolve().parents[1] / "scripts" / "build-site-status.py")
status = importlib.util.module_from_spec(spec)
spec.loader.exec_module(status)
SHA = "a" * 40
PIN = "3b9c125a9b1387cd53ce2bb12969e0c6b54b813e"

class BuildStatus(unittest.TestCase):
    def test_missing_and_malformed_data(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "gear-catalog.json").write_text("{broken")
            (root / "talent-client.json").write_text("[]")
            d = status.build(root, SHA, "123", False)
            self.assertEqual(d["commit"], SHA)
            self.assertEqual(d["runId"], "123")
            self.assertFalse(d["browserSmokePassed"])
            self.assertFalse(d["engineVerified"])
            self.assertEqual(d["catalogRecords"], 0)
            self.assertIsNone(d["talentClientBuild"])
            self.assertFalse(d["nativePresetsPresent"])
            self.assertFalse(d["setEffectsPresent"])
    def test_two_engine_gates_and_catalog(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def put(name, value):
                p = root / name
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text(json.dumps(value))
            engine = {"format":"tomb-wasm/1","commit":PIN,"verified":True,"browserVerified":False}
            put("native-engine/manifest.json", engine)
            put("native-engine/items.json", {"metadataVersion":2})
            put("gear-catalog.json", {"meta":{"client_build":"fixture"},"items":[{},{}]})
            self.assertFalse(status.build(root, SHA, "123", True)["engineVerified"])
            engine["browserVerified"] = True
            put("native-engine/manifest.json", engine)
            self.assertFalse(status.build(root, SHA, "123", True)["engineVerified"])
            self.assertIsNone(status.build(root, SHA, "123", True)["equipmentMetadataVersion"])
            for name in ("lib.wasm.gz", "wasm_exec.js", "LICENSE", "worker.js"):
                (root / "native-engine" / name).write_bytes(b"fixture")
            engine["assets"] = {}
            for name in ("lib.wasm.gz", "wasm_exec.js", "items.json", "LICENSE"):
                raw = (root / "native-engine" / name).read_bytes()
                engine["assets"][name] = {"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}
            put("native-engine/manifest.json", engine)
            put("talent-client.json", {"format":"zephras-talents/1","build":"fixture"})
            put("combat-presets.json", {"commit":PIN})
            put("set-effects.json", {"commit":"wrong"})
            d = status.build(root, SHA, "123", True)
            self.assertTrue(d["engineVerified"])
            self.assertEqual(d["equipmentMetadataVersion"], 2)
            self.assertEqual(d["catalogRecords"], 2)
            self.assertEqual(d["catalogBuild"], "fixture")
            self.assertEqual(d["talentClientBuild"], "fixture")
            self.assertTrue(d["nativePresetsPresent"])
            self.assertFalse(d["setEffectsPresent"])
            (root / "native-engine/lib.wasm.gz").write_bytes(b"corrupt")
            self.assertFalse(status.build(root, SHA, "123", True)["engineVerified"])
            (root / "native-engine/lib.wasm.gz").write_bytes(b"fixture")
            (root / "native-engine/worker.js").unlink()
            self.assertFalse(status.build(root, SHA, "123", True)["engineVerified"])
            (root / "native-engine/worker.js").write_bytes(b"fixture")
            self.assertTrue(status.build(root, SHA, "123", True)["engineVerified"])
            engine["commit"] = "wrong"
            put("native-engine/manifest.json", engine)
            self.assertFalse(status.build(root, SHA, "123", True)["engineVerified"])
    def test_invalid_provenance(self):
        for sha, run in (("wrong","123"), (SHA,"a"), (SHA,"../123")):
            with self.assertRaises(ValueError):
                status.build(Path("."), sha, run, True)

if __name__ == "__main__":
    unittest.main()
