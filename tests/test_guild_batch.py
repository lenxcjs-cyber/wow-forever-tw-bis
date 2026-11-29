"""Regression tests for local batch input validation (no WoWSims CLI needed).
Run: python3 tests/test_guild_batch.py
"""
import copy
import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("guild_batch",Path(__file__).resolve().parents[1]/"scripts"/"run-guild-batch.py")
batch=importlib.util.module_from_spec(spec)
spec.loader.exec_module(batch)

def fixture(keys=("guild-50k",), tank=False):
    sid="spec-3" if tank else "spec-1"
    cases=[]
    for key in keys:
        level,hp,count,duration=batch.SCENARIOS[key]
        for variant in range(2):
            gear=[{"id":100,"randomSuffix":-15,"enchant":2147483647 if variant else 10}]+[{} for _ in range(16)]
            player={batch.FIELDS[int(sid.split("-")[1])-1]:{},"rotation":{"type":"TypeAPL"},"equipment":{"items":gear},"inFrontOfTarget":tank}
            target={"level":level,"stats":[hp if i==29 else 0 for i in range(39)],"tankIndex":0 if tank else -1,"swingSpeed":2,"minBaseDamage":1000 if level==63 else 300,"mobType":"MobTypeUnknown","canCrush":level==63}
            req={"type":"SimTypeIndividual","raid":{"parties":[{},{"players":[{},player]}],"tanks":[{"type":"Player","index":6}] if tank else []},"encounter":{"duration":duration,"durationVariation":0,"executeProportion20":.2,"executeProportion35":.35,"targets":[copy.deepcopy(target) for _ in range(count)]},"simOptions":{"iterations":50}}
            cases.append({"scenario":key,"variant":variant,"name":"候選" if variant else "原始配裝","request":req})
    return {"format":"tomb-guild-batch/1","commit":batch.COMMIT,"spec":sid,"scenarios":list(keys),"cases":cases}

class BatchValidation(unittest.TestCase):
    def test_scoped_signed_suffix_and_sorted_order(self):
        data=fixture(("guild-boss",))
        data["cases"].reverse()
        sid,cases=batch.validate(data)
        self.assertEqual(sid,"spec-1")
        self.assertEqual([c["variant"] for c in cases],[0,1])
    def test_legacy_three_scenarios(self):
        data=fixture(tuple(batch.SCENARIOS))
        del data["scenarios"]
        self.assertEqual(len(batch.validate(data)[1]),6)
    def test_nonfirst_party_tank(self):
        data=fixture(tank=True)
        self.assertEqual(len(batch.validate(data)[1]),2)
        data["cases"][0]["request"]["raid"]["tanks"][0]["index"]=0
        with self.assertRaisesRegex(ValueError,"Tank assignment"):
            batch.validate(data)
    def test_duplicate_gear(self):
        data=fixture()
        a,b=data["cases"]
        batch.get_player(b["request"])["equipment"]=copy.deepcopy(batch.get_player(a["request"])["equipment"])
        with self.assertRaisesRegex(ValueError,"Duplicate equipment"):
            batch.validate(data)
    def test_duplicate_or_padded_names(self):
        for name in ("原始配裝","原始配裝 "):
            data=fixture()
            data["cases"][1]["name"]=name
            with self.assertRaises(ValueError):
                batch.validate(data)
    def test_invalid_equipment_fields_and_empty_modifiers(self):
        for item in ({"id":False},{"id":None},{"id":""},{"id":[]},{"id":0,"enchant":5},{"randomSuffix":-15},{"id":5,"extra":1}):
            with self.subTest(item=item):
                data=fixture()
                batch.get_player(data["cases"][1]["request"])["equipment"]["items"][1]=item
                with self.assertRaises(ValueError):
                    batch.validate(data)
    def test_all_known_exclusive_groups(self):
        for first,second,slot in ((13965,13968,12),(272437,272440,12),(275968,275984,10)):
            with self.subTest(first=first):
                data=fixture()
                gear=batch.get_player(data["cases"][1]["request"])["equipment"]["items"]
                gear[slot]={"id":first};gear[slot+1]={"id":second}
                with self.assertRaisesRegex(ValueError,"exclusive"):batch.validate(data)
                gear[slot+1]={"id":12345}
                self.assertEqual(len(batch.validate(data)[1]),2)

    def test_exclusive_quest_trinkets(self):
        data=fixture()
        gear=batch.get_player(data["cases"][1]["request"])["equipment"]["items"]
        gear[12]={"id":13965};gear[13]={"id":13968}
        with self.assertRaisesRegex(ValueError,"exclusive"):
            batch.validate(data)
    def test_reject_conflicting_class_and_swaps(self):
        for patch in ({"mage":{}},{"class":"ClassMage"},{"database":{}},{"enable_item_swap":True},{"item_swap":{"swap_sets":[{}]}},{"itemSwap":{"items":{}}},{"rotation":{"actions":[{"item_swap":{}}]}}):
            with self.subTest(patch=patch):
                data=fixture()
                batch.get_player(data["cases"][1]["request"]).update(patch)
                with self.assertRaises(ValueError):
                    batch.validate(data)
    def test_zero_candidate_metric(self):
        request=fixture()["cases"][0]["request"]
        raw={"iterationsDone":50,"avgIterationDuration":60,"raidMetrics":{"parties":[{"players":[{"name":"Player","dps":{"avg":0}}]}]}}
        self.assertEqual(batch.metrics(raw,request,"spec-1",allow_zero=True)["metrics"]["dps"],0)
        with self.assertRaises(ValueError):
            batch.metrics(raw,request,"spec-1")
        raw["raidMetrics"]["parties"][0]["players"][0]={"name":"Player","hps":{"avg":1}}
        with self.assertRaises(ValueError):
            batch.metrics(raw,request,"spec-1",allow_zero=True)
    def test_bad_player_and_dummy_count(self):
        for value in (False,0,"",[]):
            data=fixture()
            data["cases"][0]["request"]["raid"]["parties"][1]["players"][0]=value
            with self.assertRaisesRegex(ValueError,"Invalid player"):
                batch.validate(data)
        for value in (False,25,-1):
            data=fixture()
            data["cases"][0]["request"]["raid"]["targetDummies"]=value
            with self.assertRaisesRegex(ValueError,"dummy"):
                batch.validate(data)
    def test_proc_policy_and_gear(self):
        data=fixture()
        data["procComparison"]={"position":"雙手武器","removedEnchant":99,"policy":"tested-slot-unenchanted"}
        meta={"metadataVersion":2,"items":{"201":[13,4,9,0,0,60],"202":[13,4,9,0,0,60],"203":[13,2,9,0,0,60]}}
        for c in data["cases"]:
            gear=batch.get_player(c["request"])["equipment"]["items"]
            gear[0]={"id":100};gear[14]={"id":201+c["variant"]}
        self.assertEqual(len(batch.validate(data,meta)[1]),2)
        with self.assertRaisesRegex(ValueError,"metadata"):
            batch.validate(data)
        for change in ("wrong position","mixed hand","empty baseline","enchant","other slot","invalid policy","same weapon"):
            with self.subTest(change=change):
                bad=copy.deepcopy(data)
                base,candidate=[batch.get_player(c["request"])["equipment"]["items"] for c in bad["cases"]]
                if change=="wrong position":bad["procComparison"]["position"]="主手"
                if change=="mixed hand":candidate[14]={"id":203}
                if change=="empty baseline":base[14]={}
                if change=="enchant":candidate[14]["enchant"]=99
                if change=="other slot":candidate[0]={"id":101}
                if change=="invalid policy":bad["procComparison"]["removedEnchant"]=True
                if change=="same weapon":candidate[14]={"id":201,"randomSuffix":-15}
                with self.assertRaises(ValueError):
                    batch.validate(bad,meta)
    def test_proc_suffix_control(self):
        data=fixture()
        data["procComparison"]={"position":"雙手武器","removedEnchant":99,"removedSuffix":-15,"policy":"tested-slot-unmodified"}
        meta={"metadataVersion":2,"items":{"201":[13,4,9,0,0,60],"202":[13,4,9,0,0,60]}}
        for c in data["cases"]:
            gear=batch.get_player(c["request"])["equipment"]["items"]
            gear[0]={"id":100,"randomSuffix":-15};gear[14]={"id":201+c["variant"]}
        self.assertEqual(len(batch.validate(data,meta)[1]),2)
        self.assertEqual(batch.proc_policy(data["procComparison"]),data["procComparison"])
        for i in (0,1):
            bad=copy.deepcopy(data)
            batch.get_player(bad["cases"][i]["request"])["equipment"]["items"][14]["randomSuffix"]=-15
            with self.assertRaisesRegex(ValueError,"suffix"):batch.validate(bad,meta)
        for v in (None,True,"-15",-2147483648):
            with self.assertRaisesRegex(ValueError,"suffix"):batch.proc_policy({**data["procComparison"],"removedSuffix":v})
    def test_proc_manifest_integrity(self):
        import hashlib,json,tempfile
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory)
            meta={"metadataVersion":2,"items":{"201":[13,4,9,0,0,60]}}
            raw=json.dumps(meta).encode()
            (folder/"items.json").write_bytes(raw)
            manifest={"format":"tomb-wasm/1","commit":batch.COMMIT,"verified":True,"browserVerified":True,"assets":{"items.json":{"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}}}
            (folder/"manifest.json").write_text(json.dumps(manifest))
            self.assertEqual(batch.load_proc_metadata(folder),meta)
            (folder/"items.json").write_bytes(raw+b" ")
            with self.assertRaisesRegex(ValueError,"manifest mismatch"):
                batch.load_proc_metadata(folder)
    def test_effect_coverage(self):
        import json,tempfile
        root=Path(__file__).resolve().parents[1]
        coverage=batch.load_effect_coverage(root/"engine-effect-coverage.json")
        self.assertIn(19323,coverage["missingItemIds"])
        self.assertIn(1899,coverage["missingEnchantIds"])
        request=fixture()["cases"][0]["request"]
        gear=batch.get_player(request)["equipment"]["items"]
        gear[14]={"id":19323,"enchant":1899}
        self.assertEqual(batch.effect_coverage(request,coverage),{"missingEffectItemIds":[19323],"missingEffectEnchantIds":[1899],"missingSetThresholds":None})
        gear[14]={"id":99999999}
        self.assertEqual(batch.effect_coverage(request,coverage),{"missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":None})
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/"missing.json"
            self.assertIsNone(batch.load_effect_coverage(path))
            data={"format":"tomb-engine-effect-coverage/1","commit":batch.COMMIT,"missingItemIds":[19323,19323],"missingEnchantIds":[1899]}
            path.write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError,"coverage IDs"):
                batch.load_effect_coverage(path)
            data["missingItemIds"]=[19323];data["commit"]="wrong"
            path.write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError,"version mismatch"):
                batch.load_effect_coverage(path)
    def test_missing_set_thresholds(self):
        coverage=batch.load_effect_coverage(Path(__file__).resolve().parents[1]/"engine-effect-coverage.json")
        request=fixture()["cases"][0]["request"]
        gear=batch.get_player(request)["equipment"]["items"]
        gear[:5]=[{"id":100+i} for i in range(5)]
        meta={"setIds":{str(100+i):162 for i in range(5)}}
        self.assertEqual(batch.effect_coverage(request,coverage,meta)["missingSetThresholds"],[{"setId":162,"threshold":4},{"setId":162,"threshold":5}])
        gear[4]={}
        self.assertEqual(batch.effect_coverage(request,coverage,meta)["missingSetThresholds"],[{"setId":162,"threshold":4}])
        gear[3]={}
        self.assertEqual(batch.effect_coverage(request,coverage,meta)["missingSetThresholds"],[])
        self.assertIsNone(batch.effect_coverage(request,coverage,{})["missingSetThresholds"])
        self.assertIsNone(batch.effect_coverage(request,coverage,{"setIds":{"100":162}})["missingSetThresholds"])
        self.assertIsNone(batch.effect_coverage(request,coverage,{"setIds":{"100":162,"101":False,"102":162}})["missingSetThresholds"])
        self.assertIsNone(batch.effect_coverage(request,{"missingItemIds":set(),"missingEnchantIds":set()},meta)["missingSetThresholds"])
        self.assertEqual(batch.effect_coverage(request,coverage,{"setIds":{str(100+i):0 for i in range(5)}})["missingSetThresholds"],[])
    def test_invalid_set_coverage(self):
        import json,tempfile
        root=Path(__file__).resolve().parents[1]
        data=json.loads((root/"engine-effect-coverage.json").read_text())
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/"coverage.json"
            for value in ([],{},{"162":[4,4]},{"162":[False]},{"162":[18]},{"0":[2]}):
                data["missingSetBonuses"]=value
                path.write_text(json.dumps(data))
                with self.assertRaisesRegex(ValueError,"Invalid set coverage"):
                    batch.load_effect_coverage(path)
    def test_bad_suffix_and_scope(self):
        data=fixture()
        batch.get_player(data["cases"][1]["request"])["equipment"]["items"][0]["randomSuffix"]=-2147483648
        with self.assertRaisesRegex(ValueError,"Invalid enchant or suffix"):
            batch.validate(data)
        data=fixture()
        data["scenarios"]=["guild-50k","guild-boss"]
        with self.assertRaisesRegex(ValueError,"Invalid scenario scope"):
            batch.validate(data)

if __name__=="__main__":
    unittest.main()
