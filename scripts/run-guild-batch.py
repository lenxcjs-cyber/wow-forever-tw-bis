"""Run a Tomb guild batch exported by the site with a trusted local v1.0.12 CLI.

Usage: python3 scripts/run-guild-batch.py /path/to/wowsimcli batch.json result.json
Requires Python 3.10+, local CLI v1.0.12 and its normal runtime data.
This runs locally, not in GitHub Pages. Only compare within each encounter.
Input and output contain character configurations: share only if intended.
"""
import copy, hashlib, json, math, re, subprocess, sys, tempfile
from pathlib import Path

COMMIT="3b9c125a9b1387cd53ce2bb12969e0c6b54b813e"
SCENARIOS={"guild-50k":(60,50000,1,60),"guild-boss":(63,300000,1,180),"guild-5x50k":(60,50000,5,60)}
FIELDS="dpsWarrior dpsWarrior protectionWarrior holyPaladin protectionPaladin retributionPaladin hunter hunter hunter rogue rogue rogue healerPriest healerPriest dpsPriest elementalShaman enhancementShaman restorationShaman mage mage mage warlock warlock warlock balanceDruid feralCatDruid feralBearDruid restorationDruid".split()
TANKS={"spec-3","spec-5","spec-27"}
HEALS={"spec-4","spec-13","spec-14","spec-18","spec-28"}
def finite(v):return type(v) in (int,float) and math.isfinite(v)
def get_player_position(request):
    if not isinstance(request,dict) or type(request.get("type")) is bool or request.get("type") not in (1,"SimTypeIndividual"):raise ValueError("Requires individual simulation")
    parties=request.get("raid",{}).get("parties",[])
    if not isinstance(parties,list) or not 1<=len(parties)<=5:raise ValueError("Invalid parties")
    players=[]
    for pi,party in enumerate(parties):
        if party is None:continue
        if not isinstance(party,dict):raise ValueError("Invalid party")
        members=party.get("players",[])
        if members is None:members=[]
        if not isinstance(members,list) or len(members)>5:raise ValueError("Invalid party members")
        for i,p in enumerate(members):
            if p is None:continue
            if not isinstance(p,dict):raise ValueError("Invalid player")
            if p:players.append((p,pi*5+i))
    if len(players)!=1:raise ValueError("Requires one character")
    return players[0]
def get_player(request):
    return get_player_position(request)[0]
def controlled_signature(req,across_scenarios=False):
    base=copy.deepcopy(req);get_player(base).pop("equipment",None)
    if across_scenarios:base.pop("encounter",None)
    return json.dumps(base,sort_keys=True,allow_nan=False,separators=(",",":"))
def has_item_swap(p):
    if p.get("enableItemSwap") or p.get("enable_item_swap"):return True
    for key in ("itemSwap","item_swap"):
        swap=p.get(key)
        if swap is None:continue
        if not isinstance(swap,dict):return True
        for field in ("items","swapSets","swap_sets"):
            value=swap.get(field)
            if value is None:continue
            if not isinstance(value,list):return True
            if field=="items":
                if any(not isinstance(x,dict) or x.get("id") for x in value):return True
            elif value:return True
    return bool(re.search(r'"(?:itemSwap|item_swap)"\s*:',json.dumps(p.get("rotation"))))
def validate(data):
    if not isinstance(data,dict) or data.get("format")!="tomb-guild-batch/1" or data.get("commit")!=COMMIT:raise ValueError("Wrong batch version")
    sid=data.get("spec")
    if not isinstance(sid,str) or not re.fullmatch(r"spec-(?:[1-9]|1[0-9]|2[0-8])",sid):raise ValueError("Invalid specialization")
    cases=data.get("cases")
    scope=data.get("scenarios")
    if scope is None:keys=list(SCENARIOS)
    else:
        if not isinstance(scope,list) or len(scope) not in (1,3) or any(not isinstance(k,str) or k not in SCENARIOS for k in scope) or len(set(scope))!=len(scope):raise ValueError("Invalid scenario scope")
        keys=[key for key in SCENARIOS if key in scope]
    if not isinstance(cases,list) or len(cases) not in [n*len(keys) for n in range(2,7)]:raise ValueError("Expected 2–6 variants per scenario")
    expected=len(cases)//len(keys)
    by={}
    for c in cases:
        if not isinstance(c,dict):raise ValueError("Invalid case")
        key=c.get("scenario");idx=c.get("variant");name=c.get("name");req=c.get("request")
        if key not in keys or type(idx) is not int or not 0<=idx<expected or not isinstance(name,str) or not name.strip() or name!=name.strip() or len(name)>80 or (key,idx) in by:raise ValueError("Invalid or duplicate case")
        p=get_player(req)
        index=int(sid.split("-")[1])-1;field=FIELDS[index]
        if not isinstance(p.get(field),dict) or any(p.get(k) is not None for k in set(FIELDS)-{field}) or not isinstance(p.get("rotation"),dict):raise ValueError("Wrong player specialization or missing rotation")
        cls=[1,2,3,4,5,7,8,9,11][min(8,index//3)];class_name=["warrior","paladin","hunter","rogue","priest","shaman","mage","warlock","druid"][min(8,index//3)]
        if p.get("class") is not None and not (type(p["class"]) is int and p["class"]==cls or isinstance(p["class"],str) and p["class"].lower()=="class"+class_name):raise ValueError("Wrong player class")
        if p.get("database") is not None:raise ValueError("Custom engine database unsupported")
        gear=p.get("equipment",{}).get("items",[])
        if not isinstance(gear,list) or any(not isinstance(x,dict) for x in gear):raise ValueError("Invalid equipment")
        if len(gear)!=17 or any(type(x.get("id",0)) is not int or not 0<=x.get("id",0)<=999999999 for x in gear):raise ValueError("Invalid equipment")
        ids=[x["id"] for x in gear if x.get("id",0)>0]
        if len(ids)!=len(set(ids)) or len({13965,13966,13968}.intersection(ids))>1:raise ValueError("Duplicate or exclusive equipment")
        if any(not x.get("id",0) and any(x.get(k,0)!=0 for k in ("enchant","randomSuffix")) for x in gear):raise ValueError("Empty equipment slot has modifiers")
        if any(set(x)-{"id","enchant","randomSuffix"} for x in gear):raise ValueError("Unexpected equipment fields")
        if any(type(x.get(k,0)) is not int or not (0 if k=="enchant" else -2147483647)<=x.get(k,0)<=2147483647 for x in gear for k in ("enchant","randomSuffix")):raise ValueError("Invalid enchant or suffix")
        if has_item_swap(p):raise ValueError("Item swap unsupported")
        dummies=req["raid"].get("targetDummies",0)
        if type(dummies) is not int or not 0<=dummies<=24:raise ValueError("Invalid target dummy count")
        opt=req.get("simOptions",{});n=opt.get("iterations")
        if type(n) is not int or not 1<=n<=10000 or opt.get("interactive"):raise ValueError("Iterations must be 1–10000, noninteractive")
        level,hp,count,duration=SCENARIOS[key]
        e=req["encounter"];targets=e["targets"];tank=sid in TANKS
        if e.get("duration")!=duration or e.get("durationVariation",0)!=0 or e.get("executeProportion20")!=0.2 or e.get("executeProportion35")!=0.35 or len(targets)!=count or p.get("inFrontOfTarget") is not tank:raise ValueError("Guild encounter mismatch")
        if req["raid"].get("tanks",[])!=([{"type":"Player","index":get_player_position(req)[1]}] if tank else []):raise ValueError("Tank assignment mismatch")
        if any(re.search(r"sunder|exposeArmor|faerieFire|curseOfRecklessness|curseOfElements|curseOfShadow|armor|resistance",name,re.I) for name in req["raid"].get("debuffs",{})):raise ValueError("External armor/resistance debuff present")
        if any(t.get("level")!=level or t.get("stats")!=[hp if i==29 else 0 for i in range(39)] or t.get("tankIndex")!=(0 if tank else -1) or t.get("id") or t.get("targetInputs") or t.get("disabledAtStart") or t.get("swingSpeed")!=2 or t.get("minBaseDamage")!=(1000 if level==63 else 300) or t.get("damageSpread",0)!=0 or t.get("mobType")!="MobTypeUnknown" or t.get("canCrush") is not (level==63) or t.get("parryHaste") for t in targets):raise ValueError("Guild target stats mismatch")
        by[key,idx]=c
    if any((key,i) not in by for key in keys for i in range(expected)):raise ValueError("Missing scenario or variant")
    first=keys[0]
    common=controlled_signature(by[first,0]["request"],True)
    names=set();gear_signatures=set()
    for i in range(expected):
        row=by[first,i]
        name=row["name"]
        if name in names:raise ValueError("Duplicate variant name")
        names.add(name)
        gear=get_player(row["request"])["equipment"]["items"]
        sig=tuple(tuple(x.get(k,0) for k in ("id","enchant","randomSuffix")) for x in gear)
        if sig in gear_signatures:raise ValueError("Duplicate equipment variant")
        gear_signatures.add(sig)
    for key in keys:
        base=by[key,0]
        if controlled_signature(base["request"],True)!=common:raise ValueError("Non-encounter settings changed across scenarios")
        if base["name"]!="原始配裝":raise ValueError("Missing original gear")
        sig=controlled_signature(base["request"])
        for i in range(expected):
            c=by[key,i]
            if controlled_signature(c["request"])!=sig:raise ValueError("A/B changes more than equipment")
            if c["name"]!=by[first,i]["name"]:raise ValueError("Variant name mismatch")
            if get_player(c["request"])["equipment"]!=get_player(by[first,i]["request"])["equipment"]:raise ValueError("Variant gear mismatch across scenarios")
    return sid,[by[key,i] for key in keys for i in range(expected)]

def metrics(raw,request,sid,allow_zero=False):
    n=request["simOptions"]["iterations"]
    if not isinstance(raw,dict) or raw.get("error") or raw.get("iterationsDone")!=n:raise ValueError("Engine did not complete requested iterations")
    duration=raw.get("avgIterationDuration")
    if not finite(duration) or abs(duration-request["encounter"]["duration"])>1e-6:raise ValueError("Unexpected duration")
    players=[p for party in raw.get("raidMetrics",{}).get("parties",[]) for p in party.get("players",[]) if isinstance(p,dict) and any(finite(p.get(k,{}).get("avg")) for k in ("dps","threat","hps")) and not re.match(r"^Target Dummy \d+",p.get("name",""))]
    if len(players)!=1:raise ValueError("Cannot uniquely identify character metrics")
    p=players[0];out={}
    for k,f in (("dps","dps"),("tps","threat"),("hps","hps"),("dtps","dtps")):
        for suffix,field in (("","avg"),("Stdev","stdev")):
            v=p.get(f,{}).get(field)
            if finite(v) and v>=0:out[k+suffix]=v
    death=p.get("chanceOfDeath")
    if finite(death) and 0<=death<=1:out["death"]=death
    key="tps" if sid in TANKS else "hps" if sid in HEALS else "dps"
    if key not in out or not allow_zero and out[key]==0:raise ValueError("Missing valid role metric; baseline must be positive")
    if sid in TANKS and not {"dtps","death"}<=out.keys():raise ValueError("Missing tank survival metrics")
    return {"metrics":out,"iterations":n,"duration":duration}
def run(cli,source,dest):
    cli=Path(cli).resolve();source=Path(source).resolve();dest=Path(dest).resolve()
    if source==dest:raise ValueError("Input and output must differ")
    if source.stat().st_size>8_000_000:raise ValueError("Input too large")
    raw=source.read_bytes();data=json.loads(raw);sid,cases=validate(data)
    result={"format":"tomb-guild-results/1","commit":COMMIT,"spec":sid,"inputSha256":hashlib.sha256(raw).hexdigest(),"scenarios":list(dict.fromkeys(c["scenario"] for c in cases)),"expectedCases":len(cases),"cases":[],"finished":False}
    def save():
        temp=dest.with_suffix(dest.suffix+".tmp")
        temp.write_text(json.dumps(result,ensure_ascii=False,allow_nan=False,indent=2),encoding="utf-8");temp.replace(dest)
    save()
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/"request.json"
        for case in cases:
            row={k:case[k] for k in ("scenario","variant","name")}
            req=case["request"]
            try:
                path.write_text(json.dumps(req,allow_nan=False),encoding="utf-8")
                proc=subprocess.run([str(cli),"sim","--infile",str(path)],capture_output=True,text=True,timeout=180,check=True)
                row.update(metrics(json.loads(proc.stdout),req,sid,allow_zero=case["variant"]>0))
            except (OSError,ValueError,TypeError,KeyError,subprocess.SubprocessError) as e:row["error"]=type(e).__name__
            result["cases"].append(row);save()
            print(row["scenario"],row["name"],row.get("error","OK"),flush=True)
    result["finished"]=True;save()
if __name__=="__main__":
    if len(sys.argv)!=4:raise SystemExit(__doc__)
    run(*sys.argv[1:])
