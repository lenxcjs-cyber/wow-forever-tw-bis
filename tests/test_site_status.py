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
            put("combat-presets.json", {"commit":PIN,"cases":[{"spec":"spec-1","iterations":100,"duration":60,"dps":123}]})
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
    def test_result_coverage_rejects_empty_or_invalid_measurements(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def put(name, value):
                (root / name).write_text(json.dumps(value))
            put("combat-presets.json", {"commit":PIN,"cases":[],"finished":False})
            put("set-effects.json", {"commit":PIN,"sets":[]})
            d = status.build(root, SHA, "123", False, {"presets":"failure","go":"success","unknown":"success"})
            self.assertFalse(d["nativePresetsPresent"])
            self.assertFalse(d["setEffectsPresent"])
            self.assertEqual(d["stages"], {"presets":"failure","go":"success"})
            case = {"spec":"spec-1","iterations":100,"duration":60,"dps":123}
            put("combat-presets.json", {"commit":PIN,"cases":[case,{**case,"spec":"spec-2"},{**case,"dps":True},{**case,"duration":0},{**case,"spec":"spec-99"}],"finished":False})
            put("set-effects.json", {"commit":PIN,"sets":[{"name":"A","bonuses":[{"pieces":2}]},{"name":"B","bonuses":[]},{"name":"C","bonuses":[{"pieces":2},{"pieces":2}]}]})
            trial = {"spec":"spec-1","cases":[{"pieces":0,"duration":60,"iterations":100,"metrics":{"dps":100}},{"pieces":2,"duration":60,"iterations":100,"metrics":{"dps":110}}]}
            put("set-trials.json", {"commit":PIN,"trials":[trial,{"spec":"spec-2","cases":[trial["cases"][0]]},{"spec":"spec-3","cases":trial["cases"]}],"finished":False})
            d = status.build(root, SHA, "123", True, {"wasm":"skipped","browser":"success","healerResearch":"failure"})
            self.assertTrue(d["nativePresetsPresent"])
            self.assertTrue(d["setEffectsPresent"])
            self.assertEqual(d["coverage"], {"nativePresetCases":2,"nativePresetSpecs":2,"nativePresetsFinished":False,"setEffectEntries":1,"setTrialComparisons":1,"setTrialSpecs":1,"setTrialsFinished":False})
            self.assertEqual(d["stages"], {"wasm":"skipped","browser":"success","healerResearch":"failure"})
            put("combat-presets.json", {"commit":"wrong","cases":[case],"finished":True})
            self.assertEqual(status.build(root, SHA, "123", True)["coverage"]["nativePresetCases"], 0)
    def test_bis_progress_distinguishes_unknown_and_zero(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def put(name, value):
                (root / name).write_text(json.dumps(value))
            put("gear-catalog.json", {"meta":{"client_build":"fixture"},"items":[]})
            put("acquisition-coverage.json", {"format":"tomb-acquisition-coverage/1","build":"fixture",
                "specs":[{"spec":"spec-1","theory":12,"budget":0,"positions":["head"]}]})
            put("bis-reference-sets.json", {"commit":PIN,"sets":[{"specs":["spec-1"],"items":[{}]*17}]})
            put("ep-presets.json", {"commit":PIN,"profiles":[{"spec":"spec-1"}]})
            put("combat-presets.json", {"commit":PIN,"cases":[{"spec":"spec-1","scenario":"guild-50k",
                "iterations":100,"duration":60,"dps":120}],"failed":[{"spec":"spec-6"}]})
            rows = status.build(root, SHA, "123", True)["bisProgress"]["specs"]
            self.assertEqual(len(rows),28)
            self.assertEqual(rows[0]["referenceSets"],1)
            self.assertEqual(rows[0]["epProfiles"],1)
            self.assertEqual(rows[0]["theoryCandidates"],12)
            self.assertIsNone(rows[0]["anyBuildTheory"])
            self.assertIsNone(rows[0]["budgetPositionCategories"])
            put("acquisition-coverage.json", {"format":"tomb-acquisition-coverage/1","build":"fixture",
                "specs":[{"spec":"spec-1","theory":12,"budget":0,"positions":["head"],
                          "budgetPositions":[],"anyBuildTheory":15,"anyBuildBudget":1,"variants":[{},{}]}]})
            enhanced=status.build(root,SHA,"123",True)["bisProgress"]["specs"][0]
            self.assertEqual(enhanced["anyBuildTheory"],15)
            self.assertEqual(enhanced["anyBuildBudget"],1)
            self.assertEqual(enhanced["buildVariants"],2)
            self.assertEqual(enhanced["budgetPositionCategories"],0)
            self.assertEqual(rows[0]["budgetCandidates"],0)
            self.assertEqual(rows[0]["positionCategories"],1)
            self.assertEqual(rows[0]["scenarioCases"]["guild-50k"],1)
            self.assertEqual(rows[5]["nativeFailures"],1)
            self.assertIsNone(rows[1]["budgetCandidates"])
            self.assertTrue(all(not r["finalBisVerified"] for r in rows))
            put("acquisition-coverage.json", {"format":"tomb-acquisition-coverage/1","build":"stale",
                "specs":[{"spec":"spec-1","theory":12,"budget":0}]})
            self.assertIsNone(status.build(root,SHA,"123",True)["bisProgress"]["specs"][0]["theoryCandidates"])

    def test_item_progress_separates_measured_and_effect_complete(self):
        def arm(dps):
            return {"duration":180,"iterations":100,"metrics":{"dps":dps},
                    "missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        pair={"spec":"spec-1","control":arm(100),"variant":arm(110),"weaponTrial":True}
        incomplete={**pair,"variant":{**arm(120),"missingSetThresholds":None}}
        invalid={**pair,"variant":{**arm(150),"iterations":99}}
        data={"format":"tomb-item-trials/1","commit":PIN,"build":"fixture",
              "planning":[{"spec":"spec-1"},{"spec":"spec-2"}],
              "trials":[pair,incomplete,invalid],
              "admittedSeeds":[{"spec":"spec-1","admitted":15,"occupied":16,
                               "comparisonStatus":"measured","comparison":incomplete}]}
        x=status.item_progress(data,PIN,"fixture","spec-1")
        self.assertEqual(x,{"itemMeasured":2,"itemEffectComplete":1,"weaponMeasured":2,
                           "draftAdmitted":15,"draftOccupied":16,"draftMeasured":1,"draftEffectComplete":0})
        self.assertEqual(status.item_progress(data,PIN,"fixture","spec-2")["itemMeasured"],0)
        self.assertIsNone(status.item_progress(data,PIN,"fixture","spec-4")["itemMeasured"])
        self.assertIsNone(status.item_progress(data,PIN,"stale","spec-1")["itemMeasured"])
        data["admittedSeeds"].append(data["admittedSeeds"][0])
        self.assertIsNone(status.item_progress(data,PIN,"fixture","spec-1")["draftOccupied"])
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"gear-catalog.json").write_text(json.dumps({"meta":{"client_build":"fixture"}}))
            (root/"item-trials.json").write_text(json.dumps(data))
            self.assertEqual(status.build(root,SHA,"123",True)["bisProgress"]["specs"][0]["itemEffectComplete"],1)

    def test_budget_progress_distinguishes_blocked_and_missing(self):
        data={"format":"tomb-item-trials/1","commit":PIN,"build":"fixture",
              "budgetSeeds":[{"spec":"spec-1","profile":"budget","admitted":3,"occupied":16,
                              "comparisonStatus":"pending","profileComparisonStatus":"pending"}],
              "budgetBlockers":[{"spec":"spec-2","reason":"no-eligible-budget-position"}]}
        a=status.budget_progress(data,PIN,"fixture","spec-1")
        self.assertEqual((a["budgetDraftAdmitted"],a["budgetDraftStatus"]),(3,"pending"))
        self.assertEqual(status.budget_progress(data,PIN,"fixture","spec-2")["budgetDraftStatus"],"no-eligible-budget-position")
        self.assertIsNone(status.budget_progress(data,PIN,"stale","spec-2")["budgetDraftStatus"])
        self.assertIsNone(status.budget_progress(data,PIN,"fixture","spec-3")["budgetDraftStatus"])

    def test_invalid_provenance(self):
        for sha, run in (("wrong","123"), (SHA,"a"), (SHA,"../123")):
            with self.assertRaises(ValueError):
                status.build(Path("."), sha, run, True)

if __name__ == "__main__":
    unittest.main()
