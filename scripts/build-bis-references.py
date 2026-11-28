"""Extract pinned upstream gear references, not independent BiS claims.
Source: wowsims/forever, MIT. Run against the already checked-out source.
"""
import json
import re
import sys
from pathlib import Path

COMMIT = "3b9c125a9b1387cd53ce2bb12969e0c6b54b813e"
SLOTS = "head neck shoulder back chest wrist hands waist legs feet finger1 finger2 trinket1 trinket2 main_hand off_hand ranged".split()
SETS = [
([1],"warrior/dps","prebis_arms","arms","pre-raid"),
([2],"warrior/dps","prebis_fury","fury","pre-raid"),
([2],"warrior/dps","prebis_fury_2h","fury2h","pre-raid"),
([3],"warrior/protection","prebis_balanced","balanced","pre-raid"),
([3],"warrior/protection","prebis_offensive","offensive","pre-raid"),
([4],"paladin/holy","default","holy","default"),
([5],"paladin/protection","default","protection","default"),
([6],"paladin/retribution","default","retribution","default"),
([6],"paladin/retribution","holy_shock","holyshock","default"),
([7,8],"hunter/dps","prebis_turret","turret","pre-raid"),
([9],"hunter/dps","prebis_weave","weave","pre-raid"),
([9],"hunter/dps","prebis_melee","melee","pre-raid"),
([10],"rogue/dps","muti","assassination","reference"),
([11],"rogue/dps","sinister","sinister","reference"),
([11,12],"rogue/dps","backstab","backstab","reference"),
([12],"rogue/dps","hemo","hemo","reference"),
([13,14],"priest/healer","preraid","healer","pre-raid"),
([16],"shaman/elemental","budget","elemental","budget"),
([19],"mage/dps","preraid","arcane","pre-raid"),
([20],"mage/dps","preraidFire","fire","pre-raid"),
([21],"mage/dps","preraidFrost","frost","pre-raid"),
([22],"warlock/dps","aff_wrack","affliction","reference"),
([23],"warlock/dps","demo_fire_brand","demo_fire","reference"),
([23],"warlock/dps","demo_shadow_brand","demo_shadow","reference"),
([24],"warlock/dps","destro","destruction","reference"),
([26],"druid/feralcat","pre_raid","cat","pre-raid"),
([27],"druid/feralbear","default","bear","default"),
]
def read_gear(path):
    if path.suffix == ".json":
        items = json.loads(path.read_text())["items"]
        if len(items) != 17:
            raise ValueError("expected 17 positions")
        return [{"slot": slot, "id": x["id"]} for slot,x in zip(SLOTS,items)
                if isinstance(x,dict) and type(x.get("id")) is int and x["id"] > 0]
    rows=[]
    for line in path.read_text().splitlines():
        match=re.match(r"^\s*(\w+)\s+([a-z0-9_]+)(?:\s|$)",line,re.I)
        if match and match[1] in SLOTS:
            rows.append({"slot":match[1],"key":match[2]})
    if len({r["slot"] for r in rows}) != len(rows):
        raise ValueError("duplicate position")
    return rows

def build(root):
    sets,missing=[],[]
    for specs,folder,name,variant,kind in SETS:
        stem=Path("ui/specs")/folder/"gear_sets"/(name+".gear")
        paths=[stem.with_suffix(".gear"+ext) for ext in (".json",".siml")]
        path=next((p for p in paths if (root/p).is_file()),None)
        try:
            if path is None: raise ValueError("missing file")
            items=read_gear(root/path)
            if len(items)<10: raise ValueError("incomplete set")
            sets.append({"specs":[f"spec-{n}" for n in specs],"variant":variant,
                         "kind":kind,"path":str(path),"items":items})
        except (ValueError,KeyError,TypeError,OSError) as e:
            missing.append({"variant":variant,"reason":str(e)})
    return {"format":1,"commit":COMMIT,"sets":sets,"missing":missing}

if __name__=="__main__":
    data=build(Path(sys.argv[1]))
    if not data["sets"]: raise SystemExit("No upstream sets extracted")
    Path(sys.argv[2]).write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
    print("Reference gear sets:",len(data["sets"]), "unavailable:",len(data["missing"]))
