"""Offline regression checks for the preset generator; no WoWSims download needed."""
import importlib.util
import json
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

SCRIPT=Path(__file__).resolve().parents[1]/"scripts/run-combat-presets.py"
spec=importlib.util.spec_from_file_location("combat_presets",SCRIPT)
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

class PresetTests(unittest.TestCase):
    def test_progress(self):
        self.assertEqual(mod.preset_progress(10, 3, 2), {"attempted": 5, "pending": 5, "finished": False, "stopReason": "running"})
        self.assertEqual(mod.preset_progress(10, 3, 2, True), {"attempted": 5, "pending": 5, "finished": False, "stopReason": "budget"})
        self.assertEqual(mod.preset_progress(10, 7, 3, True), {"attempted": 10, "pending": 0, "finished": True, "stopReason": "completed"})
        self.assertFalse(mod.preset_progress(10, 10, 0)["finished"])
        self.assertTrue(mod.preset_progress(10, 0, 10, True)["finished"])
        self.assertRaises(ValueError, mod.preset_progress, 2, 2, 1)
        self.assertRaises(ValueError, mod.preset_progress, 2, -1, 1)
        self.assertEqual(mod.preset_progress(0, 0, 0, True)["pending"], 0)


    def test_controlled_variants(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            base=Path("ui/specs/druid/feralcat")
            (root/base/"apls").mkdir(parents=True)
            (root/base/"gear_sets").mkdir()
            apl=base/"apls/adaptive.apl.siml"
            threshold="var $"+ "{Shifting Power energy ceiling} = 53"
            (root/apl).write_text("siml 1\n"+threshold+"\npriority:\n  cast shred\n",encoding="utf-8")
            gear=base/"gear_sets/pre_raid.gear.siml"
            (root/gear).write_text("siml 1\nmain_hand the_unstoppable_force\n",encoding="utf-8")
            cases=[]
            for weapon in ("the_unstoppable_force","bonecrusher"):
                settings=base/f"gt_{weapon}.siml"
                source='siml 1\nuse "gear_sets/pre_raid.gear.siml"\nuse "apls/adaptive.apl.siml"\nencounter:\n  duration 180\n  duration_variation 5\n'
                (root/settings).write_text(source,encoding="utf-8")
                cases.append(("spec-26",weapon,str(settings),str(apl),str(gear),"180±5秒"))
            variants=mod.feral_variants(root,cases)
            self.assertEqual(len(variants),8)
            for _,label,settings,actual_apl,source,configuration in variants:
                raw=(root/settings).read_text(encoding="utf-8")
                group=mod.comparison_group("spec-26",settings)
                if "變形門檻" in label:
                    changed=(root/actual_apl).read_text(encoding="utf-8")
                    value=int(label.rsplit("門檻",1)[1])
                    self.assertEqual(changed,(root/apl).read_text(encoding="utf-8").replace(threshold,threshold.rsplit(" ",1)[0]+f" {value}"))
                    self.assertIn("duration 180\n",raw)
                    self.assertIn("180±5",group)
                else:
                    value=int(label.rsplit("／",1)[1].rstrip("秒"))
                    self.assertIn(f"duration {value}\n",raw)
                    self.assertIn(f"{value}±5",group)
                    self.assertEqual(actual_apl,str(apl))
                self.assertIn("duration_variation 5",raw)
                collected=mod.collect_sources(root,settings,actual_apl)
                self.assertEqual(collected[0]["path"],settings)
                self.assertIn(actual_apl,[x["path"] for x in collected])
                self.assertIn(str(gear),[x["path"] for x in collected])
            self.assertIsNone(mod.comparison_group("spec-27",cases[0][2]))
            self.assertIn("duration 180\n",(root/cases[0][2]).read_text(encoding="utf-8"))

    def test_sources_do_not_leave_root(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"source"
            root.mkdir()
            (root.parent/"private.siml").write_text("private",encoding="utf-8")
            (root/"main.siml").write_text('use "../private.siml"\n',encoding="utf-8")
            self.assertEqual([x["path"] for x in mod.collect_sources(root,"main.siml")],["main.siml"])

    def test_all_specs_are_accounted_for(self):
        first,extra=mod.direct_jobs()
        self.assertEqual(len({x[0] for x in first}),len(first))
        self.assertTrue({x[0] for x in extra}<={x[0] for x in first})
        native={x[0] for x in first}|{x[0] for x in mod.CASES}|{"spec-26","spec-27"}
        self.assertEqual(len(native),23)
        self.assertFalse(native&set(mod.HEALERS))
        self.assertEqual(native|set(mod.HEALERS),{"spec-"+str(i) for i in range(1,29)})

    def test_parse_siml_settings_includes_separate_rotation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"builds").mkdir()
            (root/"apls").mkdir()
            settings="builds/ret.siml"
            apl="apls/ret.apl.siml"
            original='siml 1\nspec retribution_paladin\nuse "../gear.siml"\n\nsettings:\n  race human\n'
            (root/settings).write_text(original)
            (root/apl).write_text("siml 1\nspec retribution_paladin\npriority:\n  cast judgement\n")
            parsed={"player":{"rotation":{"priorityList":[{}]}}}
            def invoke(cli, base, args):
                if args[-1]==settings:
                    return {"player":{"class":"ClassPaladin"}}
                path=base/args[-1]
                self.assertEqual(path.parent,root/"builds")
                self.assertIn('spec retribution_paladin\nuse "../apls/ret.apl.siml"\nuse "../gear.siml"',path.read_text())
                return parsed
            with patch.object(mod,"invoke",side_effect=invoke) as call:
                self.assertEqual(mod.parse_siml_settings(root,"cli",settings,apl),(parsed,True))
                self.assertEqual(call.call_count,2)
            self.assertEqual((root/settings).read_text(),original)
            self.assertEqual(list((root/"builds").iterdir()),[root/settings])
            with patch.object(mod,"invoke",return_value=parsed) as call:
                self.assertEqual(mod.parse_siml_settings(root,"cli",settings,apl),(parsed,False))
                self.assertEqual(call.call_count,1)
            (root/apl).write_text("siml 1\nspec protection_paladin\n")
            with patch.object(mod,"invoke",return_value={"player":{}}):
                with self.assertRaisesRegex(ValueError,"spec mismatch"):
                    mod.parse_siml_settings(root,"cli",settings,apl)

    def test_direct_request_preserves_source(self):
        original={"player":{"rotation":{"type":"TypeAPL"},"talentsString":"fixture"},
                  "encounter":{"duration":180,"durationVariation":5,"targets":[{"id":31146}]},
                  "partyBuffs":{"fixture":True},"tanks":[{"type":"Player","index":0}]}
        request=mod.direct_request(original,60)
        self.assertEqual(request["encounter"]["duration"],60)
        self.assertEqual(original["encounter"]["duration"],180)
        self.assertEqual(request["encounter"]["durationVariation"],5)
        self.assertEqual(request["raid"]["parties"][0]["players"][0]["talentsString"],"fixture")
        self.assertEqual(request["raid"]["tanks"],original["tanks"])
        self.assertEqual(request["simOptions"]["iterations"],mod.ITERATIONS)
        with self.assertRaises(ValueError):
            mod.direct_request({"player":{},"encounter":{}})

    def test_native_target_variants_and_request_files(self):
        import json
        original={"player":{"rotation":{"type":"TypeAPL"},"talentsString":"fixture"},
                  "encounter":{"duration":180,"durationVariation":5,"targets":[{"id":31146,"name":"Raid Target","tankIndex":0,"level":63}]},
                  "tanks":[{"type":"Player","index":0}]}
        request=mod.direct_request(original,60,3)
        targets=request["encounter"]["targets"]
        self.assertEqual(len(targets),3)
        self.assertEqual(len(original["encounter"]["targets"]),1)
        self.assertEqual([x["name"] for x in targets],["Raid Target 1","Raid Target 2","Raid Target 3"])
        self.assertTrue(all(x["tankIndex"]==0 and x["level"]==63 for x in targets))
        targets[1]["level"]=62
        self.assertEqual(targets[0]["level"],63)
        self.assertNotEqual(mod.direct_comparison_group(request),mod.direct_comparison_group(mod.direct_request(original,60)))
        with self.assertRaises(ValueError):
            mod.direct_request(original,60,9)
        with self.assertRaises(ValueError):
            mod.direct_request(original,0)
        with tempfile.TemporaryDirectory() as tmp:
            name=mod.write_request_file(tmp,"spec-3",request)
            self.assertRegex(name,r"^combat-requests/spec-3-[a-f0-9]{16}\.json$")
            self.assertEqual(json.loads((Path(tmp)/name).read_text(encoding="utf-8")),request)
            self.assertEqual(mod.write_request_file(tmp,"spec-3",request),name)
            with self.assertRaises(ValueError):
                mod.write_request_file(tmp,"../spec-3",request)

    def test_direct_comparison_groups(self):
        source={"player":{"rotation":{"type":"TypeAPL"},"talentsString":"A","buffs":{"greaterBlessingOfKings":True}},
                "encounter":{"duration":180,"durationVariation":5,"targets":[{"id":31146}]},
                "raidBuffs":{"arcaneIntellect":True}}
        original=mod.direct_request(source)
        modified=mod.direct_request({**source,"player":{**source["player"],"talentsString":"B"}})
        self.assertEqual(mod.direct_comparison_group(original),mod.direct_comparison_group(modified))
        short=mod.direct_request(source,60)
        self.assertNotEqual(mod.direct_comparison_group(original),mod.direct_comparison_group(short))
        changed_buff=mod.direct_request({**source,"raidBuffs":{"arcaneIntellect":False}})
        self.assertNotEqual(mod.direct_comparison_group(original),mod.direct_comparison_group(changed_buff))

    def test_missing_encounter_fallback_and_failure_categories(self):
        import json
        import subprocess
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            path=root/"ui/specs/shaman/enhancement/builds/default.build.json"
            path.parent.mkdir(parents=True)
            encounter={"duration":180,"targets":[{"id":31146,"level":63}]}
            path.write_text(json.dumps({"encounter":encounter}),encoding="utf-8")
            settings={"player":{"rotation":{"type":"TypeAPL"}}}
            self.assertTrue(mod.ensure_encounter(settings,root))
            self.assertEqual(settings["encounter"],encounter)
            self.assertFalse(mod.ensure_encounter(settings,root))
            settings["encounter"]["targets"][0]["level"]=60
            self.assertEqual(mod.common_encounter(root)["targets"][0]["level"],63)
        self.assertEqual(mod.failure_kind(subprocess.TimeoutExpired("cli",45)),"timeout")
        self.assertEqual(mod.failure_kind(FileNotFoundError()),"missing-source")
        self.assertEqual(mod.failure_kind(subprocess.CalledProcessError(1,"cli")),"engine-exit")
        self.assertEqual(mod.failure_kind(json.JSONDecodeError("bad","x",0)),"invalid-json")
        self.assertEqual(mod.failure_kind(ValueError()),"validation")

    def test_native_action_aggregation(self):
        result={"iterationsDone":10,"raidMetrics":{"parties":[{"players":[{"dps":{"avg":100},"actions":[
            {"id":{"spellId":123,"rank":2},"targets":[{"damage":200,"threat":300,"manualCasts":10},{"damage":400,"threat":100,"manualCasts":10}]},
            {"id":{"itemId":99},"isPassive":True,"targets":[{"damage":100}]},
            {"id":{"spellId":456},"targets":[{"damage":-2}]}],
            "pets":[{"name":"Wolf","actions":[{"id":{"spellId":789},"targets":[{"damage":500}]}]}]}]}]}}
        rows=mod.direct_action_rows(result)
        self.assertEqual(len(rows),3)
        self.assertEqual(rows[0]["id"],123)
        self.assertEqual(rows[0]["damage"],60)
        self.assertEqual(rows[0]["threat"],40)
        self.assertEqual(rows[0]["manualCasts"],2)
        self.assertEqual(rows[1]["owner"],"角色／Wolf")
        self.assertEqual(rows[1]["damage"],50)
        self.assertTrue(rows[2]["passive"])

    def test_direct_metrics(self):
        valid={"iterationsDone":mod.ITERATIONS,"avgIterationDuration":180,
               "raidMetrics":{"parties":[{"players":[{"dps":{"avg":321},"threat":{"avg":456},"dtps":{"avg":-5},"hps":{"avg":0},"chanceOfDeath":0.1}]}]},"logs":"fixture"}
        metrics,duration,logs=mod.direct_metrics(valid)
        self.assertEqual(metrics,{"dps":321,"tps":456,"hps":0,"death":0.1})
        self.assertEqual(duration,180)
        self.assertEqual(logs,"fixture")
        with self.assertRaises(ValueError):
            mod.direct_metrics({**valid,"iterationsDone":0})
        with self.assertRaises(ValueError):
            mod.direct_metrics({**valid,"raidMetrics":{"parties":[{"players":[{"dps":{"avg":0}}]}]}})

    def test_direct_role_metrics(self):
        def raw(*players):
            return {"iterationsDone":mod.ITERATIONS,"avgIterationDuration":60,"raidMetrics":{"parties":[{"players":list(players)}]}}
        healer={"name":"Healer","dps":{"avg":0},"hps":{"avg":250,"stdev":15},"actions":[{"id":{"spellId":123},"targets":[{"healing":1000}]}]}
        dummy={"name":"Target Dummy 1","dps":{"avg":0},"hps":{"avg":0}}
        for spec in mod.HEALERS:
            metrics,_,_=mod.direct_metrics(raw(healer,dummy),spec)
            self.assertEqual(metrics["hps"],250)
            self.assertEqual(metrics["hpsStdev"],15)
            self.assertEqual(metrics["dps"],0)
            with self.assertRaises(ValueError):mod.direct_metrics(raw({**healer,"hps":{"avg":0}}),spec)
            self.assertEqual(mod.direct_metrics(raw({**healer,"hps":{"avg":0}}),spec,allow_zero=True)[0]["hps"],0)
            with self.assertRaises(ValueError):mod.direct_metrics(raw({"dps":{"avg":100}}),spec,allow_zero=True)
        self.assertEqual(mod.direct_action_rows(raw(healer,dummy))[0]["healing"],1)
        self.assertEqual(mod.direct_metrics(raw({"hps":{"avg":250}}),"spec-13")[0],{"hps":250})
        tank={"dps":{"avg":0},"threat":{"avg":200},"dtps":{"avg":50},"chanceOfDeath":0}
        for spec in mod.TANKS:
            self.assertEqual(mod.direct_metrics(raw(tank),spec)[0]["tps"],200)
            with self.assertRaises(ValueError):mod.direct_metrics(raw({"dps":{"avg":100}}),spec)
        with self.assertRaises(ValueError):mod.direct_metrics(raw(healer),"spec-1")
        self.assertEqual(mod.direct_metrics(raw(healer),"spec-1",allow_zero=True)[0]["dps"],0)
        with self.assertRaises(ValueError):mod.direct_metrics(raw(healer,healer),"spec-13")

    def test_set_trials_plan_preserves_control_conditions(self):
        import copy
        path=SCRIPT.with_name("run-set-trials.py")
        loader=importlib.util.spec_from_file_location("set_trials",path)
        sets=importlib.util.module_from_spec(loader)
        loader.loader.exec_module(sets)
        def item(i,slot,name="",**kwargs):
            return {"id":i,"slot":slot,"item_class":"Armor","subclass":"Plate","item_set":name,
                    "source_summary":"Dungeon fixture","item_level":60,"quality":3,"required_level":60,**kwargs}
        items=[item(1,"Head","Fixture"),item(2,"Shoulder","Fixture"),item(3,"Chest"),
               item(4,"Head"),item(5,"Shoulder"),item(6,"Chest","Fixture"),
               item(7,"Head",required_reputation="Exalted")]
        gear=[{} for _ in range(17)]
        for i,j in [(0,1),(2,2),(4,3)]:gear[i]={"id":j,"enchant":99}
        request={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"},"talentsString":"fixture"}]}]},"encounter":{"duration":180},"simOptions":{"iterations":1000}}
        before=copy.deepcopy(request)
        registry=[{"name":"Fixture","id":99,"bonuses":[{"pieces":2},{"pieces":3},{"pieces":4}]}]
        plan=sets.set_plan(request,"spec-1",items,registry)
        self.assertIsNotNone(plan)
        self.assertEqual(plan["thresholds"],[2,3])
        self.assertEqual(plan["registeredThresholds"],[2,3,4])
        self.assertEqual([x[0] for x in plan["cases"]],[0,2,3,1])
        self.assertEqual(plan["adjacentCounts"],[1])
        self.assertEqual(len(plan["items"]),3)
        self.assertEqual(request,before)
        for n,req in plan["cases"]:
            g=sets.player(req)["equipment"]["items"]
            self.assertEqual(sum(x.get("id") in (1,2,6) for x in g),n)
            self.assertTrue(all("enchant" not in g[i] for i in (0,2,4)))
            self.assertNotIn(7,[x.get("id") for x in g])
            self.assertEqual(req["encounter"],request["encounter"])
            self.assertEqual(req["simOptions"],request["simOptions"])
        # Production pools must reject unverified high-scoring scatter and set pieces.
        allowed=[x for x in items if x["id"] not in (6,7)]
        strict=sets.set_plan(request,"spec-1",items,registry,prepared=sets.prepare_catalog(items,allowed))
        self.assertEqual(strict["thresholds"],[2])
        self.assertNotIn(6,{x["setId"] for x in strict["items"]})
        self.assertIsNone(sets.set_plan(request,"spec-1",items,registry,prepared=sets.prepare_catalog(items,[])))
        swapped=copy.deepcopy(request)
        sets.player(swapped)["enableItemSwap"]=True
        self.assertIsNone(sets.set_plan(swapped,"spec-1",items,registry))

    def test_unadmitted_original_can_be_replaced_by_two_admitted_controls(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,slot,name="",strength=0):
            return {"id":i,"slot":slot,"item_class":"Armor","subclass":"Plate","item_set":name,"source_summary":"fixture","item_level":60,"quality":3,"required_level":60,"strength":strength}
        items=[item(1,"Head",strength=999),item(2,"Shoulder",strength=999),item(3,"Head","Fixture",10),item(4,"Shoulder","Fixture",10),item(5,"Head",strength=5),item(6,"Shoulder",strength=5)]
        gear=[{} for _ in range(17)];gear[0]={"id":1,"enchant":99};gear[2]={"id":2,"enchant":99}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        original=mod.copy.deepcopy(req)
        registry=[{"name":"Fixture","id":99,"bonuses":[{"pieces":2}]}]
        for ep in (None,{"catalogWeights":{"strength":1}}):
            with self.subTest(ep=ep):
                plan=sets.set_plan(req,"spec-1",items,registry,prepared=sets.prepare_catalog(items,items[2:]),ep=ep)
                self.assertIsNotNone(plan)
                self.assertEqual(plan["thresholds"],[2])
                for count,case in plan["cases"]:
                    actual=sets.player(case)["equipment"]["items"]
                    self.assertTrue({actual[0]["id"],actual[2]["id"]}<={3,4,5,6})
                    self.assertTrue(all("enchant" not in actual[i] for i in (0,2)))
                    self.assertEqual(sum(actual[i]["id"] in (3,4) for i in (0,2)),count)
                self.assertEqual(req,original)
                self.assertIsNone(sets.set_plan(req,"spec-1",items,registry,prepared=sets.prepare_catalog(items,items[2:5]),ep=ep))
                self.assertIsNone(sets.set_plan(req,"spec-1",items,registry,prepared=sets.prepare_catalog(items,items[3:]),ep=ep))

    def test_unadmitted_worn_set_piece_can_use_admitted_alias_piece(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,slot,name=""):
            return {"id":i,"slot":slot,"item_class":"Armor","subclass":"Plate","item_set":name,
                    "source_summary":"fixture","item_level":60,"quality":3,"required_level":60}
        items=[item(1,"Head","Fixture"),item(2,"Shoulder","Fixture"),item(3,"Head","Fixture"),
               item(4,"Head"),item(5,"Shoulder")]
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        registry=[{"name":"Fixture","bonuses":[{"pieces":2}]}]
        plan=sets.set_plan(req,"spec-1",items,registry,prepared=sets.prepare_catalog(items,items[1:]))
        self.assertIsNotNone(plan)
        self.assertEqual(plan["thresholds"],[2])
        for n,case in plan["cases"]:
            ids={x.get("id") for x in sets.player(case)["equipment"]["items"] if x.get("id")}
            self.assertNotIn(1,ids)
            self.assertEqual(len(ids & {2,3}),n)
        reasons={}
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry,prepared=sets.prepare_catalog(items,[]),diagnostics=reasons))
        self.assertGreater(reasons.get("missing_admitted_set_replacement",0),0)
        self.assertGreater(reasons.get("cannot_remove_all_worn_set_pieces",0),0)

    def test_ring_set_adjacent_counts(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,name):
            return {"id":i,"slot":"Finger","item_class":"Armor","subclass":"Miscellaneous","item_set":name,"source_summary":"fixture","item_level":60,"quality":3,"required_level":60}
        items=[item(1,"Ring Set"),item(2,"Ring Set"),item(3,""),item(4,"")]
        gear=[{} for _ in range(17)]
        gear[10]={"id":1};gear[11]={"id":2}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        plan=sets.set_plan(req,"spec-1",items,[{"name":"Ring Set","bonuses":[{"pieces":2}]}])
        self.assertEqual([x[0] for x in plan["cases"]],[0,2,1])
        self.assertEqual(sorted(plan["positions"]),[10,11])
        for count,r in plan["cases"]:
            ids=[x.get("id") for x in sets.player(r)["equipment"]["items"][10:12]]
            self.assertEqual(len(set(ids)),2)
            self.assertEqual(sum(i in (1,2) for i in ids),count)

    def test_set_trials_exclusive_reward_groups(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,slot,name="",strength=0):
            return {"id":i,"slot":slot,"item_class":"Armor","subclass":"Miscellaneous","item_set":name,"source_summary":"fixture","item_level":60,"quality":3,"required_level":60,"strength":strength}
        for first,second,third,slot,positions in ((13965,13966,13968,"Trinket",(12,13)),(272437,272438,272439,"Trinket",(12,13)),(275968,275969,275984,"Finger",(10,11))):
            with self.subTest(group=first):
                items=[item(1,slot,"Fixture"),item(2,slot,"Fixture"),item(first,slot,strength=100),item(second,slot,strength=90),item(third,slot,strength=80),item(3,slot,strength=10)]
                gear=[{} for _ in range(17)]
                gear[positions[0]]={"id":1};gear[positions[1]]={"id":2}
                req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
                registry=[{"name":"Fixture","bonuses":[{"pieces":2}]}]
                plan=sets.set_plan(req,"spec-1",items,registry,ep={"catalogWeights":{"strength":1}})
                self.assertIsNotNone(plan)
                self.assertEqual([n for n,_ in plan["cases"]],[0,2,1])
                for n,r in plan["cases"]:
                    ids=[x["id"] for x in sets.player(r)["equipment"]["items"] if x.get("id")]
                    self.assertTrue(sets.compatible_gear_ids(ids))
                    self.assertEqual(sum(i in (1,2) for i in ids),n)
                    if n==0:self.assertEqual(set(ids),{first,3})
                self.assertIsNone(sets.set_plan(req,"spec-1",[x for x in items if x["id"]!=3],registry,ep={"catalogWeights":{"strength":1}}))
                gear[positions[0]]={"id":first};gear[positions[1]]={"id":second}
                self.assertIsNone(sets.set_plan(req,"spec-1",items,registry))

    def test_set_trials_merge_aliases_and_verify_full_equipment_count(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,slot,name="",**kwargs):
            return {"id":i,"slot":slot,"item_class":"Armor","subclass":"Plate","item_set":name,"source_summary":"fixture","item_level":60,"quality":3,"required_level":60,**kwargs}
        items=[item(1,"Head","Primary"),item(2,"Shoulder","Alias"),item(3,"Head"),item(4,"Shoulder")]
        gear=[{} for _ in range(17)]
        gear[0]={"id":1};gear[2]={"id":2}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        registry=[{"name":"Primary","alternativeName":"Alias","id":99,"bonuses":[{"pieces":2}]}]
        plan=sets.set_plan(req,"spec-1",items,registry)
        self.assertIsNotNone(plan)
        self.assertEqual(plan["name"],"Primary")
        self.assertEqual(plan["thresholds"],[2])
        self.assertEqual([n for n,_ in plan["cases"]],[0,2,1])
        for count,r in plan["cases"]:
            ids=[x["id"] for x in sets.player(r)["equipment"]["items"] if x.get("id")]
            self.assertEqual(sum(i in (1,2) for i in ids),count)
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry,excluded=("Primary",)))
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry,excluded=("Alias",)))
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry+[{"name":"Alias","bonuses":[{"pieces":2}]}]))
        gear[0]={"id":3};gear[2]={"id":4}
        self.assertIsNotNone(sets.set_plan(req,"spec-1",items,registry))
        gear[14]={"id":5}
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry))
        weapon={**item(5,"Main Hand","Alias"),"item_class":"Weapon","subclass":"Sword"}
        self.assertIsNone(sets.set_plan(req,"spec-1",items+[weapon],registry))
        self.assertIsNotNone(sets.set_plan(req,"spec-1",items+[{**weapon,"item_set":""}],registry))
        gear[14]={}
        single=sets.set_plan(req,"spec-1",items,[{"name":"Primary","bonuses":[{"pieces":1}]}])
        self.assertIsNotNone(single)
        self.assertEqual(single["thresholds"],[1])
        self.assertEqual([n for n,_ in single["cases"]],[0,1])

    def test_native_baseline_recovery_is_never_admission(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,slot,name=""):
            return {"id":i,"slot":slot,"item_class":"Armor","subclass":"Plate","item_set":name,
                    "source_summary":"fixture","item_level":60,"quality":3,"required_level":60}
        items=[item(3,"Head","Fixture"),item(4,"Shoulder","Fixture"),item(5,"Head"),item(6,"Shoulder")]
        metadata={"items":{"1":[1,0,0,4,0,60],"2":[3,0,0,4,0,60],"99":[13,4,4,0,0,60]},
                  "setIds":{"1":7,"2":0,"99":0},"baselineItems":{"1":["Old Head",60,3,"Fixture"],"2":["Old Shoulder",60,3,""],"99":["Weapon",60,3,""]}}
        for item_row in items:
            metadata["items"][str(item_row["id"])]=[1 if item_row["slot"]=="Head" else 3,0,0,4,0,60]
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2};gear[14]={"id":99}
        request={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        registry=[{"name":"Fixture","bonuses":[{"pieces":2}]}]
        prepared=sets.prepare_catalog(items,items,metadata)
        self.assertEqual(prepared[2],{3,4,5,6})
        self.assertTrue(prepared[0][1]["nativeBaselineOnly"])
        self.assertFalse(sets.eligible(prepared[0][1],"Warrior"))
        reasons={}
        plan=sets.set_plan(request,"spec-1",items,registry,prepared=prepared,diagnostics=reasons)
        self.assertIsNotNone(plan)
        self.assertEqual(reasons["native_baseline_recovered"],1)
        for n,case in plan["cases"]:
            ids={x.get("id") for x in sets.player(case)["equipment"]["items"] if x.get("id")}
            self.assertNotIn(1,ids);self.assertNotIn(2,ids);self.assertIn(99,ids)
            self.assertEqual(len(ids & {3,4}),n)
        reasons={}
        self.assertIsNone(sets.set_plan(request,"spec-1",items,registry,prepared=sets.prepare_catalog(items,items),diagnostics=reasons))
        self.assertEqual(reasons["missing_item_id:99"],1)
        self.assertIsNone(sets.set_plan(request,"spec-1",items,registry,prepared=sets.prepare_catalog(items,items[:2],metadata)))

    def test_native_set_identity_distinguishes_same_name_reissues(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,slot,name=""):
            return {"id":i,"slot":slot,"item_class":"Armor","subclass":"Plate","item_set":name,
                    "source_summary":"fixture","item_level":60,"quality":3,"required_level":60}
        items=[item(1,"Head"),item(2,"Shoulder"),item(3,"Head","Different translated name"),
               item(4,"Shoulder","Fixture"),item(5,"Shoulder","Fixture"),item(6,"Head","Fixture")]
        registry=[{"name":"Fixture","id":7,"bonuses":[{"pieces":2}]}]
        metadata={"items":{str(x["id"]):[1 if x["slot"]=="Head" else 3,0,0,4,0,60] for x in items},
                  "setIds":{"1":0,"2":0,"3":7,"4":7,"5":8,"6":8},
                  "baselineItems":{"1":["Old Head",60,3,""],"2":["Old Shoulder",60,3,""],"3":["Set Head",60,3,"Different native name"],"4":["Set Shoulder",60,3,"Fixture"],"5":["Reissue Shoulder",60,3,"Fixture"],"6":["Reissue Head",60,3,"Fixture"]}}
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        prepared=sets.prepare_catalog(items,items,metadata,registry)
        plan=sets.set_plan(req,"spec-1",items,registry,prepared=prepared)
        self.assertIsNotNone(plan)
        self.assertEqual({r["setId"] for r in plan["items"]},{3,4})
        for n,case in plan["cases"]:
            ids={x.get("id") for x in sets.player(case)["equipment"]["items"] if x.get("id")}
            self.assertFalse(ids & {5,6})
            self.assertEqual(len(ids & {3,4}),n)
        bad=sets.prepare_catalog(items,items,metadata,[{"name":"Fixture","id":9,"bonuses":[{"pieces":2}]}])
        self.assertIsNone(sets.set_plan(req,"spec-1",items,[{"name":"Fixture","id":9,"bonuses":[{"pieces":2}]}],prepared=bad))

    def test_worn_research_control_never_admits_original_set(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,slot,name=""):
            return {"id":i,"slot":slot,"item_class":"Armor","subclass":"Plate","item_set":name,
                    "source_summary":"fixture","item_level":60,"quality":3,"required_level":60}
        items=[item(1,"Head","Fixture"),item(2,"Shoulder","Fixture"),item(3,"Head"),item(4,"Shoulder"),item(5,"Hands","Fixture")]
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2}
        request={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        registry=[{"name":"Fixture","bonuses":[{"pieces":2}]}]
        prepared=sets.prepare_catalog(items,items[2:4])
        self.assertIsNone(sets.set_plan(request,"spec-1",items,registry,prepared=prepared))
        plan=sets.set_plan(request,"spec-1",items,registry,prepared=prepared,worn_research=True)
        self.assertTrue(plan["researchOnly"])
        self.assertEqual(plan["thresholds"],[2])
        for n,case in plan["cases"]:
            ids={x.get("id") for x in sets.player(case)["equipment"]["items"] if x.get("id")}
            self.assertEqual(len(ids & {1,2}),n)
            self.assertNotIn(5,ids)
            if n==0:self.assertEqual(ids,{3,4})
        self.assertIsNone(sets.set_plan(request,"spec-1",items,registry,prepared=sets.prepare_catalog(items,items[2:3]),worn_research=True))

    def test_native_research_pool_preserves_spec_eligibility(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,slot,name="",specs=None):
            r={"id":i,"slot":slot,"item_class":"Armor","subclass":"Plate","item_set":name,"source_summary":"fixture","item_level":60,"quality":3,"required_level":60}
            if specs is not None:r.update(nativeResearchOnly=True,allowedSpecs=specs)
            return r
        items=[item(1,"Head"),item(2,"Shoulder"),item(3,"Head","Fixture",["spec-1"]),item(4,"Shoulder","Fixture",["spec-2"])]
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        registry=[{"name":"Fixture","bonuses":[{"pieces":2}]}]
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry,prepared=sets.prepare_catalog(items,items),research_pool=True))
        items[3]["allowedSpecs"]=["spec-1"]
        plan=sets.set_plan(req,"spec-1",items,registry,prepared=sets.prepare_catalog(items,items),research_pool=True)
        self.assertIsNotNone(plan)
        self.assertTrue(plan["researchOnly"])
        self.assertTrue(plan["researchPool"])

    def test_research_cross_armor_and_formal_role_eligibility(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,slot,sub,name="",specs=None):
            r={"id":i,"slot":slot,"item_class":"Armor","subclass":sub,"item_set":name,"source_summary":"fixture","item_level":60,"quality":3,"required_level":60}
            if specs is not None:r["allowedSpecs"]=specs
            return r
        items=[item(1,"Head","Plate"),item(2,"Shoulder","Plate"),item(3,"Head","Leather","Fixture",["spec-1"]),item(4,"Shoulder","Mail","Fixture",["spec-1"])]
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        registry=[{"name":"Fixture","bonuses":[{"pieces":2}]}]
        prep=sets.prepare_catalog(items,items)
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry,prepared=prep))
        plan=sets.set_plan(req,"spec-1",items,registry,prepared=prep,research_pool=True)
        self.assertIsNotNone(plan)
        self.assertTrue(plan["crossArmor"])
        self.assertTrue(plan["researchOnly"])
        items[3]["allowedSpecs"]=["spec-2"]
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry,prepared=sets.prepare_catalog(items,items),research_pool=True))

    def test_set_trial_portfolio_prefers_formal_and_complete_thresholds(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def entry(name,ident,thresholds,research,label):
            return ({"setName":name,"setId":ident,"thresholds":thresholds,
                     "registeredThresholds":[2,4,6],"adjacentCounts":[],
                     "researchOnly":research,"baseLabel":label},[label])
        early=entry("Fixture",7,[2,4,6],True,"early")
        late=entry("Alias",7,[2],False,"late")
        complete=entry("Other",8,[2,4,6],False,"complete")
        partial=entry("Other",8,[2],False,"partial")
        research=entry("Third",9,[2,4],True,"research")
        chosen=sets.select_set_trial_plans([early,late,partial,complete,research])
        self.assertEqual(chosen,[complete,late,research])
        self.assertEqual(sets.select_set_trial_plans([early,late],1),[late])

    def test_set_trial_full_effect_coverage_and_metadata(self):
        import hashlib
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        gear=[{} for _ in range(17)]
        gear[0]={"id":11,"enchant":99};gear[1]={"id":12};gear[14]={"id":19323}
        coverage={"missingItemIds":{19323},"missingEnchantIds":{99},"missingSetBonuses":{162:[2,4]}}
        metadata={"metadataVersion":2,"setIds":{"11":162,"12":162,"19323":0}}
        expected={"missingEffectItemIds":[19323],"missingEffectEnchantIds":[99],"missingSetThresholds":[{"setId":162,"threshold":2}]}
        self.assertEqual(sets.set_trial_effect_coverage(gear,coverage,metadata),expected)
        self.assertIsNone(sets.set_trial_effect_coverage(gear,coverage)["missingSetThresholds"])
        self.assertIsNone(sets.set_trial_effect_coverage(gear,coverage,{"setIds":{"11":162}})["missingSetThresholds"])
        self.assertTrue(all(v is None for v in sets.set_trial_effect_coverage(gear,None,metadata).values()))
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)/"native-engine";folder.mkdir()
            raw=json.dumps(metadata).encode()
            (folder/"items.json").write_bytes(raw)
            manifest={"format":"tomb-wasm/1","commit":sets.mod.COMMIT,"verified":True,"assets":{"items.json":{"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}}}
            (folder/"manifest.json").write_text(json.dumps(manifest))
            self.assertEqual(sets.set_trial_metadata(tmp),metadata)
            (folder/"items.json").write_bytes(raw+b" ")
            self.assertIsNone(sets.set_trial_metadata(tmp))

    def test_guild_standard_targets(self):
        source={"player":{"rotation":{"type":"TypeAPL"},"inFrontOfTarget":True},"encounter":{"duration":180,"targets":[{}]},"debuffs":{"sunderArmor":True,"curseOfElements":True,"judgementOfWisdom":True}}
        request=mod.direct_request(source)
        for key,level,hp,count in (("guild-50k",60,50000,1),("guild-boss",63,300000,1),("guild-5x50k",60,50000,5)):
            for sid,tank in (("spec-1",False),("spec-3",True)):
                result=mod.guild_scenario(request,sid,key)
                self.assertEqual(result["raid"]["parties"][0]["players"][0]["inFrontOfTarget"],tank)
                self.assertEqual(len(result["encounter"]["targets"]),count)
                for target in result["encounter"]["targets"]:
                    self.assertEqual(target["level"],level)
                    self.assertEqual(target["stats"][29],hp)
                    self.assertEqual(sum(target["stats"]),hp)
                    self.assertEqual(target["tankIndex"],0 if tank else -1)
                self.assertEqual(result["raid"]["debuffs"],{"judgementOfWisdom":True})
        self.assertTrue(request["raid"]["parties"][0]["players"][0]["inFrontOfTarget"])
        self.assertEqual(len(request["encounter"]["targets"]),1)

    def test_native_per_target_damage(self):
        request={"encounter":{"targets":[{"stats":[0]*29+[50000]+[0]*9} for _ in range(5)]}}
        result={"encounterMetrics":{"targets":[{"dtps":{"avg":v}} for v in (1000,500,250,100,0)]}}
        rows=mod.native_target_damage(result,request)
        self.assertEqual(len(rows),5)
        self.assertEqual([r["timeEstimate"] for r in rows],[50,100,200,500,None])
        self.assertEqual([r["index"] for r in rows],list(range(5)))
        self.assertEqual(mod.native_target_damage({"encounterMetrics":{"targets":[]}},request),[])
        result["encounterMetrics"]["targets"][0]["dtps"]["avg"]=-1
        self.assertEqual(mod.native_target_damage(result,request),[])

    def test_upstream_consumables(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            registry=root/mod.CONSUMABLE_REGISTRY
            registry.parent.mkdir(parents=True)
            registry.write_text("export const DenseSharpeningStone = { id: 12404 };\nexport const InstantPoisonVI = { id: 8928 };\nexport const DeadlyPoisonIV = { id: 8985 };\nexport const TestFood = { id: 123 };\n",encoding="utf-8")
            p=root/"ui/specs/rogue/dps/presets.ts"
            p.parent.mkdir(parents=True)
            p.write_text("export const DefaultConsumables = ConsumesSpec.create({\n // comment: ignore\n foodId: Consumables.TestFood.id,\n mhWeaponImbueId: Consumables.InstantPoisonVI.id,\n ohWeaponImbueId: Consumables.DeadlyPoisonIV.id,\n extraIds: [Consumables.TestFood.id,],\n});",encoding="utf-8")
            c=mod.upstream_consumables(root,"rogue/dps","muti")
            self.assertEqual(c,{"foodId":123,"mhWeaponImbueId":8928,"ohWeaponImbueId":8985,"extraIds":[123]})
            w=root/"ui/specs/warrior/dps/presets.ts"
            w.parent.mkdir(parents=True)
            w.write_text("export const DefaultConsumables = ConsumesSpec.create({mhImbueId: Consumables.TestFood.id, ohImbueId: Consumables.TestFood.id,});",encoding="utf-8")
            self.assertEqual(mod.upstream_consumables(root,"warrior/dps","prebis_arms"),{"mhImbueId":12404,"ohImbueId":0})
            p.write_text("export const DefaultConsumables = ConsumesSpec.create({foodId: Consumables.Unknown.id,});",encoding="utf-8")
            with self.assertRaises(ValueError):
                mod.upstream_consumables(root,"rogue/dps","muti")

    def test_guild_schedule_baselines_and_variants(self):
        first=[("spec-1","base","json","a",None),("spec-2","base","json","b",None)]
        extra=[("spec-1","alt","json","c",None),("spec-2","alt","json","d",None)]
        siml=[("spec-7","base","settings","apl","source","config")]
        siml_extra=[("spec-7","alt","settings2","apl2","source2","config")]
        schedule=mod.guild_schedule(first,extra,siml,siml_extra)
        self.assertEqual(len(schedule),18)
        self.assertEqual({(j[0],key) for j,key in schedule[:9]},{(sid,key) for sid in ("spec-1","spec-2","spec-7") for key in mod.GUILD_SCENARIOS})
        self.assertTrue(all(j[1]=="base" for j,key in schedule[:9]))
        self.assertTrue(all(j[1]=="alt" for j,key in schedule[9:]))
        self.assertEqual([key for _,key in schedule[:3]], ["guild-50k"]*3)
        self.assertEqual([key for _,key in schedule[3:9]], ["guild-boss","guild-5x50k"]*3)
        self.assertEqual(mod.guild_schedule([],[],[],[]), [])

    def test_guild_case_budget_reserves_all_baselines(self):
        self.assertEqual(mod.guild_case_seconds(0, 0, 23, 69), 800/23)
        self.assertEqual(mod.guild_case_seconds(800, 22, 23, 69), 0)
        self.assertEqual(mod.guild_case_seconds(800, 23, 23, 69), 400/46)
        self.assertEqual(mod.guild_case_seconds(1190, 67, 23, 69), 5)
        self.assertEqual(mod.guild_case_seconds(1190, 69, 23, 69), 10)
        self.assertEqual(mod.guild_case_seconds(1201, 69, 23, 69), 0)

    def test_baseline_case_budget_and_shared_cli_deadline(self):
        self.assertEqual(mod.baseline_case_seconds(800, 23), 800/23)
        self.assertEqual(mod.baseline_case_seconds(100, 1), 45)
        self.assertEqual(mod.baseline_case_seconds(0, 4), 0)
        self.assertEqual(mod.baseline_case_seconds(10, 0), 0)
        with patch.object(mod.time, "monotonic", side_effect=[100, 103, 110, 121]), patch.object(mod.subprocess, "run") as run:
            run.return_value.stdout = '{}'
            with mod.invocation_budget(20):
                mod.invoke("cli", ".", ["parse"])
                mod.invoke("cli", ".", ["sim"])
                with self.assertRaises(mod.subprocess.TimeoutExpired):
                    mod.invoke("cli", ".", ["late"])
            self.assertEqual([c.kwargs["timeout"] for c in run.call_args_list], [17, 10])
        self.assertIsNone(mod._invocation_deadline)
        with patch.object(mod.time, "monotonic", side_effect=[100, 102, 104, 110]), patch.object(mod.subprocess, "run") as run:
            run.return_value.stdout = '{}'
            with mod.invocation_budget(20):
                with mod.invocation_budget(100):
                    mod.invoke("cli", ".", ["nested"])
                mod.invoke("cli", ".", ["outer"])
            self.assertEqual([c.kwargs["timeout"] for c in run.call_args_list], [16, 10])
        self.assertIsNone(mod._invocation_deadline)

    def test_local_guild_batch_validation(self):
        loader=importlib.util.spec_from_file_location("guild_batch",SCRIPT.with_name("run-guild-batch.py"))
        batch=importlib.util.module_from_spec(loader);loader.loader.exec_module(batch)
        source={"player":{"dpsWarrior":{},"rotation":{"type":"TypeAPL"},"equipment":{"items":[{"id":1}]+[{} for _ in range(16)]}},"encounter":{"duration":60,"targets":[{}]}}
        baseline=mod.direct_request(source)
        cases=[]
        for key in mod.GUILD_SCENARIOS:
            r=mod.guild_scenario(baseline,"spec-1",key)
            cases.append({"scenario":key,"variant":0,"name":"原始配裝","request":r})
            alt=mod.copy.deepcopy(r);batch.get_player(alt)["equipment"]["items"][0]={"id":2,"enchant":99}
            cases.append({"scenario":key,"variant":1,"name":"候選","request":alt})
        data={"format":"tomb-guild-batch/1","commit":mod.COMMIT,"spec":"spec-1","cases":cases}
        self.assertEqual(batch.validate(data)[0],"spec-1")
        self.assertEqual(len(batch.validate(data)[1]),6)
        different=mod.copy.deepcopy(data)
        batch.get_player(different["cases"][1]["request"])["talentsString"]="changed"
        with self.assertRaises(ValueError):batch.validate(different)
        different=mod.copy.deepcopy(data)
        for c in different["cases"][2:4]:batch.get_player(c["request"])["talentsString"]="changed"
        with self.assertRaises(ValueError):batch.validate(different)
        different=mod.copy.deepcopy(data);different["cases"][1]["request"]["encounter"]["targets"][0]["stats"][27]=100
        with self.assertRaises(ValueError):batch.validate(different)
        result={"iterationsDone":mod.ITERATIONS,"avgIterationDuration":60,"raidMetrics":{"parties":[{"players":[{"dps":{"avg":123,"stdev":20}}]}]}}
        self.assertEqual(batch.metrics(result,cases[0]["request"],"spec-1")["metrics"],{"dps":123,"dpsStdev":20})

    def test_ep_presets_and_profession_gated_set(self):
        def load(filename):
            loader=importlib.util.spec_from_file_location(filename,SCRIPT.with_name(filename))
            module=importlib.util.module_from_spec(loader);loader.loader.exec_module(module)
            return module
        ep=load("build-ep-presets.py")
        rows=ep.parse_weights("export const Test = PresetUtils.makePresetEpWeights('test', Stats.fromMap({ [Stat.StatAgility]: 2, [Stat.StatHitRating]: 5, [Stat.StatHasteRating]: -0.1, [Stat.StatAttackPower]: 1 }, { [PseudoStat.PseudoStatMainHandDps]: 10 }));","Test")
        self.assertEqual(rows["catalogWeights"],{"agility":2,"attack_power":1})
        self.assertIn("HitRating",rows["omitted"])
        self.assertIn("HasteRating",rows["omitted"])
        self.assertIn("PseudoStat.MainHandDps",rows["omitted"])
        parser=load("build-set-effects.py")
        parsed=parser.parse_sets('var X=core.NewItemSet(core.ItemSet{ID: 99,Name:"Fixture",RequiredProfession:proto.Profession_Tailoring,Bonuses:map[int32]core.ApplySetBonus{2:effect,}})',"sim/example.go")
        self.assertEqual(parsed[0]["requiredProfession"],"Tailoring")
        sets=load("run-set-trials.py")
        def item(i,slot,name="",agility=1,level=60):
            return {"id":i,"slot":slot,"item_class":"Armor","subclass":"Plate","item_set":name,"source_summary":"fixture","item_level":level,"quality":3,"agility":agility,"required_level":60}
        items=[item(1,"Head","Fixture",10),item(2,"Shoulder","Fixture",10),item(3,"Head","",1),item(4,"Shoulder","",1),item(5,"Head","",30,65),item(6,"Shoulder","",25,65)]
        gear=[{} for _ in range(17)]
        gear[0]={"id":1};gear[2]={"id":2}
        request={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"},"profession1":"Engineering"}]}]}}
        self.assertIsNone(sets.set_plan(request,"spec-1",items,parsed,ep=rows))
        sets.player(request)["profession2"]=11
        plan=sets.set_plan(request,"spec-1",items,parsed,ep=rows)
        self.assertIsNotNone(plan)
        self.assertEqual({x["scatterId"] for x in plan["items"]},{5,6})
        self.assertEqual(plan["requiredProfession"],"Tailoring")
        self.assertEqual({x["scatterScore"] for x in plan["items"]},{50,60})
        self.assertIsNotNone(sets.set_plan(request,"spec-1",items,parsed))
        items.append({**item(7,"Head","",40,65),"subclass":"Leather"})
        cross=sets.set_plan(request,"spec-1",items,parsed,ep=rows)
        self.assertTrue(cross["crossArmor"])
        self.assertIn(7,{x["scatterId"] for x in cross["items"]})
        same=sets.set_plan(request,"spec-1",items,parsed)
        self.assertFalse(same["crossArmor"])
        self.assertNotIn(7,{x["scatterId"] for x in same["items"]})
        profiles={"spec-2":[{"variant":"fury"},{"variant":"fury2h"}]}
        self.assertEqual(sets.profile_for(profiles,"spec-2","狂怒／雙手")["variant"],"fury2h")
        self.assertEqual(sets.profile_for(profiles,"spec-2","狂怒／雙持")["variant"],"fury")
        self.assertIsNone(sets.profile_for(profiles,"spec-19","秘法"))

    def test_set_trials_preserve_inactive_swap_references(self):
        loader=importlib.util.spec_from_file_location("set_trials",SCRIPT.with_name("run-set-trials.py"))
        sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
        def item(i,slot,name=""):
            return {"id":i,"slot":slot,"item_class":"Armor","subclass":"Plate","item_set":name,
                    "source_summary":"fixture","item_level":60,"quality":3,"required_level":60}
        items=[item(1,"Head","Fixture"),item(2,"Shoulder","Fixture"),item(3,"Head"),item(4,"Shoulder")]
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2}
        rotation={"type":"TypeAPL","priorityList":[{"action":{"itemSwap":{"swapSet":"Swap1"}}}]}
        p={"equipment":{"items":gear},"rotation":rotation}
        req={"raid":{"parties":[{"players":[p]}]}}
        registry=[{"name":"Fixture","bonuses":[{"pieces":2}]}]
        plan=sets.set_plan(req,"spec-1",items,registry)
        self.assertIsNotNone(plan)
        for count,variant in plan["cases"]:
            self.assertEqual(sets.player(variant)["rotation"],rotation)
            self.assertNotIn("itemSwap",sets.player(variant))
        p["itemSwap"]={"items":[{} for _ in range(17)]}
        self.assertIsNotNone(sets.set_plan(req,"spec-1",items,registry))
        p["enableItemSwap"]=True
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry))
        p["enableItemSwap"]=False;p["itemSwap"]["items"][14]={"id":7}
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry))
        p["itemSwap"]={"unexpected":True}
        self.assertIsNone(sets.set_plan(req,"spec-1",items,registry))
        p["itemSwap"]=None
        self.assertIsNotNone(sets.set_plan(req,"spec-1",items,registry))

    def test_feral_fixed_apl_removes_only_mcp_swap_strategy(self):
        raw="""siml 1
spec feral_cat_druid
var ${Ready to return to the main weapon} =
    active_item_swap_set(swap1)
    and current_time >= 30s
var ${Ready to activate MCP} = true
prepull:
  -33s item_swap(swap1) if spell(item.manual_crowd_pummeler).is_known
  -1s cast prowl
  -0.01s item_swap(main) if not active_item_swap_set(swap1)
priority:
  /// After MCP haste expires, re-equip the main weapon
  item_swap(main) if $ready_to_return_to_the_main_weapon
  cast item.manual_crowd_pummeler if $ready_to_activate_mcp
  cast shifting_power
  cast rip
"""
        result=mod.feral_fixed_apl(raw)
        self.assertIn("cast shifting_power",result)
        self.assertIn("cast rip",result)
        self.assertIn("cast prowl",result)
        self.assertNotIn("item_swap",result)
        self.assertNotIn("manual_crowd_pummeler",result)
        self.assertNotIn("ready_to_activate_mcp",result)
        with self.assertRaises(ValueError):mod.feral_fixed_apl(raw+"  item_swap(main)\n")
        req={"raid":{"parties":[{"players":[{"race":"RaceNightElf","rotation":{"type":"TypeAPL"}}]}]}}
        mod.validate_feral_fixed_request("spec-26",req)
        player=req["raid"]["parties"][0]["players"][0]
        player["race"]=5
        mod.validate_feral_fixed_request("spec-26",req)
        player["race"]=4
        with self.assertRaises(ValueError):mod.validate_feral_fixed_request("spec-26",req)
        player["race"]="RaceNightElf"
        player["enableItemSwap"]=True
        with self.assertRaises(ValueError):mod.validate_feral_fixed_request("spec-26",req)

    def test_guild_alliance_races_follow_pinned_forever_class_eligibility(self):
        for sid,race,expected in [("spec-22","RaceOrc","RaceHuman"),("spec-16","RaceWindshaperSkyborne","RaceDwarf"),("spec-25","RaceWindshaperSkyborne","RaceNightElf"),("spec-25","RaceHighOrderSkyborne","RaceHighOrderSkyborne"),("spec-7",None,"RaceHuman"),("spec-17","RaceDwarf","RaceDwarf"),("spec-26",5,5),("spec-28","RaceTauren","RaceNightElf")]:
            req={"raid":{"parties":[{"players":[{"race":race,"talentsString":"unchanged","rotation":{"type":"TypeAPL"}}]}]}}
            audit=mod.guild_alliance_race(sid,req)
            player=req["raid"]["parties"][0]["players"][0]
            self.assertEqual(player["race"],expected)
            self.assertEqual(player["talentsString"],"unchanged")
            self.assertEqual(player["rotation"],{"type":"TypeAPL"})
            self.assertEqual(audit["changed"],race!=expected)
        req={"raid":{"parties":[{"players":[{"race":"OtherVersionRace"}]}]}}
        with self.assertRaises(ValueError):mod.guild_alliance_race("spec-25",req)

if __name__=="__main__":
    unittest.main()
