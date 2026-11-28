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
EXTRA = [
([15],"ui/specs/priest/dps/defaults.siml","shadow","default"),
([17],"ui/specs/shaman/enhancement/builds/default.build.json","enhancement","default"),
([25],"ui/specs/druid/balance/defaults.siml","balance","default"),
]
def read_gear(path):
    if path.suffix == ".json":
        raw = json.loads(path.read_text())
        items = raw.get("items")
        if items is None:
            items = raw["player"]["equipment"]["items"]
        if not isinstance(items,list) or len(items) != 17:
            raise ValueError("expected 17 positions")
        rows=[]
        for slot,x in zip(SLOTS,items):
            if not isinstance(x,dict) or type(x.get("id")) is not int or x["id"] <= 0:
                continue
            row={"slot":slot,"id":x["id"]}
            if type(x.get("randomSuffix")) is int and x["randomSuffix"]:
                row["randomSuffix"]=x["randomSuffix"]
            rows.append(row)
        return rows
    lines=path.read_text().splitlines()
    # Full SIML contains several sections: read only gear, not item uses or swaps.
    gear_header=next((i for i,l in enumerate(lines) if l.strip()=="gear:"),None)
    if gear_header is not None:
        lines=lines[gear_header+1:]
        end=next((i for i,l in enumerate(lines) if l and not l[0].isspace()),len(lines))
        lines=lines[:end]
    rows=[]
    for line in lines:
        match=re.match(r"^\s*(\w+)\s+([a-z0-9_]+)(?:\s|$)",line,re.I)
        if match and match[1] in SLOTS:
            row={"slot":match[1],"key":match[2]}
            rest=line[match.end():].strip()
            suffix=re.match(r"^(of_[a-z0-9_]+)(?:\s|$)",rest,re.I)
            if suffix:
                row["suffix"]=suffix[1]
            rows.append(row)
    if len({r["slot"] for r in rows}) != len(rows):
        raise ValueError("duplicate position")
    return rows

def build(root):
    sets,missing=[],[]
    jobs=[]
    for specs,folder,name,variant,kind in SETS:
        stem=Path("ui/specs")/folder/"gear_sets"/(name+".gear")
        paths=[stem.with_suffix(".gear"+ext) for ext in (".json",".siml")]
        jobs.append((specs,next((p for p in paths if (root/p).is_file()),None),variant,kind))
    jobs.extend((specs,Path(path),variant,kind) for specs,path,variant,kind in EXTRA)
    for specs,path,variant,kind in jobs:
        try:
            if path is None: raise ValueError("missing file")
            items=read_gear(root/path)
            if len(items)<10: raise ValueError("incomplete set")
            sets.append({"specs":[f"spec-{n}" for n in specs],"variant":variant,
                         "kind":kind,"path":str(path),"items":items})
        except (ValueError,KeyError,TypeError,OSError) as e:
            missing.append({"variant":variant,"reason":str(e)})
    covered={spec for row in sets for spec in row["specs"]}
    return {"format":1,"commit":COMMIT,"sets":sets,"missing":missing,
            "uncovered":[f"spec-{n}" for n in range(1,29) if f"spec-{n}" not in covered]}

if __name__=="__main__":
    data=build(Path(sys.argv[1]))
    if not data["sets"]: raise SystemExit("No upstream sets extracted")
    Path(sys.argv[2]).write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
    print("Reference gear sets:",len(data["sets"]), "unavailable:",len(data["missing"]))
