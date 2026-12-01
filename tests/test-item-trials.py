import importlib.util, unittest
from pathlib import Path
p=Path(__file__).resolve().parents[1]/"scripts/run-item-trials.py"
spec=importlib.util.spec_from_file_location("item_trials",p)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class Trials(unittest.TestCase):
    def test_partial_ep_samples_lower_level_formal_challenger_and_draft(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        meta={"items":{str(i):[1,0,0,2,0,60] for i in range(1,5)},
              "setIds":{str(i):0 for i in range(1,5)},
              "baselineItems":{"1":["Old",60,3,""],"2":["Control",60,3,""],"3":["High level",65,3,""],"4":["High strength",55,3,""]}}
        def item(i,strength):
            return {"id":i,"item_class":"Armor","slot":"Head","subclass":"Leather","source_summary":"fixture","quality":3,"allowedSpecs":["spec-1"],"strength":strength}
        formal=[item(2,5),item(3,10),item(4,30)]
        ep={"label":"Fixture","variant":"arms","catalogWeights":{"strength":2}}
        self.assertEqual(m.candidate_plans(req,"spec-1",formal,[],meta,admitted_pair=True)[0][0]["itemId"],3)
        row=m.candidate_plans(req,"spec-1",formal,[],meta,admitted_pair=True,ep=ep)[0][0]
        self.assertEqual((row["baseId"],row["itemId"]),(2,4))
        self.assertEqual(row["candidateEP"]["challenger"],60)
        draft=m.admitted_seed(req,"spec-1",formal,meta,ep=ep)
        self.assertEqual((draft["slots"][0]["id"],draft["slots"][0]["status"]),(4,"unmeasured-candidate"))
        self.assertEqual(m.admitted_seed(req,"spec-1",formal,meta)["slots"][0]["id"],2)

    def test_single_slot_control(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1,"enchant":7,"randomSuffix":8};gear[2]={"id":4,"enchant":9}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        def item(i,sub="Leather",sid="spec-1"):
            return {"id":i,"item_class":"Armor","slot":"Head","subclass":sub,"source_summary":"fixture","quality":3,"required_level":60,"allowedSpecs":[sid]}
        meta={"items":{"1":[1,0,0,4,0,60],"2":[1,0,0,2,0,60],"3":[1,0,0,2,0,60],"4":[3,0,0,4,0,60]},"setIds":{"1":0,"2":0,"3":8,"4":0},"baselineItems":{"1":["Old",60,3,""],"2":["New",59,3,""],"3":["Set",60,3,"Set"],"4":["Other",60,3,""]}}
        plans=m.candidate_plans(req,"spec-1",[item(2),item(3)],[],meta)
        self.assertEqual(len(plans),1)
        r,a,b=plans[0];self.assertEqual(r["itemId"],2)
        self.assertEqual(m.sets.player(a)["equipment"]["items"][0],{"id":1})
        self.assertEqual(m.sets.player(b)["equipment"]["items"][0],{"id":2})
        self.assertEqual(m.sets.player(a)["equipment"]["items"][2],gear[2])
        self.assertEqual(req["raid"]["parties"][0]["players"][0]["equipment"]["items"][0]["enchant"],7)
        self.assertEqual(m.candidate_plans(req,"spec-1",[item(2,sid="spec-2"),item(3)],[],meta),[])
        self.assertEqual(m.candidate_plans(req,"spec-1",[],[item(2)],meta),[])
        self.assertTrue(m.candidate_plans(req,"spec-1",[],[{**item(2),"nativeResearchOnly":True}],meta)[0][0]["researchCandidate"])
        m.sets.player(req)["enableItemSwap"]=True
        self.assertEqual(m.candidate_plans(req,"spec-1",[item(2)],[],meta),[])

    def test_preserved_weapon_swap_armor_control(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[14]={"id":3}
        swap=[{} for _ in range(17)];swap[14]={"id":4,"enchant":7}
        p={"equipment":{"items":gear},"itemSwap":{"items":swap},"enableItemSwap":True,"rotation":{"type":"TypeAPL","priorityList":[{"action":{"itemSwap":{"swapSet":"Swap1"}}}]}}
        req={"raid":{"parties":[{"players":[p]}]}}
        meta={"items":{"1":[1,0,0,4,0,60],"2":[1,0,0,2,0,60],"3":[13,4,4,0,0,60],"4":[13,4,4,0,0,60]},"setIds":{"1":0,"2":0,"3":0,"4":0},"baselineItems":{"1":["Old",60,3,""],"2":["New",60,3,""],"3":["Main",60,3,""],"4":["Swap",60,3,""]}}
        item={"id":2,"item_class":"Armor","slot":"Head","subclass":"Leather","source_summary":"fixture","allowedSpecs":["spec-1"]}
        result=m.candidate_plans(req,"spec-1",[item],[],meta)
        self.assertEqual(len(result),1)
        r,a,b=result[0];self.assertTrue(r["preservedWeaponSwap"]);self.assertEqual(r["swapItemIds"],[4])
        self.assertEqual(m.sets.player(a)["itemSwap"],p["itemSwap"])
        self.assertEqual(m.sets.player(b)["itemSwap"],p["itemSwap"])
        self.assertEqual(m.sets.player(a)["rotation"],m.sets.player(b)["rotation"])
        self.assertEqual(m.weapon_plans(req,"spec-1",[],meta),[])
        swap[0]={"id":2}
        self.assertEqual(m.candidate_plans(req,"spec-1",[item],[],meta),[])

    def test_set_loss_fallback_is_separate(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1,"enchant":7};gear[2]={"id":3}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        meta={"items":{"1":[1,0,0,4,0,60],"2":[1,0,0,2,0,60],"3":[3,0,0,4,0,60]},"setIds":{"1":9,"2":0,"3":9},"baselineItems":{"1":["Set Head",60,3,"Fixture"],"2":["Scatter",59,3,""],"3":["Set Shoulder",60,3,"Fixture"]}}
        item={"id":2,"item_class":"Armor","slot":"Head","subclass":"Leather","source_summary":"fixture","allowedSpecs":["spec-1"],"quality":3}
        diag={}
        self.assertEqual(m.candidate_plans(req,"spec-1",[item],[],meta,diagnostics=diag),[])
        self.assertEqual(diag["set_or_unverified_baseline_slot"],2)
        r,a,b=m.candidate_plans(req,"spec-1",[item],[],meta,allow_set_loss=True)[0]
        self.assertTrue(r["setLoss"]);self.assertEqual(r["removedSetId"],9)
        self.assertEqual(m.sets.player(a)["equipment"]["items"][2],gear[2])
        self.assertEqual(m.sets.player(b)["equipment"]["items"][2],gear[2])
        self.assertEqual(m.sets.player(b)["equipment"]["items"][0],{"id":2})

    def test_weapon_same_family_and_position(self):
        gear=[{} for _ in range(17)];gear[14]={"id":1,"enchant":7};gear[15]={"id":2,"enchant":9};gear[16]={"id":3}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={"1":[13,2,2,0,0,60],"2":[13,2,2,0,0,60],"3":[14,0,0,0,1,60],"4":[13,1,2,0,0,60],"5":[13,3,2,0,0,60],"6":[13,4,2,0,0,60],"7":[13,2,9,0,0,60],"8":[14,0,0,0,1,60],"9":[14,0,0,0,3,60]}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Weapon "+i,60,3,""] for i in index}}
        def item(i,positions):
            return {"id":i,"item_class":"Weapon","allowedSpecs":["spec-10"],"allowedWeaponPositions":{"spec-10":positions},"source_summary":"fixture","quality":3}
        pool=[item(4,["主手"]),item(5,["副手"]),item(6,["雙手武器"]),item(7,["主手","副手"]),item(8,["遠程"]),item(9,["遠程"])]
        plans=m.weapon_plans(req,"spec-10",pool,meta)
        self.assertEqual([(r["position"],r["itemId"]) for r,_,_ in plans],[(14,4),(15,5),(16,8)])
        for r,a,b in plans:
            pos=r["position"];ga=m.sets.player(a)["equipment"]["items"];gb=m.sets.player(b)["equipment"]["items"]
            self.assertEqual([i for i in range(17) if ga[i]!=gb[i]],[pos])
            self.assertEqual(ga[pos],{"id":r["baseId"]});self.assertEqual(gb[pos],{"id":r["itemId"]})
        self.assertEqual(m.weapon_plans(req,"spec-10",[item(6,["主手"]),item(7,["主手"])],meta),[])
        r=m.weapon_plans(req,"spec-10",[],meta,research=[{**item(4,["主手"]),"nativeResearchOnly":True}])
        self.assertEqual(len(r),1);self.assertTrue(r[0][0]["researchCandidate"])

    def test_formal_reputation_weapon_is_sampled_but_research_restrictions_remain(self):
        gear=[{} for _ in range(17)];gear[14]={"id":1}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={str(i):[13,4,4,0,0,60] for i in range(1,8)}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Weapon "+i,60,3,""] for i in index}}
        def item(i,**kw):
            return {"id":i,"item_class":"Weapon","allowedSpecs":["spec-1"],"allowedWeaponPositions":{"spec-1":["雙手武器"]},"quality":3,**kw}
        reputation=item(2,required_reputation="Stormpike Guard Exalted",budgetAdmitted=False,pinnedProcRate=1)
        normal=item(3,budgetAdmitted=True)
        research=item(4,nativeResearchOnly=True,required_reputation="Exalted")
        unmarked=item(5)
        skill=item(6,required_skill="fixture")
        profession=item(7,required_profession="fixture")
        formal=[reputation,normal,skill,profession]
        plans=m.weapon_plans(req,"spec-1",formal,meta,per_slot=5,research=[research,unmarked])
        self.assertEqual({r["itemId"] for r,_,_ in plans},{2,3})
        pair=m.weapon_plans(req,"spec-1",formal,meta,per_slot=2,admitted_pair=True)
        self.assertEqual(len(pair),1)
        self.assertEqual({pair[0][0]["baseId"],pair[0][0]["itemId"]},{2,3})
        self.assertEqual([r["itemId"] for r,_,_ in m.weapon_plans(req,"spec-1",[x for x in formal if x.get("budgetAdmitted") is True],meta)],[3])

    def test_caster_layout_compares_two_hand_to_legal_stat_offhand(self):
        gear=[{} for _ in range(17)];gear[14]={"id":1,"enchant":7}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={"1":[13,4,8,0,0,60],"2":[13,4,8,0,0,60],"3":[13,2,2,0,0,60],"4":[13,3,5,0,0,60],"5":[13,3,7,0,0,60]}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Item "+i,60,3,""] for i in index}}
        def item(i,label,slot,kind="Weapon"):
            return {"id":i,"item_class":kind,"slot":slot,"allowedSpecs":["spec-19","spec-10"],"allowedWeaponPositions":{"spec-19":[label],"spec-10":[label]}}
        pool=[item(2,"雙手武器","Two-Hand"),item(3,"主手","One-Hand"),item(4,"副手","Held In Off-hand","Armor"),item(5,"副手","Shield","Armor")]
        row,a,b=m.caster_layout_plan(req,"spec-19",pool,meta)
        self.assertEqual((row["baseId"],row["itemId"],row["offhandId"]),(2,3,4))
        self.assertTrue(row["layoutTrial"]);self.assertFalse(row["admittedPair"])
        self.assertEqual(m.sets.player(a)["equipment"]["items"][14:16],[{"id":2},{}])
        self.assertEqual(m.sets.player(b)["equipment"]["items"][14:16],[{"id":3},{"id":4}])
        self.assertEqual(gear[14],{"id":1,"enchant":7})
        self.assertIsNone(m.caster_layout_plan(req,"spec-10",pool,meta))
        self.assertIsNone(m.caster_layout_plan(req,"spec-19",[x for x in pool if x["id"]!=4],meta))
        meta["setIds"]["1"]=99
        self.assertIsNone(m.caster_layout_plan(req,"spec-19",pool,meta))

    def test_measured_weapon_layout_rebuilds_offhand_occupancy_and_budget(self):
        gear=[{} for _ in range(17)];gear[14]={"id":1,"enchant":7}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={"1":[13,4,8,0,0,60],"2":[13,2,2,0,0,60],"3":[13,3,5,0,0,60]}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Item "+i,60,3,""] for i in index}}
        def item(i,label,slot,budget=True,kind="Weapon"):
            return {"id":i,"item_class":kind,"slot":slot,"allowedSpecs":["spec-19"],"allowedWeaponPositions":{"spec-19":[label]},"budgetAdmitted":budget}
        pool=[item(1,"雙手武器","Two-Hand"),item(2,"主手","One-Hand"),item(3,"副手","Held In Off-hand",False,"Armor")]
        def arm(v):
            return {"duration":180,"iterations":1000,"metrics":{"dps":v,"dpsStdev":1},"missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        row={"spec":"spec-19","position":14,"layoutTrial":True,"weaponTrial":True,"researchCandidate":False,
             "baseId":1,"itemId":2,"offhandId":3,"control":arm(100),"variant":arm(120)}
        self.assertEqual(m.measured_weapon_layout(row,"spec-19"),((2,3),(1,0)))
        self.assertIsNone(m.measured_weapon_layout(row,"spec-10"))
        draft=m.admitted_seed(req,"spec-19",pool,meta,[row])
        self.assertEqual(draft["weaponLayout"],{"referenceIds":[1,0],"candidateIds":[2,3]})
        self.assertEqual((draft["admitted"],draft["occupied"]),(2,2))
        self.assertEqual([(x["position"],x["id"],x["originalId"]) for x in draft["slots"]],[(14,2,1),(15,3,0)])
        a,b=m.seed_comparison_requests(req,draft)
        self.assertEqual(m.sets.player(a)["equipment"]["items"][14:16],[{"id":1},{}])
        self.assertEqual(m.sets.player(b)["equipment"]["items"][14:16],[{"id":2},{"id":3}])
        budget=m.budget_seed(req,"spec-19",pool,meta,[row])
        self.assertNotIn("weaponLayout",budget)
        a,b=m.direct_profile_requests(req,draft,budget)
        self.assertEqual(m.sets.player(a)["equipment"]["items"][14:16],[{"id":2},{"id":3}])
        self.assertEqual(m.sets.player(b)["equipment"]["items"][14:16],[{"id":1},{}])
        self.assertEqual(gear[14:16],[{"id":1,"enchant":7},{}])
        self.assertIsNone(m.seed_comparison_requests(req,{**draft,"slots":draft["slots"][:1]}))
        bad={**row,"variant":{**arm(120),"missingEffectItemIds":[3]}}
        self.assertNotIn("weaponLayout",m.admitted_seed(req,"spec-19",pool,meta,[bad]))
        gear[14:16]=[{"id":2,"enchant":7},{"id":3,"enchant":8}]
        reverse=m.admitted_seed(req,"spec-19",pool,meta,[{**row,"variant":arm(80)}])
        self.assertEqual(reverse["weaponLayout"],{"referenceIds":[2,3],"candidateIds":[1,0]})
        self.assertEqual((reverse["admitted"],reverse["occupied"]),(1,1))
        a,b=m.seed_comparison_requests(req,reverse)
        self.assertEqual(m.sets.player(a)["equipment"]["items"][14:16],[{"id":2},{"id":3}])
        self.assertEqual(m.sets.player(b)["equipment"]["items"][14:16],[{"id":1},{}])

    def test_weapon_alternate_keeps_slot_and_separates_research(self):
        gear=[{} for _ in range(17)];gear[14]={"id":1};gear[15]={"id":2}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={str(i):[13,2,2,0,0,60] for i in range(1,6)}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Weapon "+i,60,3,""] for i in index}}
        def item(i,positions,**kw):
            return {"id":i,"item_class":"Weapon","allowedSpecs":["spec-10"],"allowedWeaponPositions":{"spec-10":positions},"quality":3,**kw}
        normal=item(3,["主手"]);off=item(4,["副手"]);proc=item(5,["主手"],nativeResearchOnly=True,pinnedProcRate=1)
        plans=m.weapon_plans(req,"spec-10",[normal,off],meta,limit=5,per_slot=2,research=[proc])
        self.assertEqual([(r["position"],r["itemId"],r["candidateIndex"]) for r,_,_ in plans],[(14,3,1),(15,4,1),(14,5,2)])
        self.assertTrue(plans[-1][0]["researchCandidate"])
        self.assertTrue(plans[-1][0]["specialCandidate"])
        self.assertEqual(m.control_cache_key(plans[0][1],"spec-10"),m.control_cache_key(plans[-1][1],"spec-10"))
        self.assertNotEqual(m.control_cache_key(plans[0][1],"spec-10"),m.control_cache_key(plans[-1][2],"spec-10"))

    def test_shared_pair_portfolio_maximizes_distinct_slots_in_one_context(self):
        def jobs(*positions):
            return [({"position":p},None,None) for p in positions]
        portfolios=[("armor-only",jobs(0,1,2),[]),
                    ("weapon-only",[],jobs(14,15,16)),
                    ("shared",jobs(0,1),jobs(14,15)),
                    ("duplicate",jobs(0,0,0),jobs(14,14,14))]
        for ordered in (portfolios,list(reversed(portfolios))):
            file,armor,weapons=m.shared_pair_portfolio(ordered)
            self.assertEqual(file,"shared")
            self.assertEqual([j[0]["position"] for j in armor+weapons],[0,1,14,15])
        self.assertEqual(m.shared_pair_portfolio([("a",jobs(0,1),[]),("b",jobs(0),jobs(14))])[0],"b")
        self.assertEqual(m.shared_pair_portfolio([("a",[],[])]),(None,[],[]))
        self.assertEqual(m.shared_pair_portfolio([("z",jobs(0),[]),("a",jobs(0),[])])[0],"a")

    def test_exact_measurement_cache_reuses_both_arms_but_rejects_zero_control(self):
        cache={};calls=[]
        def measure(req,sid,variant):
            calls.append((req["id"],sid,variant))
            if req["id"]==3:raise ValueError("failed")
            metric="tps" if sid in m.mod.TANKS else "dps"
            return {"metrics":{metric:0 if req["id"]==2 else 100},"duration":180,"iterations":100}
        req={"id":1,"seed":42}
        first,hit=m.cached_measure(cache,measure,req,"spec-1",True)
        self.assertFalse(hit)
        first["metrics"]["dps"]=999
        second,hit=m.cached_measure(cache,measure,{"seed":42,"id":1},"spec-1",False)
        self.assertTrue(hit);self.assertEqual(second["metrics"]["dps"],100)
        second["metrics"]["dps"]=888
        self.assertEqual(m.cached_measure(cache,measure,req,"spec-1",True)[0]["metrics"]["dps"],100)
        self.assertEqual(len(calls),1)
        self.assertFalse(m.cached_measure(cache,measure,{"id":1,"seed":43},"spec-1",True)[1])
        self.assertFalse(m.cached_measure(cache,measure,req,"spec-3",True)[1])
        m.cached_measure(cache,measure,{"id":2},"spec-1",True)
        with self.assertRaises(ValueError):m.cached_measure(cache,measure,{"id":2},"spec-1",False)
        m.cached_measure(cache,measure,{"id":2},"spec-3",True)
        with self.assertRaises(ValueError):m.cached_measure(cache,measure,{"id":2},"spec-3",False)
        before=len(cache)
        for _ in range(2):
            with self.assertRaises(ValueError):m.cached_measure(cache,measure,{"id":3},"spec-1",True)
        self.assertEqual(len(cache),before)
        self.assertEqual(sum(x[0]==3 for x in calls),2)

    def test_shared_pair_portfolio_prefers_effect_complete_positions(self):
        from unittest.mock import patch
        def job(pos,complete):
            return ({"position":pos,"complete":complete},None,None)
        large=("missing",[job(0,False),job(1,False),job(2,False)],[job(14,False)])
        small=("covered",[job(0,True)],[job(14,True)])
        with patch.object(m,"pair_effect_complete",side_effect=lambda j,c,meta:j[0]["complete"]):
            self.assertEqual(m.shared_pair_portfolio([large,small],{}, {})[0],"covered")
        self.assertEqual(m.shared_pair_portfolio([large,small])[0],"missing")

    def test_full_armor_portfolio_includes_more_than_three_positions_and_set_loss(self):
        gear=[{} for _ in range(17)]
        meta={"items":{},"setIds":{},"baselineItems":{}}
        formal=[]
        for pos,slot in enumerate(m.sets.SLOTS[:6]):
            old=100+pos;gear[pos]={"id":old}
            for i in (old,200+pos,300+pos):
                meta["items"][str(i)]=[m.SLOT_TYPES[pos],0,0,2,0,60]
                setid=99 if pos==0 and i==old else 0
                meta["setIds"][str(i)]=setid
                meta["baselineItems"][str(i)]=["Item "+str(i),60,3,"Fixture Set" if setid else ""]
                if i!=old:
                    formal.append({"id":i,"item_class":"Armor","slot":slot,"subclass":"Leather",
                                   "source_summary":"fixture","allowedSpecs":["spec-1"],"quality":3})
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        ref=m.candidate_plans(req,"spec-1",formal,[],meta,limit=len(m.sets.SLOTS),allow_set_loss=True)
        pairs=m.candidate_plans(req,"spec-1",formal,[],meta,limit=len(m.sets.SLOTS),allow_set_loss=True,admitted_pair=True)
        self.assertEqual({r["position"] for r,_,_ in ref},set(range(6)))
        self.assertEqual({r["position"] for r,_,_ in pairs},set(range(6)))
        self.assertTrue(next(r for r,_,_ in ref if r["position"]==0)["setLoss"])
        self.assertTrue(all(r["admittedPair"] for r,_,_ in pairs))
        self.assertEqual(m.sets.player(req)["equipment"]["items"],gear)

    def test_item_phase_budgets_preserve_followup_reserves(self):
        self.assertEqual(m.PHASE_DEADLINES["single"],360)
        self.assertEqual(list(m.PHASE_DEADLINES.values()),[360,420,540,660,780])
        self.assertEqual(sum(m.PHASE_SECONDS.values()),780)
        self.assertEqual([m.PHASE_SECONDS[k] for k in ("theory","budget","direct")],[120,120,120])
        self.assertGreaterEqual(17*60-m.PHASE_DEADLINES["direct"],120)

    def test_round_robin_keeps_all_planned_jobs(self):
        a=[({"spec":"spec-1","n":i},None,None) for i in range(8)]
        b=[({"spec":"spec-2","n":i},None,None) for i in range(2)]
        rows=m.round_robin_jobs(a+b)
        self.assertEqual(len(rows),10)
        self.assertEqual([(r[0]["spec"],r[0]["n"]) for r in rows[:4]],[("spec-1",0),("spec-2",0),("spec-1",1),("spec-2",1)])
        self.assertEqual(rows[-1][0]["n"],7)
        self.assertEqual(m.round_robin_jobs([]),[])

    def test_admitted_pair_uses_two_eligible_items_not_unverified_reference(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1,"enchant":7};gear[2]={"id":5}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        meta={"items":{str(i):[1 if i!=5 else 3,0,0,2,0,60] for i in range(1,6)},"setIds":{str(i):0 for i in range(1,6)},"baselineItems":{str(i):["Item "+str(i),60+i,3,""] for i in range(1,6)}}
        def item(i,sid="spec-1",**kw):
            return {"id":i,"item_class":"Armor","slot":"Head","subclass":"Leather","source_summary":"fixture","allowedSpecs":[sid],"quality":3,**kw}
        r,a,b=m.candidate_plans(req,"spec-1",[item(2),item(3),item(4,"spec-2")],[item(4,nativeResearchOnly=True)],meta,admitted_pair=True)[0]
        self.assertEqual((r["baseId"],r["itemId"],r["referenceItemId"]),(2,3,1))
        self.assertTrue(r["admittedPair"]);self.assertFalse(r["researchCandidate"])
        ga=m.sets.player(a)["equipment"]["items"];gb=m.sets.player(b)["equipment"]["items"]
        self.assertEqual([i for i in range(17) if ga[i]!=gb[i]],[0])
        self.assertEqual(ga[0],{"id":2});self.assertEqual(gb[0],{"id":3})
        self.assertEqual(m.candidate_plans(req,"spec-1",[item(2)],[item(3,nativeResearchOnly=True)],meta,admitted_pair=True),[])
        self.assertEqual(m.candidate_plans(req,"spec-1",[item(2),item(2)],[],meta,admitted_pair=True),[])
        self.assertEqual(m.candidate_plans(req,"spec-1",[item(1),item(2)],[],meta,admitted_pair=True)[0][0]["baseId"],1)
        multi=m.candidate_plans(req,"spec-1",[item(1),item(2),item(3)],[],meta,admitted_pair=True,per_slot=3)
        self.assertEqual(len(multi),2)
        self.assertTrue(all(r["sampledIds"]==[1,2,3] and r["baseId"]==1 for r,_,_ in multi))

    def test_admitted_weapon_pair_keeps_family_and_hand(self):
        gear=[{} for _ in range(17)];gear[14]={"id":1,"enchant":7};gear[15]={"id":2,"enchant":9}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={str(i):[13,2,2,0,0,60] for i in range(1,8)}
        index["6"]=[13,2,9,0,0,60];index["7"]=[13,3,2,0,0,60]
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Weapon "+i,60,3,""] for i in index}}
        def item(i,**kw):
            return {"id":i,"item_class":"Weapon","allowedSpecs":["spec-10"],"allowedWeaponPositions":{"spec-10":["主手"]},"quality":3,**kw}
        pool=[item(3,pinnedProcRate=1),item(4),item(6),item(7),item(5,nativeResearchOnly=True)]
        rows=m.weapon_plans(req,"spec-10",pool,meta,per_slot=2,admitted_pair=True,research=[item(5,nativeResearchOnly=True)])
        self.assertEqual(len(rows),1)
        r,a,b=rows[0]
        self.assertEqual((r["baseId"],r["itemId"],r["referenceItemId"]),(3,4,1))
        self.assertTrue(r["admittedPair"]);self.assertTrue(r["specialControl"]);self.assertFalse(r["specialCandidate"])
        ga=m.sets.player(a)["equipment"]["items"];gb=m.sets.player(b)["equipment"]["items"]
        self.assertEqual([i for i in range(17) if ga[i]!=gb[i]],[14])
        self.assertEqual(ga[15],gear[15]);self.assertEqual(gb[15],gear[15])
        self.assertEqual(m.weapon_plans(req,"spec-10",[item(3)],meta,per_slot=2,admitted_pair=True,research=[item(5,nativeResearchOnly=True)]),[])

    def test_common_control_multi_candidate_requires_all_arms_and_direct_wins(self):
        def arm(v):
            return {"duration":180,"iterations":1000,"metrics":{"dps":v,"dpsStdev":1},
                    "missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        def row(i,v):
            return {"spec":"spec-1","sourceRequestFile":"same","position":0,"referenceItemId":1,
                    "admittedPair":True,"baseId":1,"itemId":i,"sampledIds":[1,2,3],
                    "control":arm(100),"variant":arm(v)}
        self.assertEqual(m.resolved_pair_rows([row(2,110)]),[])
        for rows in ([row(2,110),row(3,120)],[row(3,120),row(2,110)]):
            result=m.resolved_pair_rows(rows)
            self.assertEqual(len(result),1)
            self.assertEqual(m.measured_winner(result[0]),(3,1))
            self.assertTrue(result[0]["sampleResolved"])
        self.assertEqual(m.resolved_pair_rows([row(2,110),row(3,110)]),[])
        bad=row(3,120);bad["variant"]["missingEffectItemIds"]=[3]
        self.assertEqual(m.resolved_pair_rows([row(2,110),bad]),[])
        bad=row(3,120);bad["control"]=arm(99)
        self.assertEqual(m.resolved_pair_rows([row(2,110),bad]),[])
        self.assertEqual(m.measured_winner(m.resolved_pair_rows([row(2,90),row(3,80)])[0]),(1,2))

    def test_budget_subset_reuses_only_directly_measured_eligible_arms(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        meta={"items":{str(i):[1,0,0,2,0,60] for i in range(1,5)},
              "setIds":{str(i):0 for i in range(1,5)},
              "baselineItems":{str(i):["Item "+str(i),60,3,""] for i in range(1,5)}}
        def item(i,budget):
            return {"id":i,"item_class":"Armor","slot":"Head","subclass":"Leather",
                    "source_summary":"fixture","allowedSpecs":["spec-1"],"budgetAdmitted":budget}
        formal=[item(1,False),item(2,True),item(3,True),item(4,False)]
        def arm(v):
            return {"duration":180,"iterations":1000,"metrics":{"dps":v,"dpsStdev":1},
                    "missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        def row(i,v):
            return {"spec":"spec-1","sourceRequestFile":"same","position":0,"referenceItemId":1,
                    "admittedPair":True,"baseId":1,"itemId":i,"sampledIds":[1,2,3,4],
                    "control":arm(100),"variant":arm(v)}
        rows=[row(2,110),row(3,120),row(4,140)]
        self.assertEqual(m.measured_winner(m.resolved_pair_rows(rows)[0]),(4,1))
        for sample in (rows,list(reversed(rows)),rows[:2],[*rows[:2],{**rows[2],"error":"timeout"}]):
            result=m.resolved_pair_rows(sample,{2,3})
            self.assertEqual(len(result),1)
            self.assertEqual(result[0]["resolvedEligibleIds"],[2,3])
            self.assertEqual(m.measured_winner(result[0]),(3,2))
            draft=m.budget_seed(req,"spec-1",formal,meta,sample)
            self.assertEqual((draft["slots"][0]["id"],draft["slots"][0]["status"]),(3,"local-winner"))
        self.assertEqual(m.resolved_pair_rows(rows[:1],{2,3}),[])
        self.assertEqual(m.resolved_pair_rows(rows,{3}),[])
        self.assertEqual(m.resolved_pair_rows([rows[0],{**rows[1],"control":arm(101)}],{2,3}),[])
        missing=arm(120);missing["missingEffectItemIds"]=[3]
        self.assertEqual(m.resolved_pair_rows([rows[0],{**rows[1],"variant":missing}],{2,3}),[])
        self.assertEqual(m.resolved_pair_rows([rows[0],row(3,110)],{2,3}),[])
        self.assertEqual(m.resolved_pair_rows(rows[:2]),[])
        self.assertEqual(m.measured_winner(m.resolved_pair_rows([rows[0]],{1,2})[0]),(2,1))
        self.assertEqual(m.resolved_pair_rows([{**rows[0],"sampledIds":[1,2,3,4,4]},rows[1]],{2,3}),[])

    def test_accessory_pair_research_normalizes_both_slots_and_excludes_duplicates(self):
        gear=[{} for _ in range(17)];gear[10]={"id":1,"enchant":7};gear[11]={"id":2,"enchant":8};gear[12]={"id":9}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={str(i):[11,0,0,0,0,60] for i in (1,2,3,4,5,6)}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Ring "+i,60+int(i),3,""] for i in index}}
        def item(i,**kw):
            return {"id":i,"item_class":"Armor","slot":"Finger","subclass":"Miscellaneous","source_summary":"fixture","allowedSpecs":["spec-1"],"strength":i,**kw}
        pool=[item(1),item(2),item(3),item(4),item(5,nativeResearchOnly=True),item(6,required_profession="fixture")]
        result=m.accessory_pair_plans(req,"spec-1",pool,meta,{"catalogWeights":{"strength":1}})
        self.assertEqual(len(result),1)
        row,a,b=result[0];ga=m.sets.player(a)["equipment"]["items"];gb=m.sets.player(b)["equipment"]["items"]
        self.assertEqual(row["accessoryPair"],"Finger")
        self.assertEqual(ga[10:12],[{"id":1},{"id":2}])
        self.assertEqual(gb[10:12],[{"id":3},{"id":4}])
        self.assertEqual(ga[12],gear[12]);self.assertEqual(gb[12],gear[12])
        self.assertEqual(gear[10],{"id":1,"enchant":7})
        self.assertEqual(m.accessory_pair_plans(req,"spec-1",pool[:2],meta),[])
        only=m.accessory_pair_plans(req,"spec-1",pool[2:4],meta)[0]
        self.assertTrue(only[0]["accessoryReferenceOnly"])
        self.assertEqual(only[0]["sampledPairCount"],1)
        self.assertEqual(m.sets.player(only[1])["equipment"]["items"][10:12],[{"id":1},{"id":2}])
        self.assertEqual(m.sets.player(only[2])["equipment"]["items"][10:12],[{"id":3},{"id":4}])
        self.assertEqual(m.accessory_pair_plans(req,"spec-1",pool[2:3],meta),[])
        meta["setIds"]["1"]=99
        self.assertEqual(m.accessory_pair_plans(req,"spec-1",pool,meta),[])

    def test_measured_accessory_pairs_are_atomic_and_profile_admitted(self):
        gear=[{} for _ in range(17)];gear[10]={"id":1,"enchant":7};gear[11]={"id":2,"enchant":8}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={str(i):[11,0,0,0,0,60] for i in range(1,7)}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Ring "+i,60,3,""] for i in index}}
        def item(i,budget=True):
            return {"id":i,"item_class":"Armor","slot":"Finger","subclass":"Miscellaneous","source_summary":"fixture","allowedSpecs":["spec-1"],"budgetAdmitted":budget}
        formal=[item(i,i!=4) for i in range(1,7)]
        def arm(v):
            return {"duration":180,"iterations":1000,"metrics":{"dps":v,"dpsStdev":1},"missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        def row(a,b,h=120):
            return {"spec":"spec-1","accessoryPair":"Finger","accessoryReferenceOnly":False,
                    "changes":[{"position":j,"slot":"Finger","controlId":x,"variantId":y} for j,(x,y) in enumerate(zip(a,b),10)],
                    "control":arm(100),"variant":arm(h)}
        r=row((1,2),(3,4))
        def draft(rows,pool=formal):
            return m.admitted_seed(req,"spec-1",pool,meta,accessory_rows=rows)
        self.assertEqual(m.measured_accessory_layout(r,"spec-1",10),((3,4),(1,2)))
        self.assertEqual(m.measured_accessory_layout(row((1,2),(3,4),80),"spec-1",10),((1,2),(3,4)))
        result=draft([r])
        self.assertEqual([(x["id"],x["status"]) for x in result["slots"]],[(3,"local-winner"),(4,"local-winner")])
        self.assertEqual([x["id"] for x in m.budget_seed(req,"spec-1",formal,meta,accessory_rows=[r])["slots"]],[1,2])
        self.assertEqual([x["id"] for x in draft([r,row((1,2),(5,6))])["slots"]],[1,2])
        self.assertEqual([x["id"] for x in draft([row((3,4),(5,6))])["slots"]],[1,2])
        self.assertEqual([x["id"] for x in draft([row((1,2),(2,1))])["slots"]],[1,2])
        self.assertEqual([x["id"] for x in draft([row((1,2),(3,3))])["slots"]],[1,2])
        self.assertEqual([x["id"] for x in draft([{**r,"accessoryReferenceOnly":True}])["slots"]],[1,2])
        self.assertEqual([x["id"] for x in draft([{**r,"variant":{**arm(120),"missingEffectItemIds":[4]}}])["slots"]],[1,2])
        self.assertEqual([x["id"] for x in draft([row((1,2),(3,4),100)])["slots"]],[1,2])
        a,b=m.seed_comparison_requests(req,result)
        self.assertEqual(m.sets.player(a)["equipment"]["items"][10:12],[{"id":1},{"id":2}])
        self.assertEqual(m.sets.player(b)["equipment"]["items"][10:12],[{"id":3},{"id":4}])
        self.assertEqual(gear[10:12],[{"id":1,"enchant":7},{"id":2,"enchant":8}])

    def test_combination_same_context_and_no_duplicate(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2};gear[3]={"id":9}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        def result(v):return {"duration":180,"iterations":1000,"metrics":{"dps":v,"dpsStdev":1},"missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        def row(pos,old,a,b,file="same"):
            return {"spec":"spec-1","sourceRequestFile":file,"admittedPair":True,"position":pos,"slot":"Head","referenceItemId":old,"baseId":a,"itemId":b,"control":result(100),"variant":result(110)}
        rows=[row(0,1,3,4),row(2,2,5,6)]
        plans=m.combination_plans(rows,{"same":req},{3,4,5,6}, {})
        self.assertEqual(len(plans),1)
        r,a,b=plans[0]
        self.assertEqual(len(r["changes"]),2)
        ga=m.sets.player(a)["equipment"]["items"];gb=m.sets.player(b)["equipment"]["items"]
        self.assertEqual([ga[i]["id"] for i in (0,2,3)],[3,5,9])
        self.assertEqual([gb[i]["id"] for i in (0,2,3)],[4,6,9])
        self.assertEqual(m.combination_plans([rows[0],row(2,2,5,4)],{"same":req},{3,4,5},{}),[])
        self.assertEqual(m.combination_plans([rows[0],row(2,2,5,6,"other")],{"same":req,"other":req},{3,4,5,6},{}),[])
        # Conflicting outcomes and different controls for the same winning
        # item cannot be resolved by the order of the input rows.
        for extra in (row(0,1,3,7),row(0,1,7,4)):
            contested=rows+[extra]
            for ordered in (contested,list(reversed(contested))):
                self.assertEqual(m.combination_plans(ordered,{"same":req},{3,4,5,6,7},{}),[])
        repeated=rows+[row(0,1,3,4)]
        for ordered in (repeated,list(reversed(repeated))):
            self.assertEqual(m.combination_plans(ordered,{"same":req},{3,4,5,6},{})[0][0]["changes"],r["changes"])
        rows[1]["variant"]=result(100)
        self.assertEqual(m.combination_plans(rows,{"same":req},{3,4,5,6},{}),[])

    def test_measured_winner_requires_complete_effect_coverage_in_both_arms(self):
        def arm(v):
            return {"duration":180,"iterations":1000,"metrics":{"dps":v,"dpsStdev":1},
                    "missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        row={"spec":"spec-1","admittedPair":True,"baseId":1,"itemId":2,
             "control":arm(100),"variant":arm(120)}
        self.assertEqual(m.measured_winner(row),(2,1))
        for side in ("control","variant"):
            for key,value in (("missingEffectItemIds",[2]),("missingEffectEnchantIds",[7]),
                              ("missingSetThresholds",[{"setId":1,"threshold":2}])):
                for invalid in (value,None,False):
                    row[side][key]=invalid
                    self.assertIsNone(m.measured_winner(row),(side,key,invalid))
                del row[side][key]
                self.assertIsNone(m.measured_winner(row),(side,key))
                row[side][key]=[]
        self.assertEqual(m.measured_winner(row),(2,1))

    def test_formal_reputation_armor_and_draft_eligibility(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={str(i):[1,0,0,2,0,60] for i in range(1,7)}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Item "+i,60,3,""] for i in index}}
        def item(i,**kw):return {"id":i,"item_class":"Armor","slot":"Head","subclass":"Leather","source_summary":"fixture","allowedSpecs":["spec-1"],**kw}
        formal=[item(2,required_reputation="Exalted",budgetAdmitted=False),item(3,budgetAdmitted=True),item(4,required_skill="fixture")]
        self.assertFalse(m.sets.eligible(formal[0],"Warrior"))
        self.assertTrue(m.sets.eligible(formal[0],"Warrior",allow_reputation=True))
        pair=m.candidate_plans(req,"spec-1",formal,[],meta,admitted_pair=True)[0][0]
        self.assertEqual({pair["baseId"],pair["itemId"]},{2,3})
        self.assertEqual(m.candidate_plans(req,"spec-1",[],[item(5,nativeResearchOnly=True,required_reputation="Exalted")],meta),[])
        self.assertEqual(m.admitted_seed(req,"spec-1",[formal[0]],meta)["slots"][0]["id"],2)
        self.assertEqual(m.budget_seed(req,"spec-1",formal,meta)["slots"][0]["id"],3)
        def arm(v):return {"duration":180,"iterations":1000,"metrics":{"dps":v,"dpsStdev":1},"missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        def duel(a,b):return {"spec":"spec-1","position":0,"referenceItemId":1,"admittedPair":True,"baseId":a,"itemId":b,"control":arm(100),"variant":arm(120)}
        pool=formal+[item(6)]
        self.assertEqual(m.admitted_seed(req,"spec-1",pool,meta,[duel(2,3)])["slots"][0]["status"],"local-winner")
        self.assertNotEqual(m.admitted_seed(req,"spec-1",pool,meta,[duel(2,3),duel(6,3)])["slots"][0]["status"],"local-winner")
        self.assertNotEqual(m.admitted_seed(req,"spec-1",pool,meta,[duel(5,3)])["slots"][0]["status"],"local-winner")

    def test_admitted_seed_preserves_unknown_slots_and_avoids_duplicate(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1,"enchant":7};gear[10]={"id":2};gear[11]={"id":3};gear[14]={"id":4}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={"1":[1,0,0,2,0,60],"2":[11,0,0,0,0,60],"3":[11,0,0,0,0,60],"4":[13,4,4,0,0,60],"5":[1,0,0,2,0,60],"6":[11,0,0,0,0,60],"7":[13,4,4,0,0,60]}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Item "+i,60,3,""] for i in index}}
        def armor(i,slot,sub="Leather"):return {"id":i,"item_class":"Armor","slot":slot,"subclass":sub,"source_summary":"fixture","allowedSpecs":["spec-1"]}
        formal=[armor(5,"Head"),armor(6,"Finger","Miscellaneous"),{"id":7,"item_class":"Weapon","allowedSpecs":["spec-1"],"allowedWeaponPositions":{"spec-1":["雙手武器"]}}]
        draft=m.admitted_seed(req,"spec-1",formal,meta)
        self.assertEqual((draft["admitted"],draft["occupied"]),(3,4))
        self.assertEqual([(x["position"],x["id"],x["status"]) for x in draft["slots"]],[(0,5,"unmeasured-candidate"),(10,6,"unmeasured-candidate"),(11,3,"unresolved"),(14,7,"unmeasured-candidate")])
        self.assertEqual(m.sets.player(req)["equipment"]["items"][0],{"id":1,"enchant":7})

    def test_budget_seed_excludes_theory_only_and_unknown_sources(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":5}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        meta={"items":{str(i):[3 if i==5 else 1,0,0,2,0,60] for i in range(1,6)},
              "setIds":{str(i):0 for i in range(1,6)},
              "baselineItems":{str(i):["Item "+str(i),60,3,""] for i in range(1,6)}}
        def item(i,**kw):
            return {"id":i,"item_class":"Armor","slot":"Shoulder" if i==5 else "Head","subclass":"Leather",
                    "source_summary":"fixture","allowedSpecs":["spec-1"],**kw}
        formal=[item(1,budgetAdmitted=False),item(2,budgetAdmitted=True),
                item(3,budgetAdmitted=False),item(4),item(5,budgetAdmitted=False)]
        draft=m.budget_seed(req,"spec-1",formal,meta)
        self.assertEqual(draft["profile"],"budget")
        self.assertEqual((draft["admitted"],draft["occupied"]),(1,2))
        self.assertEqual([(s["id"],s["status"]) for s in draft["slots"]],[(2,"unmeasured-candidate"),(5,"unresolved")])
        self.assertIsNone(m.budget_seed(req,"spec-1",[x for x in formal if x.get("budgetAdmitted") is not True],meta))
        self.assertEqual(m.admitted_seed(req,"spec-1",formal,meta)["admitted"],2)
        self.assertEqual(m.sets.player(req)["equipment"]["items"][0],{"id":1})

    def test_direct_profile_comparison_normalizes_union_and_audits_budget_gaps(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1,"enchant":7};gear[2]={"id":2,"enchant":9};gear[4]={"id":5,"enchant":8}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        def draft(head,shoulder):
            return {"slots":[{"position":pos,"id":i,"originalId":old,
                              "status":"retained-admitted" if i==old else "unmeasured-candidate"}
                             for pos,i,old in ((0,head,1),(2,shoulder,2),(4,5,5))]}
        a,b=m.direct_profile_requests(req,draft(3,2),draft(1,4))
        ga=m.sets.player(a)["equipment"]["items"];gb=m.sets.player(b)["equipment"]["items"]
        self.assertEqual((ga[0],gb[0]),({"id":3},{"id":1}))
        self.assertEqual((ga[2],gb[2]),({"id":2},{"id":4}))
        self.assertEqual(ga[4],gear[4]);self.assertEqual(gb[4],gear[4])
        self.assertEqual(gear[0],{"id":1,"enchant":7})
        self.assertIsNone(m.direct_profile_requests(req,draft(3,2),draft(3,2)))
        self.assertIsNotNone(m.direct_profile_requests(req,draft(1,2),draft(1,4)))
        formal=[{"id":i,"allowedSpecs":["spec-1"],"budgetAdmitted":ok} for i,ok in ((1,True),(4,True),(5,False))]
        self.assertEqual(m.budget_source_gaps(b,"spec-1",formal,{}),[5])
        self.assertEqual(m.budget_source_gaps(a,"spec-1",formal,{}),[2,3,5])

    def test_observed_enchant_requires_exact_item_slot_and_character_context(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1,"randomSuffix":7};gear[2]={"id":2,"enchant":22}
        def req(items,profession="Enchanting"):
            return {"raid":{"parties":[{"players":[{"equipment":{"items":items},"race":"RaceHuman","profession1":profession,"rotation":{"type":"TypeAPL"}}]}]}}
        base=req(gear)
        source=m.copy.deepcopy(base)
        sg=m.sets.player(source)["equipment"]["items"];sg[0]["enchant"]=11
        file="combat-requests/spec-1-fixture.json"
        meta={"enchants":{"11":True,"22":True}}
        coverage={"missingEnchantIds":set()}
        row,a,b=m.observed_enchant_plan(base,"spec-1",{file:source},meta,coverage)
        self.assertEqual((row["position"],row["itemId"],row["enchantId"]),(0,1,11))
        self.assertFalse(row["acquisitionVerified"]);self.assertTrue(row["researchOnly"])
        self.assertEqual(m.sets.player(a)["equipment"]["items"][0],{"id":1,"randomSuffix":7})
        self.assertEqual(m.sets.player(b)["equipment"]["items"][0],{"id":1,"randomSuffix":7,"enchant":11})
        self.assertEqual(m.sets.player(b)["equipment"]["items"][2],gear[2])
        self.assertEqual(gear[0],{"id":1,"randomSuffix":7})
        self.assertIsNone(m.observed_enchant_plan(base,"spec-1",{file:source},meta,{"missingEnchantIds":{11,22}}))
        self.assertIsNone(m.observed_enchant_plan(base,"spec-1",{"combat-requests/spec-2-fixture.json":source},meta,coverage))
        self.assertIsNone(m.observed_enchant_plan(base,"spec-1",{file:req(sg,"Engineering")},meta,coverage))
        self.assertIsNone(m.observed_enchant_plan(base,"spec-13",{file:source},meta,coverage))
        sg[2]={};sg[0]["id"]=99
        self.assertIsNone(m.observed_enchant_plan(base,"spec-1",{file:source},meta,coverage))
        sg[0]["id"]=1;sg[0]["randomSuffix"]=8
        self.assertIsNone(m.observed_enchant_plan(base,"spec-1",{file:source},meta,coverage))
        sg[0]["randomSuffix"]=7
        self.assertIsNone(m.observed_enchant_plan(base,"spec-1",{file:source},{"enchants":{}},coverage))
        self.assertIsNone(m.observed_enchant_plan(base,"spec-1",{file:source},meta,None))

    def test_observed_enchant_sample_common_control_and_metadata(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2}
        request={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"race":"RaceHuman","profession1":"Enchanting","rotation":{"type":"TypeAPL"}}]}]}}
        def source(e):
            req=m.copy.deepcopy(request)
            m.sets.player(req)["equipment"]["items"][0]["enchant"]=e
            return req
        sources={"combat-requests/spec-1-"+str(i)+".json":source(i) for i in (11,12,13,14)}
        record={"type":1,"extraTypes":[],"classes":[1],"requiredProfession":3,"enchantType":0}
        meta={"enchants":{str(i):True for i in (11,12,13,14)},"enchantRecords":{"11":[record],"12":[record],"13":[record],"14":[{**record,"type":3}]}}
        coverage={"missingEnchantIds":set()}
        plans=m.observed_enchant_plans(request,"spec-1",sources,meta,coverage)
        self.assertEqual([r["enchantId"] for r,_,_ in plans],[11,12,13])
        self.assertTrue(all(r["metadataMatched"] and r["sampledEnchantIds"]==[11,12,13] for r,_,_ in plans))
        self.assertTrue(all(a==plans[0][1] for _,a,_ in plans))
        self.assertEqual([r["enchantId"] for r,_,_ in m.observed_enchant_plans(request,"spec-1",sources,meta,coverage,limit=2)],[11,12])
        self.assertEqual(m.observed_enchant_plans(request,"spec-1",sources,meta,coverage,limit=0),[])
        bad={**meta,"enchantRecords":{**meta["enchantRecords"],"11":[record,{**record,"itemId":123}],"12":[{**record,"requiredProfession":4}],"13":[{**record,"classes":[8]}]}}
        self.assertEqual(m.observed_enchant_plans(request,"spec-1",sources,bad,coverage),[])
        def arm(v):
            return {"duration":180,"iterations":1000,"metrics":{"dps":v,"dpsStdev":1},"missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        rows=[{**r,"profile":"theory","sourceRequestFile":"same","status":"measured","control":arm(100),"variant":arm(v)} for (r,_,_),v in zip(plans,(110,130,120))]
        self.assertEqual(m.resolve_observed_enchants(rows),12)
        self.assertEqual(m.resolve_observed_enchants(list(reversed(rows))),12)
        self.assertIsNone(m.resolve_observed_enchants(rows[:2]))
        self.assertIsNone(m.resolve_observed_enchants([*rows[:2],{**rows[2],"control":arm(101)}]))
        self.assertIsNone(m.resolve_observed_enchants([*rows[:2],{**rows[2],"variant":arm(130)}]))
        self.assertIsNone(m.resolve_observed_enchants([*rows[:2],{**rows[2],"variant":{**arm(120),"missingEffectEnchantIds":[13]}}]))
        self.assertEqual(m.resolve_observed_enchants([{**r,"variant":arm(80)} for r in rows]),0)

    def test_joint_enchant_research_requires_two_independently_resolved_slots(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1,"randomSuffix":7};gear[2]={"id":2};gear[4]={"id":3,"enchant":33}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        src=m.copy.deepcopy(req);sg=m.sets.player(src)["equipment"]["items"];sg[0]["enchant"]=11;sg[2]["enchant"]=22
        file="combat-requests/spec-1-fixture.json"
        def record(t):return {"type":t,"extraTypes":[],"classes":[],"requiredProfession":0,"enchantType":0}
        meta={"enchants":{"11":True,"22":True,"33":True},"enchantRecords":{"11":[record(1)],"22":[record(3)],"33":[record(5)]}}
        coverage={"missingEnchantIds":set()}
        plans=m.observed_enchant_plans(req,"spec-1",{file:src},meta,coverage,slot_limit=2)
        self.assertEqual([(r["position"],r["enchantId"]) for r,_,_ in plans],[(0,11),(2,22)])
        self.assertEqual(len(m.observed_enchant_plans(req,"spec-1",{file:src},meta,coverage)),1)
        self.assertEqual(m.observed_enchant_plans(req,"spec-1",{file:src},meta,coverage,slot_limit=3),[])
        def arm(v):return {"duration":180,"iterations":1000,"metrics":{"dps":v,"dpsStdev":1},"missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        rows=[{**r,"profile":"theory","sourceRequestFile":file,"status":"measured","control":arm(100),"variant":arm(120),"sampleWinnerEnchantId":r["enchantId"]} for r,_,_ in plans]
        def joint(rows,profile="theory",sources=None,metadata=None,effects=None):return m.joint_observed_enchant_plan(req,"spec-1",profile,file,rows,meta if metadata is None else metadata,coverage if effects is None else effects,{file:src} if sources is None else sources)
        row,a,b=joint(rows)
        self.assertEqual([(c["position"],c["enchantId"]) for c in row["changes"]],[(0,11),(2,22)])
        self.assertTrue(row["researchOnly"]);self.assertFalse(row["acquisitionVerified"])
        self.assertEqual(m.sets.player(a)["equipment"]["items"],gear)
        expected=m.copy.deepcopy(gear);expected[0]["enchant"]=11;expected[2]["enchant"]=22
        self.assertEqual(m.sets.player(b)["equipment"]["items"],expected)
        self.assertEqual(gear[0],{"id":1,"randomSuffix":7})
        self.assertIsNone(joint(rows[:1]))
        self.assertIsNone(joint(rows,"budget"))
        self.assertIsNone(joint([rows[0],{**rows[1],"itemId":99}]))
        self.assertIsNone(joint([rows[0],{**rows[1],"metadataMatched":False}]))
        self.assertIsNone(joint([rows[0],{**rows[1],"status":"pending"}]))
        self.assertIsNone(joint([rows[0],{**rows[1],"sampleWinnerEnchantId":11}]))
        self.assertIsNone(joint([rows[0],{**rows[1],"variant":arm(80),"sampleWinnerEnchantId":0}]))
        self.assertIsNone(joint([rows[0],{**rows[1],"sourceRequestFile":"different"}]))
        self.assertIsNone(joint([rows[0],{**rows[1],"observedRequestFile":"different"}]))
        self.assertIsNone(joint([rows[0],{**rows[1],"observedCandidateCount":2}]))
        self.assertIsNone(joint([rows[0],rows[0]]))
        self.assertIsNone(joint(rows,sources={file:req}))
        self.assertIsNone(joint(rows,sources={}))
        self.assertIsNone(joint(rows,metadata={**meta,"enchantRecords":{}}))
        self.assertIsNone(joint(rows,effects={"missingEnchantIds":{22}}))

    def test_enchant_subtype_requires_appropriate_weapon_and_hand(self):
        def matches(kind,pos,meta):
            return m.enchant_subtype_matches({"enchantType":kind},pos,meta)
        staff=[13,4,8,0,0,60];sword=[13,2,9,0,0,60]
        shield=[13,3,7,0,0,60];frill=[13,3,5,0,0,60]
        self.assertTrue(matches(1,14,staff))
        self.assertFalse(matches(1,14,sword))
        self.assertFalse(matches(1,15,staff))
        self.assertTrue(matches(4,14,staff))
        self.assertFalse(matches(4,14,[13,4,9,0,0,60]))
        self.assertTrue(matches(2,15,shield))
        self.assertFalse(matches(2,15,frill))
        self.assertTrue(matches(5,15,frill))
        self.assertFalse(matches(5,15,shield))
        self.assertFalse(matches(0,15,shield))
        self.assertFalse(matches(0,15,frill))
        self.assertTrue(matches(0,15,sword))
        self.assertFalse(matches(0,14,None))
        self.assertTrue(matches(3,0,None))
        self.assertFalse(matches(3,16,None))
        self.assertFalse(matches(4,0,None))
        self.assertFalse(matches(9,0,None))
        self.assertFalse(m.enchant_subtype_matches({},0,None))
        for ids in ([1,"2"],[1,{}],[1,1],[1,2,3,4]):
            self.assertIsNone(m.resolve_observed_enchants([{"sampledEnchantIds":ids}]))
        self.assertIsNone(m.resolve_observed_enchants([None]))

    def test_group_normalization_includes_unchanged_members_and_profile_union(self):
        gear=[{} for _ in range(17)]
        gear[0]={"id":1,"enchant":7};gear[2]={"id":2,"enchant":8,"randomSuffix":11}
        gear[10]={"id":3,"enchant":9};gear[11]={"id":4,"randomSuffix":12}
        gear[14]={"id":5,"enchant":10}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        def draft(head,ring,normalized):
            return {"slots":[{"position":j,"id":i,"originalId":gear[j]["id"],"status":"local-winner"}
                              for j,i in ((0,head),(2,2),(10,ring),(11,4),(14,5))],
                    "normalizedPositions":normalized}
        theory=draft(6,3,[0,2,14,15]);budget=draft(1,7,[10,11])
        a,b=m.seed_comparison_requests(req,theory)
        ga=m.sets.player(a)["equipment"]["items"];gb=m.sets.player(b)["equipment"]["items"]
        self.assertEqual((ga[0],gb[0]),({"id":1},{"id":6}))
        self.assertEqual((ga[2],gb[2]),({"id":2},{"id":2}))
        self.assertEqual((ga[14],gb[14]),({"id":5},{"id":5}))
        self.assertEqual((ga[15],gb[15]),({},{}))
        self.assertEqual((ga[10],gb[10]),(gear[10],gear[10]))
        a,b=m.direct_profile_requests(req,theory,budget)
        ga=m.sets.player(a)["equipment"]["items"];gb=m.sets.player(b)["equipment"]["items"]
        for pos in (2,11,14):
            self.assertEqual((ga[pos],gb[pos]),({"id":gear[pos]["id"]},{"id":gear[pos]["id"]}))
        self.assertEqual((ga[10],gb[10]),({"id":3},{"id":7}))
        self.assertEqual((ga[15],gb[15]),({},{}))
        self.assertEqual(gear[2],{"id":2,"enchant":8,"randomSuffix":11})
        for invalid in ([2,2],[17],[-1],[1],[15],["2"]):
            self.assertIsNone(m.seed_comparison_requests(req,draft(6,3,invalid)))
        old={**theory,"setLayout":{"setId":42,"pieces":2,"positions":[0,2]}}
        old.pop("normalizedPositions")
        self.assertEqual(m.draft_normalized_positions(old),{0,2})
        self.assertEqual(m.sets.player(m.seed_comparison_requests(req,old)[1])["equipment"]["items"][2],{"id":2})

    def test_seed_comparison_rebuilds_exact_slots_and_preserves_other_fields(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1,"enchant":7};gear[2]={"id":2,"enchant":9}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        draft={"slots":[{"position":0,"id":3,"originalId":1,"status":"unmeasured-candidate"},{"position":2,"id":2,"originalId":2,"status":"retained-admitted"}]}
        a,b=m.seed_comparison_requests(req,draft)
        ga=m.sets.player(a)["equipment"]["items"];gb=m.sets.player(b)["equipment"]["items"]
        self.assertEqual(ga[0],{"id":1});self.assertEqual(gb[0],{"id":3})
        self.assertEqual(ga[2],gear[2]);self.assertEqual(gb[2],gear[2])
        self.assertEqual(m.sets.player(req)["equipment"]["items"][0],{"id":1,"enchant":7})
        self.assertEqual(m.sets.player(a)["rotation"],m.sets.player(b)["rotation"])
        draft["slots"][0]["id"]=2
        self.assertIsNone(m.seed_comparison_requests(req,draft))
        draft["slots"][0]["id"]=3;draft["slots"][0]["originalId"]=8
        self.assertIsNone(m.seed_comparison_requests(req,draft))
        draft["slots"][0]["originalId"]=1;draft["slots"][0]["status"]="unresolved"
        self.assertIsNone(m.seed_comparison_requests(req,draft))

    def test_measured_set_threshold_preserves_exact_count_and_profile(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1,"enchant":7};gear[2]={"id":2};gear[4]={"id":5}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={str(i):[1 if i in (1,3) else 3 if i in (2,4) else 5,0,0,2,0,60] for i in range(1,8)}
        setids={str(i):42 if i in (3,4,6) else 0 for i in range(1,8)}
        meta={"items":index,"setIds":setids,"baselineItems":{str(i):["Item "+str(i),60,3,"Fixture" if setids[str(i)] else ""] for i in range(1,8)}}
        def item(i,budget=True):
            return {"id":i,"item_class":"Armor","slot":"Head" if i in (1,3) else "Shoulder" if i in (2,4) else "Chest","subclass":"Leather","source_summary":"fixture","allowedSpecs":["spec-1"],"budgetAdmitted":budget}
        pool=[item(1),item(2),item(3),item(4,False),item(6),item(7)]
        def arm(n,v):
            return {"pieces":n,"duration":180,"iterations":1000,"metrics":{"dps":v,"dpsStdev":1},"missingEffectItemIds":[],"missingEffectEnchantIds":[],"missingSetThresholds":[]}
        row={"spec":"spec-1","scenario":"guild-boss","setId":42,"researchOnly":False,"researchPool":False,
             "positions":[0,2],"thresholds":[2],"adjacentCounts":[1],
             "items":[{"position":0,"setId":3,"scatterId":1},{"position":2,"setId":4,"scatterId":2}],
             "cases":[arm(0,100),arm(2,120),arm(1,110)]}
        self.assertEqual(m.measured_set_layout(row,"spec-1",meta)["pieces"],2)
        draft=m.admitted_seed(req,"spec-1",pool,meta,set_rows=[row])
        self.assertEqual(draft["setLayout"],{"setId":42,"pieces":2,"positions":[0,2]})
        self.assertEqual([x["id"] for x in draft["slots"]],[3,4,7])
        self.assertEqual([x["status"] for x in draft["slots"]],["local-winner","local-winner","unmeasured-candidate"])
        self.assertEqual(sum(meta["setIds"][str(x["id"])]==42 for x in draft["slots"]),2)
        budget=m.budget_seed(req,"spec-1",pool,meta,set_rows=[row])
        self.assertNotIn("setLayout",budget)
        self.assertEqual([x["id"] for x in budget["slots"]][:2],[1,2])
        self.assertIsNone(m.measured_set_layout({**row,"cases":row["cases"][:2]},"spec-1",meta))
        self.assertIsNone(m.measured_set_layout({**row,"cases":[arm(0,100),arm(2,120),arm(1,120)]},"spec-1",meta))
        self.assertIsNone(m.measured_set_layout({**row,"researchOnly":True},"spec-1",meta))
        self.assertIsNone(m.measured_set_layout({**row,"cases":[arm(0,100),{**arm(2,120),"missingEffectItemIds":[3]},arm(1,110)]},"spec-1",meta))
        zero={**row,"cases":[arm(0,130),arm(2,120),arm(1,110)]}
        scatter=m.admitted_seed(req,"spec-1",pool,meta,set_rows=[zero])
        self.assertEqual(scatter["setLayout"]["pieces"],0)
        self.assertEqual([x["id"] for x in scatter["slots"]],[1,2,7])
        a,b=m.seed_comparison_requests(req,draft)
        self.assertEqual(m.sets.player(b)["equipment"]["items"][0],{"id":3})
        self.assertEqual(gear[0],{"id":1,"enchant":7})

    def test_draft_can_use_verified_set_pieces_but_not_in_single_scatter_trial(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2};gear[4]={"id":5}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        meta={"items":{"1":[1,0,0,2,0,60],"2":[3,0,0,2,0,60],"3":[1,0,0,2,0,60],"4":[3,0,0,2,0,60],"5":[5,0,0,2,0,60]},"setIds":{"1":0,"2":0,"3":9,"4":9,"5":0},"baselineItems":{"1":["Old head",60,3,""],"2":["Old shoulder",60,3,""],"3":["Set head",60,3,"Fixture"],"4":["Set shoulder",60,3,"Fixture"],"5":["Old chest",60,3,""]}}
        def item(i,slot):return {"id":i,"item_class":"Armor","slot":slot,"subclass":"Leather","source_summary":"fixture","allowedSpecs":["spec-1"]}
        formal=[item(3,"Head"),item(4,"Shoulder")]
        self.assertEqual(m.candidate_plans(req,"spec-1",formal,[],meta),[])
        draft=m.admitted_seed(req,"spec-1",formal,meta)
        self.assertEqual(draft["admitted"],2)
        self.assertEqual([x["id"] for x in draft["slots"]],[3,4,5])
        self.assertEqual([x["setName"] for x in draft["slots"]],["Fixture","Fixture",""])
        self.assertEqual(draft["slots"][-1]["reason"],"no-admitted-slot-candidate")
        a,b=m.seed_comparison_requests(req,draft)
        self.assertEqual(m.sets.player(b)["equipment"]["items"][0],{"id":3})
        self.assertEqual(m.sets.player(b)["equipment"]["items"][2],{"id":4})

    def test_research_gap_alternatives_never_inflate_admitted_coverage(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[2]={"id":2}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        meta={"items":{"1":[1,0,0,1,0,60],"2":[3,0,0,1,0,60],"3":[1,0,0,1,0,60],"4":[1,0,0,4,0,60],"5":[1,0,0,1,0,60]},"setIds":{str(i):0 for i in range(1,6)},"baselineItems":{str(i):["Item "+str(i),60,3,""] for i in range(1,6)}}
        def item(i,sid="spec-19",native=True):return {"id":i,"item_class":"Armor","slot":"Head","subclass":"Cloth","source_summary":"fixture","allowedSpecs":[sid],"nativeResearchOnly":native}
        draft=m.admitted_seed(req,"spec-19",[],meta,research=[item(3),item(4),item(5,native=False)])
        self.assertEqual(draft["admitted"],0)
        self.assertEqual(draft["slots"][0]["id"],1)
        self.assertEqual(draft["slots"][0]["researchAlternatives"],[{"id":3,"name":"Item 3","researchOnly":True}])
        self.assertEqual(draft["slots"][1]["researchAlternatives"],[])

    def test_auxiliary_weapon_slots_include_shield_frill_and_relic(self):
        gear=[{} for _ in range(17)];gear[14]={"id":1};gear[15]={"id":2};gear[16]={"id":3}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={"1":[13,2,4,0,0,60],"2":[13,3,7,0,0,60],"3":[14,0,0,0,7,60],"4":[13,3,7,0,0,60],"5":[13,3,5,0,0,60],"6":[14,0,0,0,7,60],"7":[14,0,0,0,8,60]}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Item "+i,60,3,""] for i in index}}
        def item(i,slot,label):return {"id":i,"item_class":"Armor","slot":slot,"allowedSpecs":["spec-5"],"allowedWeaponPositions":{"spec-5":[label]}}
        pool=[item(4,"Shield","副手"),item(5,"Held In Off-hand","副手"),item(6,"Relic","聖物"),item(7,"Relic","聖物")]
        plans=m.weapon_plans(req,"spec-5",pool,meta)
        self.assertEqual([(r["position"],r["itemId"]) for r,_,_ in plans],[(15,4),(16,6)])
        gear[15]={"id":5}
        pool.append(item(2,"Shield","副手"))
        self.assertEqual([r["itemId"] for r,_,_ in m.weapon_plans(req,"spec-5",pool,meta)],[6])

    def test_cross_family_caster_main_only_and_never_relaxes_rogue(self):
        gear=[{} for _ in range(17)];gear[14]={"id":1};gear[15]={"id":2};gear[16]={"id":3}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        index={"1":[13,2,9,0,0,60],"2":[13,3,5,0,0,60],"3":[14,0,0,0,5,60],"4":[13,2,2,0,0,60],"5":[13,1,9,0,0,60],"6":[13,4,8,0,0,60],"7":[13,3,7,0,0,60]}
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Item "+i,60,3,""] for i in index}}
        def item(i,slot="主手",**kw):
            return {"id":i,"item_class":"Weapon","allowedSpecs":["spec-19","spec-10"],"allowedWeaponPositions":{"spec-19":[slot],"spec-10":[slot]},"quality":3,**kw}
        pool=[item(4,pinnedProcRate=1),item(5),item(6,"雙手武器"),item(7,"副手",item_class="Armor",slot_override="Shield")]
        self.assertEqual(m.weapon_plans(req,"spec-19",pool,meta,per_slot=2,admitted_pair=True),[])
        plans=m.weapon_plans(req,"spec-19",pool,meta,per_slot=2,admitted_pair=True,cross_family=True)
        self.assertEqual(len(plans),1)
        r,a,b=plans[0]
        self.assertEqual({r["baseId"],r["itemId"]},{4,5})
        self.assertTrue(r["crossFamily"]);self.assertTrue(r["changedReferenceFamily"])
        self.assertEqual(m.sets.player(a)["equipment"]["items"][15],gear[15])
        self.assertEqual(m.sets.player(b)["equipment"]["items"][15],gear[15])
        self.assertEqual(m.weapon_plans(req,"spec-10",pool,meta,per_slot=2,admitted_pair=True,cross_family=True),[])

    def test_inactive_apl_swap_is_not_an_active_equipment_swap(self):
        gear=[{} for _ in range(17)];gear[0]={"id":1};gear[14]={"id":3}
        rotation={"type":"TypeAPL","priorityList":[{"action":{"itemSwap":{"swapSet":"Swap1"}}}]}
        p={"equipment":{"items":gear},"rotation":rotation}
        req={"raid":{"parties":[{"players":[p]}]}}
        meta={"items":{"1":[1,0,0,4,0,60],"2":[1,0,0,2,0,60],"3":[13,4,4,0,0,60],"4":[13,4,4,0,0,60]},"setIds":{"1":0,"2":0,"3":0,"4":0},"baselineItems":{"1":["Old",60,3,""],"2":["New",60,3,""],"3":["Main",60,3,""],"4":["Swap",60,3,""]}}
        item={"id":2,"item_class":"Armor","slot":"Head","subclass":"Leather","source_summary":"fixture","allowedSpecs":["spec-3"]}
        diag={}
        row,a,b=m.candidate_plans(req,"spec-3",[item],[],meta,diagnostics=diag)[0]
        self.assertTrue(row["inactiveSwapReference"]);self.assertFalse(row["preservedWeaponSwap"])
        self.assertEqual(diag["inactive_swap_reference_preserved"],1)
        self.assertEqual(m.sets.player(a)["rotation"],rotation)
        self.assertEqual(m.sets.player(b)["rotation"],rotation)
        self.assertNotIn("itemSwap",m.sets.player(b))
        p["enableItemSwap"]=True
        self.assertEqual(m.candidate_plans(req,"spec-3",[item],[],meta),[])
        p["itemSwap"]={"items":[{} for _ in range(14)]+[{"id":4}]}
        self.assertTrue(m.candidate_plans(req,"spec-3",[item],[],meta)[0][0]["preservedWeaponSwap"])
        p["itemSwap"]={"items":[{"id":4}]}
        self.assertEqual(m.candidate_plans(req,"spec-3",[item],[],meta),[])

    def test_fixed_weapon_trials_preserve_inactive_swap_instructions(self):
        gear=[{} for _ in range(17)];gear[14]={"id":1,"enchant":7}
        rotation={"type":"TypeAPL","priorityList":[{"action":{"itemSwap":{"swapSet":"Swap1"}}}]}
        p={"equipment":{"items":gear},"rotation":rotation}
        req={"raid":{"parties":[{"players":[p]}]}}
        meta={"items":{str(i):[13,4,4,0,0,60] for i in range(1,4)},"setIds":{str(i):0 for i in range(1,4)},"baselineItems":{str(i):["Weapon "+str(i),60,3,""] for i in range(1,4)}}
        item={"id":2,"item_class":"Weapon","allowedSpecs":["spec-26"],"allowedWeaponPositions":{"spec-26":["雙手武器"]}}
        row,a,b=m.weapon_plans(req,"spec-26",[item],meta)[0]
        self.assertTrue(row["inactiveSwapReference"])
        self.assertEqual(m.sets.player(a)["rotation"],rotation)
        self.assertEqual(m.sets.player(b)["rotation"],rotation)
        self.assertEqual(m.sets.player(b)["equipment"]["items"][14],{"id":2})
        self.assertNotIn("itemSwap",m.sets.player(b))
        p["enableItemSwap"]=True
        self.assertEqual(m.weapon_plans(req,"spec-26",[item],meta),[])
        p["itemSwap"]={"items":[{} for _ in range(14)]+[{"id":3}]}
        self.assertEqual(m.weapon_plans(req,"spec-26",[item],meta),[])

    def test_native_weapon_capabilities_reject_false_catalog_flags(self):
        gear=[{} for _ in range(17)];gear[14]={"id":1};gear[15]={"id":2}
        index={"1":[13,2,9,0,0,60],"2":[13,3,5,0,0,60]}
        cases=[
            ("Hunter",[14,0,0,0,4,60],16,None),
            ("Warrior",[14,0,0,0,4,60],16,"遠程"),
            ("Druid",[14,0,0,0,6,60],16,"聖物"),
            ("Priest",[14,0,0,0,6,60],16,None),
            ("Shaman",[13,2,1,0,0,60],15,None),
            ("Rogue",[13,2,1,0,0,60],15,"副手"),
            ("Mage",[13,3,7,0,0,60],15,None),
            ("Mage",[13,3,5,0,0,60],15,"副手"),
            ("Druid",[13,2,6,0,0,60],14,None),
            ("Rogue",[13,4,9,0,0,60],14,None),
        ]
        for cls,a,pos,expected in cases:
            self.assertEqual(m.native_weapon_slot(cls,a,pos,gear,index),expected,(cls,a,pos))
        gear[15]={}
        self.assertEqual(m.native_weapon_slot("Druid",[13,4,6,0,0,60],14,gear,index),"雙手武器")
        self.assertIsNone(m.native_weapon_slot("Rogue",[13,4,9,0,0,60],14,gear,index))
        gear[14]={"id":1};gear[16]={"id":3}
        index.update({"3":[14,0,0,0,4,60],"4":[14,0,0,0,4,60]})
        meta={"items":index,"setIds":{i:0 for i in index},"baselineItems":{i:["Item "+i,60,3,""] for i in index}}
        req={"raid":{"parties":[{"players":[{"equipment":{"items":gear},"rotation":{"type":"TypeAPL"}}]}]}}
        bad={"id":4,"item_class":"Weapon","allowedSpecs":["spec-7"],"allowedWeaponPositions":{"spec-7":["遠程"]}}
        self.assertEqual(m.weapon_plans(req,"spec-7",[bad],meta),[])
        draft=m.admitted_seed(req,"spec-7",[bad],meta)
        self.assertEqual(draft["admitted"],0)

if __name__=="__main__":unittest.main()
