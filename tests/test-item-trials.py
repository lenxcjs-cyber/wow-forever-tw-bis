import importlib.util, unittest
from pathlib import Path
p=Path(__file__).resolve().parents[1]/"scripts/run-item-trials.py"
spec=importlib.util.spec_from_file_location("item_trials",p)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class Trials(unittest.TestCase):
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

if __name__=="__main__":unittest.main()
