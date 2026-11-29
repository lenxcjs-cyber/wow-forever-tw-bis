"""Bounded, controlled single-slot armor/trinket trials, not optimized BiS."""
import copy, importlib.util, json, sys, tempfile, time
from pathlib import Path
loader=importlib.util.spec_from_file_location("set_trials",Path(__file__).with_name("run-set-trials.py"))
sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
mod=sets.mod
SLOT_TYPES=[1,2,3,4,5,6,7,8,9,10,11,11,12,12]

def candidate_plans(request,sid,formal,research,metadata,limit=2):
    """Only same-slot, non-set alternatives. Keep all other equipment and APL fixed."""
    if not isinstance(metadata,dict):return []
    p=sets.player(request)
    gear=p.get("equipment",{}).get("items",[])
    if len(gear)!=17 or any(not isinstance(x,dict) for x in gear) or sets.batch.has_item_swap(p):return []
    ids=[sets.num(x.get("id")) for x in gear if x.get("id")]
    if not sets.compatible_gear_ids(ids):return []
    index=metadata.get("items",{});setids=metadata.get("setIds",{});details=metadata.get("baselineItems",{})
    if any(str(i) not in index for i in ids):return []
    cls=sets.CLASSES[int(sid.split("-")[1])-1]
    clsid=sets.CLASS_IDS[cls]
    def row(i,slot):
        a=index.get(str(i));d=details.get(str(i))
        if not isinstance(a,list) or len(a)<6 or any(type(v) is not int for v in a) or a[0]!=SLOT_TYPES[slot] or not 0<=a[3]<=sets.ARMOR[cls]+1 or not 0<=a[5]<=60 or a[6:] and clsid not in a[6:]:return None
        if setids.get(str(i))!=0 or not isinstance(d,list) or len(d)!=4 or d[3] or type(d[1]) is not int or d[1]<=0:return None
        return d
    plans=[]
    for pos,slot in enumerate(sets.SLOTS):
        old=sets.num(gear[pos].get("id"))
        base=row(old,pos)
        if not base:continue
        blocked=set(ids)-{old}
        pool=[]
        for tier,items in enumerate((formal,research)):
            for x in items:
                i=sets.num(x.get("id"))
                if i<=0 or i==old or i in blocked or sets.quest_choice_conflict(i,blocked) or sid not in x.get("allowedSpecs",[]) or not sets.slot_matches(x,slot) or not sets.eligible(x,cls):continue
                d=row(i,pos)
                if not d:continue
                if tier and x.get("nativeResearchOnly") is not True:continue
                # No guessed EP: closest ilvl, then highest quality, deterministic ID.
                key=(tier,abs(d[1]-base[1]),-sets.num(x.get("quality")),i)
                pool.append((key,x,d))
        if not pool:continue
        key,x,d=min(pool,key=lambda a:a[0]);i=sets.num(x["id"])
        control=copy.deepcopy(request);variant=copy.deepcopy(request)
        sets.player(control)["equipment"]["items"][pos]={"id":old}
        sets.player(variant)["equipment"]["items"][pos]={"id":i}
        record={"spec":sid,"slot":slot,"position":pos,"baseId":old,"baseName":base[0],"itemId":i,"itemName":d[0],"researchCandidate":bool(key[0]),"baseIlvl":base[1],"itemIlvl":d[1]}
        # Include trinkets early because their effects are not captured by panel stats.
        plans.append(((key[0],0 if slot=="Trinket" else 1,key[1],pos),record,control,variant))
    return [(r,a,b) for _,r,a,b in sorted(plans,key=lambda x:x[0])[:limit]]

def run(cli,root,site):
    site=Path(site).resolve();root=Path(root).resolve();cli=Path(cli).resolve()
    def read(name):return json.loads((site/name).read_text(encoding="utf-8"))
    metadata=sets.set_trial_metadata(site)
    snapshot=read("combat-presets.json");admitted=read("acquisition-admitted.json");catalog=read("gear-catalog.json")
    build=catalog["meta"]["client_build"]
    if not metadata or snapshot.get("commit")!=mod.COMMIT or admitted.get("format")!="tomb-acquisition-admitted/1" or admitted.get("build")!=build or not isinstance(admitted.get("items"),list):raise ValueError("Missing matched native metadata/acquisition")
    formal=admitted["items"];allowed={sets.num(x["id"]) for x in formal}
    research=[]
    try:
        r=read("acquisition-native-research.json")
        if r.get("format")=="tomb-native-research/1" and r.get("commit")==mod.COMMIT and r.get("build")==build:
            research=[x for x in r.get("items",[]) if x.get("nativeResearchOnly") is True and sets.num(x["id"]) not in allowed]
    except (OSError,ValueError,TypeError,KeyError):pass
    coverage=sets.batch.load_effect_coverage(site/"engine-effect-coverage.json")
    jobs=[]
    for n in range(1,29):
        sid="spec-"+str(n)
        if sid in mod.HEALERS:continue
        best=[]
        for c in snapshot.get("cases",[]):
            file=c.get("requestFile")
            if c.get("spec")!=sid or c.get("scenario")!="guild-boss" or not isinstance(file,str) or not file.startswith("combat-requests/"+sid+"-") or ".." in file:continue
            try:
                plans=candidate_plans(read(file),sid,formal,research,metadata)
                for row,a,b in plans:row.update(scenario="guild-boss",baseLabel=c.get("label"),researchOnly=True)
                if len(plans)>len(best) or len(plans)==len(best) and sum(not x[0]["researchCandidate"] for x in plans)>sum(not x[0]["researchCandidate"] for x in best):best=plans
            except (ValueError,TypeError,KeyError,OSError):continue
        jobs.extend(best)
    # One comparison per spec first, then the second, within the shared time budget.
    groups={}
    for job in jobs:groups.setdefault(job[0]["spec"],[]).append(job)
    jobs=[group[i] for i in range(2) for group in groups.values() if i<len(group)]
    rows=[];start=time.monotonic()
    def save(finished):
        out=site/"item-trials.json";temp=out.with_suffix(".tmp")
        temp.write_text(json.dumps({"format":"tomb-item-trials/1","commit":mod.COMMIT,"build":build,"finished":finished,"planned":len(jobs),"trials":rows},ensure_ascii=False,allow_nan=False),encoding="utf-8");temp.replace(out)
    def measure(req,sid,variant):
        with tempfile.TemporaryDirectory() as tmp:
            f=Path(tmp)/"request.json";f.write_text(json.dumps(req),encoding="utf-8")
            with mod.invocation_budget(max(0,min(30,300-(time.monotonic()-start)))):
                raw=mod.invoke(cli,root,["sim","--infile",str(f)])
        metrics,duration,_=mod.direct_metrics(raw,sid,allow_zero=variant)
        if sid in mod.TANKS and not all(mod.finite(metrics.get(k)) for k in ("tps","dtps","death")):raise ValueError("Missing tank metrics")
        gear=sets.player(req)["equipment"]["items"]
        return {"metrics":metrics,"duration":duration,"iterations":raw["iterationsDone"],"requestFile":mod.write_request_file(site,sid,req),"unverifiedItemIds":sorted({sets.num(x.get("id")) for x in gear if x.get("id")}-allowed),**sets.set_trial_effect_coverage(gear,coverage,metadata)}
    save(False)
    for row,a,b in jobs:
        if time.monotonic()-start>=300:break
        try:
            row["control"]=measure(a,row["spec"],False)
            row["variant"]=measure(b,row["spec"],True)
            if row["control"]["iterations"]!=row["variant"]["iterations"] or abs(row["control"]["duration"]-row["variant"]["duration"])>1e-6:raise ValueError("Incomparable encounter")
            print("Item trial:",json.dumps(row,ensure_ascii=False,allow_nan=False),flush=True)
        except (OSError,ValueError,TypeError,KeyError,mod.subprocess.SubprocessError) as e:
            row["error"]=mod.failure_kind(e)
        rows.append(row);save(False)
    save(len(rows)==len(jobs))
    print("Item trial results:",json.dumps({"planned":len(jobs),"success":sum("variant" in r and not r.get("error") for r in rows),"failed":sum(bool(r.get("error")) for r in rows),"attempted":len(rows)}),flush=True)

if __name__=="__main__":run(*sys.argv[1:])
