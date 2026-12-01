"""Bounded native set-vs-scatter trials using successful guild requests.
Candidate selection is a same-slot partial EP or item-level heuristic, not BiS.
All cases use the exact same encounter/APL/buffs and native engine effects.
"""
import copy,hashlib,importlib.util,json,sys,time
from collections import Counter
from pathlib import Path

spec=importlib.util.spec_from_file_location("presets",Path(__file__).with_name("run-combat-presets.py"))
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
batch_spec=importlib.util.spec_from_file_location("guild_batch",Path(__file__).with_name("run-guild-batch.py"))
batch=importlib.util.module_from_spec(batch_spec);batch_spec.loader.exec_module(batch)
SLOTS=["Head","Neck","Shoulder","Back","Chest","Wrist","Hands","Waist","Legs","Feet","Finger","Finger","Trinket","Trinket"]
CLASSES=["Warrior","Warrior","Warrior","Paladin","Paladin","Paladin","Hunter","Hunter","Hunter","Rogue","Rogue","Rogue","Priest","Priest","Priest","Shaman","Shaman","Shaman","Mage","Mage","Mage","Warlock","Warlock","Warlock","Druid","Druid","Druid","Druid"]
CLASS_IDS={"Warrior":1,"Paladin":2,"Hunter":3,"Rogue":4,"Priest":5,"Shaman":7,"Mage":8,"Warlock":9,"Druid":11}
ARMOR={"Warrior":3,"Paladin":3,"Hunter":2,"Shaman":2,"Rogue":1,"Druid":1,"Priest":0,"Mage":0,"Warlock":0}
ARMOR_ORDER={"Cloth":0,"Leather":1,"Mail":2,"Plate":3}
PROFESSIONS={0:"ProfessionUnknown",1:"Alchemy",2:"Blacksmithing",3:"Enchanting",4:"Engineering",5:"Herbalism",6:"Inscription",8:"Leatherworking",9:"Mining",10:"Skinning",11:"Tailoring"}
# Keep the known exclusive quest reward groups aligned with questChoiceGroup in guild-tools.js.
QUEST_CHOICE_GROUPS=(frozenset((13965,13966,13968)),frozenset(range(272437,272441)),frozenset(range(275968,275985)))
def quest_choice_conflict(item_id,other_ids):
    return any(item_id in group and any(other!=item_id and other in group for other in other_ids) for group in QUEST_CHOICE_GROUPS)
def compatible_gear_ids(ids):
    return len(ids)==len(set(ids)) and all(len(group.intersection(ids))<=1 for group in QUEST_CHOICE_GROUPS)
def profession_allowed(registry,player):
    needed=registry.get("requiredProfession")
    if not needed or needed=="ProfessionUnknown":return True
    return needed!="unknown" and needed in [PROFESSIONS.get(player.get(k),player.get(k)) for k in ("profession1","profession2")]
def num(value,default=0):
    try:return int(value)
    except (ValueError,TypeError):return default
def eligible(item,cls,allow_reputation=False):
    if item.get("item_class")!="Armor" or num(item.get("estimated")) or not item.get("source_summary") or num(item.get("required_level"))>60 or (not allow_reputation and item.get("required_reputation")) or item.get("required_skill") or item.get("required_profession"):return False
    mask=num(item.get("class_mask"),-1)
    if mask not in (0,-1) and not mask&(1<<(CLASS_IDS[cls]-1)):return False
    sub=item.get("subclass")
    return sub not in ARMOR_ORDER or ARMOR_ORDER[sub]<=ARMOR[cls]
def slot_matches(item,slot):
    return item.get("slot")==slot or slot=="Chest" and item.get("slot")=="Robe"
def item_set(item):
    return str(item.get("_trialSetKey",item.get("item_set")) or "").strip()

def set_id_key(ident):
    return "__native_set_"+str(ident)

def verified_set_identity(item,metadata,registry):
    """Mirror the pinned engine's ID-first membership; do not equate reissues."""
    if not isinstance(metadata,dict) or not isinstance(registry,list):return item
    key=str(item.get("id"))
    ids=metadata.get("setIds",{});details=metadata.get("baselineItems",{})
    if not isinstance(ids,dict) or not isinstance(details,dict):return item
    ident=ids.get(key);detail=details.get(key)
    if type(ident) is not int or ident<0 or not isinstance(detail,list) or len(detail)!=4 or not isinstance(detail[3],str):return item
    name=detail[3].strip()
    if not name:
        # The engine ignores empty SetName; quarantine contradictory metadata.
        resolved=set_id_key(ident) if ident else ""
        if ident:resolved="__unresolved_native_set_"+str(ident)
    elif ident and any(r.get("id")==ident for r in registry):
        resolved=set_id_key(ident)
    elif ident:
        # A registered set without ID can match by its primary or alternative name.
        names=[r for r in registry if not r.get("id") and name in (r.get("name"),r.get("alternativeName"))]
        resolved=name if len(names)==1 else "__unresolved_native_set_"+str(ident)
    else:
        resolved=name
    return {**item,"_trialSetKey":resolved}
def player(request):
    return request["raid"]["parties"][0]["players"][0]

def native_baseline_records(metadata):
    """Recover identity only, never acquisition, from the verified native DB."""
    if not isinstance(metadata,dict):return {}
    slots={1:"Head",2:"Neck",3:"Shoulder",4:"Back",5:"Chest",6:"Wrist",7:"Hands",8:"Waist",9:"Legs",10:"Feet",11:"Finger",12:"Trinket",13:"Weapon",14:"Ranged"}
    armor={0:"Miscellaneous",1:"Cloth",2:"Leather",3:"Mail",4:"Plate"}
    records={}
    types=metadata.get("items",{});sets=metadata.get("setIds",{});details=metadata.get("baselineItems",{})
    if not all(isinstance(x,dict) for x in (types,sets,details)):return records
    for key,detail in details.items():
        ident=num(key);row=types.get(key);set_id=sets.get(key)
        if ident<=0 or not isinstance(row,list) or len(row)<6 or any(type(v) is not int for v in row[:6]) or row[0] not in slots or row[3] not in armor or type(set_id) is not int or set_id<0:continue
        if not isinstance(detail,list) or len(detail)!=4:continue
        name,level,quality,set_name=detail
        if not isinstance(name,str) or not name.strip() or type(level) is not int or level<0 or type(quality) is not int or not 0<=quality<=7 or not isinstance(set_name,str):continue
        # Unknown set names remain marked, not silently treated as scatter.
        if set_id and not set_name.strip():set_name="__native_set_"+str(set_id)
        if not set_id and set_name.strip():continue
        slot=slots[row[0]]
        records[ident]={"id":ident,"name":name,"slot":slot,"subclass":armor[row[3]],"item_class":"Armor" if row[0]<=12 else "Weapon","item_set":set_name,"item_level":level,"quality":quality,"required_level":row[5],"nativeBaselineOnly":True,"estimated":1}
    return records

def prepare_catalog(items,admitted=None,metadata=None,registry=None):
    """Index source-qualified gear once, shared by all scenarios/spec trials."""
    by_id={num(x.get("id")):x for x in items if isinstance(x,dict)}
    if admitted is not None:
        for ident,record in native_baseline_records(metadata).items():
            by_id.setdefault(ident,record)
    # Only normalized, phase-admitted records can enter production replacement pools.
    allowed=None if admitted is None else {num(x["id"]):x for x in admitted}
    if allowed is not None:by_id.update(allowed)
    by_id={ident:verified_set_identity(row,metadata,registry) for ident,row in by_id.items()}
    native_ids=metadata.get("items") if isinstance(metadata,dict) else None
    classes={}
    for cls in CLASS_IDS:
        sets={};scatter={};class_sets=Counter();bit=1<<(CLASS_IDS[cls]-1)
        for x in by_id.values():
            if num(x.get("id"))<=0 or allowed is not None and num(x.get("id")) not in allowed or not eligible(x,cls):continue
            if isinstance(native_ids,dict) and str(x["id"]) not in native_ids:continue
            name=item_set(x)
            slot="Chest" if x.get("slot")=="Robe" else x.get("slot")
            key=(slot,x.get("subclass"))
            if name:
                sets.setdefault(name,{}).setdefault(key,[]).append(x)
                mask=num(x.get("class_mask"),-1)
                if mask not in (-1,0) and mask&bit:class_sets[name]+=1
            else:scatter.setdefault(key,[]).append(x)
        classes[cls]=(sets,scatter,class_sets)
    return by_id,classes,None if allowed is None else set(allowed)

def ep_score(item,weights):
    total=0.0
    for k,w in (weights or {}).items():
        v=item.get(k,0)
        if mod.finite(v) and mod.finite(w) and w>0:total+=v*w
    return total

def slot_candidates(index,slot,subclass,cross_armor=False):
    # Only widen armor slots; ring/trinket/neck miscellany retain their type.
    if cross_armor and subclass in ARMOR_ORDER:
        return [x for armor in ARMOR_ORDER for x in index.get((slot,armor),[])]
    return index.get((slot,subclass),[])

def fixed_set_trial_loadout(p):
    """Pinned engine requires enableItemSwap and a swap set for actual swapping.
    Allow inert APL references only; reject nonempty/unknown swap configurations.
    """
    if "item_swap" in p or "enable_item_swap" in p:return False
    enabled=p.get("enableItemSwap",False)
    if type(enabled) is not bool or enabled:return False
    swap=p.get("itemSwap")
    if swap is None:return True
    if not isinstance(swap,dict) or set(swap)-{"items","prepullBonusStats"}:return False
    rows=swap.get("items",[])
    return (isinstance(rows,list) and len(rows)<=17
            and all(isinstance(x,dict) and not any(x.values()) for x in rows)
            and not swap.get("prepullBonusStats"))

def set_plan(request,spec_id,items,registry,excluded=(),prepared=None,ep=None,diagnostics=None,worn_research=False,research_pool=False):
    def note(reason):
        if diagnostics is not None:diagnostics[reason]=diagnostics.get(reason,0)+1
    p=player(request);gear=p.get("equipment",{}).get("items",[])
    if len(gear)!=17 or not fixed_set_trial_loadout(p):
        note("unsupported_equipment_or_swap");return None
    initial_ids=[num(x.get("id")) for x in gear if x.get("id")]
    if not compatible_gear_ids(initial_ids):
        note("duplicate_or_exclusive_baseline");return None
    cls=CLASSES[int(spec_id.split("-")[1])-1]
    index,classes,allowed=prepared if prepared is not None else prepare_catalog(items)
    sets,scatter,class_sets=classes[cls]
    equipped=[index.get(num(x.get("id"))) for x in gear]
    if any(x is None and gear[i].get("id") for i,x in enumerate(equipped)):
        note("missing_baseline_catalog_item")
        for i,x in enumerate(equipped):
            if x is None and gear[i].get("id"):note("missing_item_id:"+str(gear[i]["id"]))
        return None
    if any(x and x.get("nativeBaselineOnly") and i<14 and not slot_matches(x,SLOTS[i]) for i,x in enumerate(equipped)):
        note("native_baseline_slot_mismatch");return None
    if any(x and x.get("nativeBaselineOnly") for x in equipped):note("native_baseline_recovered")
    current=equipped[:14]
    # The engine treats Name and AlternativeName as one registered set.
    # Merge their pools before ranking, and reject ambiguous alias ownership.
    names=Counter(item_set(x) for x in current if x and item_set(x))
    weights=ep.get("catalogWeights",{}) if ep else {}
    cross_armor=bool(weights) or research_pool
    def aliases(row):
        group={v.strip() for v in (row.get("name"),row.get("alternativeName")) if isinstance(v,str) and v.strip()}
        if type(row.get("id")) is int and row["id"]>0:group.add(set_id_key(row["id"]))
        return group
    registry_aliases=[(row,aliases(row)) for row in registry]
    owners=Counter(name for _,group in registry_aliases for name in group)
    order=[]
    for registered,group in registry_aliases:
        name=registered.get("name")
        if not isinstance(name,str) or not name.strip() or not group or group.intersection(excluded) or any(owners[a]!=1 for a in group):continue
        if not profession_allowed(registered,p):
            note("profession_restricted");continue
        # Fixed weapon/relic slots cannot be used in an honest zero-piece control.
        if any(x and item_set(x) in group for x in equipped[14:]):continue
        thresholds=sorted({num(b.get("pieces")) for b in registered.get("bonuses",[]) if 1<=num(b.get("pieces"))<=14})
        if not thresholds:continue
        available={}
        for alias in sorted(group):
            for key,rows in sets.get(alias,{}).items():available.setdefault(key,[]).extend(rows)
        worn_count=sum(names[a] for a in group)
        class_count=sum(class_sets[a] for a in group)
        generic=sum(bool(slot_candidates(available,SLOTS[i],old.get("subclass"),cross_armor)) for i,old in enumerate(current) if old)
        if worn_research and worn_count<min(thresholds):continue
        if worn_count or class_count or generic>=min(thresholds):
            order.append(((-worn_count,-class_count,-generic,name),registered,group,thresholds,available))
        elif available:
            note("insufficient_compatible_set_positions")
    if not order:note("no_candidate_set")
    order.sort(key=lambda x:x[0])
    for _,registered,group,thresholds,available in order:
        name=registered["name"]
        # Restrict to positions already occupied by this set or a compatible
        # same-subclass piece, or legal cross-armor where a partial EP is available.
        # Include both rings and trinkets; weapons remain fixed.
        positions=[]
        reserved={num(x.get("id")) for x in gear if x.get("id")}
        used=set()
        for i,slot in enumerate(SLOTS):
            old=current[i]
            if not old:continue
            old_id=num(old.get("id"));old_set=item_set(old) in group
            # Reserve both alternatives of earlier positions, so every prefix
            # remains legal, including adjacent and zero-piece controls.
            blocked=(reserved-{old_id})|used
            def compatible(x):
                candidate_id=num(x["id"])
                return candidate_id not in blocked and not quest_choice_conflict(candidate_id,blocked) and (spec_id in x.get("allowedSpecs",[]) if "allowedSpecs" in x or x.get("nativeResearchOnly") else True)
            if worn_research and not old_set:continue
            candidates=[x for x in slot_candidates(available,slot,old.get("subclass"),cross_armor) if compatible(x)]
            if worn_research and old_set and compatible(old):
                # Research can retain an original worn piece, never introduce
                # a new unadmitted item. The scatter control remains admitted.
                candidates=[old]
            if not candidates:
                if old_set:note("missing_admitted_set_replacement")
                continue
            # Prefer role-specific verified partial EP; otherwise nearest item level.
            key=lambda x:(-ep_score(x,weights),abs(num(x.get("item_level"))-num(old.get("item_level"))),-num(x.get("quality")),num(x["id"]))
            # An unadmitted worn set piece may be replaced by a different
            # admitted piece of the same set, just like an unadmitted scatter.
            chosen=old if old_set and any(num(x["id"])==old_id for x in candidates) else min(candidates,key=key)
            if not old_set and item_set(old):continue # do not remove another set
            # The original non-set item is only a positional reference.
            # Both tested alternatives may be admitted even if that original
            # item is not. Never use the unadmitted item as the control.
            old_admitted=eligible(old,cls) and compatible(old) and (allowed is None or old_id in allowed)
            if old_set or weights or not old_admitted:
                alternatives=[x for x in slot_candidates(scatter,slot,old.get("subclass"),cross_armor) if compatible(x)]
                if not old_set and old_admitted and compatible(old):alternatives.append(old)
                if not alternatives:
                    note("missing_scatter_control");continue
                loose=min(alternatives,key=key)
            else:
                if not compatible(old):continue
                loose=old
            used.update((num(chosen["id"]),num(loose["id"])))
            positions.append((i,chosen,loose,ep_score(loose,weights)-ep_score(chosen,weights) if weights else abs(num(chosen.get("item_level"))-num(loose.get("item_level")))))
        worn={i for i,x in enumerate(current) if x and item_set(x) in group}
        if not worn<={i for i,_,_,_ in positions}:
            note("cannot_remove_all_worn_set_pieces");continue
        possible=[n for n in thresholds if n<=len(positions)]
        if not possible:
            note("no_reachable_set_threshold");continue
        # Fixed-loadout gate above ensures no alternate equipment is active.
        positions.sort(key=lambda x:(x[3],x[0]))
        cases=[]
        # Prioritize registered thresholds, then adjacent pre-threshold counts.
        adjacent=sorted({n-1 for n in possible if n>1 and n-1 not in possible})
        for count in [0,*possible,*adjacent]:
            req=copy.deepcopy(request);g=player(req)["equipment"]["items"]
            for rank,(i,yes,no,_) in enumerate(positions):
                g[i]={"id":num((yes if rank<count else no)["id"])}
            ids=[num(x.get("id")) for x in g if x.get("id")]
            if not compatible_gear_ids(ids) or any(i not in index for i in ids):break
            if sum(item_set(index[i]) in group for i in ids)!=count:break
            cases.append((count,req))
        if len(cases)!=1+len(possible)+len(adjacent):
            note("invalid_control_equipment");continue
        return {"name":name,"setId":registered.get("id"),"source":registered.get("source"),"thresholds":possible,"registeredThresholds":thresholds,"adjacentCounts":adjacent,"cases":cases,"positions":[i for i,_,_,_ in positions],"crossArmor":cross_armor,"requiredProfession":registered.get("requiredProfession"),"researchOnly":worn_research or research_pool,"researchPool":research_pool,"epProfile":{k:ep[k] for k in ("label","source","declaration","catalogWeights","omitted") if k in ep} if weights else None,"items":[{"slot":SLOTS[i],"position":i,"setId":num(yes["id"]),"scatterId":num(no["id"]),"setArmor":yes.get("subclass"),"scatterArmor":no.get("subclass"),"setScore":ep_score(yes,weights) if weights else None,"scatterScore":ep_score(no,weights) if weights else None} for i,yes,no,_ in positions]}
    return None

def profile_for(profiles,sid,label):
    rows=profiles.get(sid,[])
    if not rows:return None
    variants={
        "spec-2":(("雙手","fury2h"),("雙持","fury")),
        "spec-3":(("進攻","offensive"),("平衡","balanced")),
        "spec-6":(("神聖震擊","holyshock"),("聖印","unsealed")),
        "spec-9":(("純近戰","melee"),("近遠穿插","weave")),
        "spec-11":(("背刺","daggers"),("邪惡攻擊","sinister")),
    }
    for marker,variant in variants.get(sid,()):
        if marker in str(label):
            return next((p for p in rows if p.get("variant")==variant),None)
    return rows[0]

def set_trial_metadata(site):
    """Use only the pinned, checksum-matched native item/set index.
    Browser verification is not required to read a static metadata file.
    """
    try:
        folder=Path(site)/"native-engine"
        manifest=json.loads((folder/"manifest.json").read_text(encoding="utf-8"))
        raw=(folder/"items.json").read_bytes()
        asset=manifest.get("assets",{}).get("items.json",{})
        if manifest.get("format")!="tomb-wasm/1" or manifest.get("commit")!=mod.COMMIT or manifest.get("verified") is not True or asset.get("bytes")!=len(raw) or asset.get("sha256")!=hashlib.sha256(raw).hexdigest():return None
        data=json.loads(raw)
        if data.get("metadataVersion")!=2 or not isinstance(data.get("setIds"),dict):return None
        return data
    except (OSError,ValueError,TypeError,AttributeError):return None

def set_trial_effect_coverage(gear,coverage,metadata=None):
    if coverage is None:return {"missingEffectItemIds":None,"missingEffectEnchantIds":None,"missingSetThresholds":None}
    return {"missingEffectItemIds":sorted({x.get("id",0) for x in gear}&coverage["missingItemIds"]),
            "missingEffectEnchantIds":sorted({x.get("enchant",0) for x in gear}&coverage["missingEnchantIds"]),
            "missingSetThresholds":batch.missing_set_coverage(gear,coverage,metadata)}

def select_set_trial_plans(candidates,limit=3):
    """Prefer formal evidence across every baseline, then broader threshold coverage.
    Different requests are never mixed inside a single comparison."""
    best={}
    def key(entry):
        row,cases=entry
        registered=row["registeredThresholds"]
        return (row.get("researchOnly") is True,
                -len(row["thresholds"])/max(1,len(registered)),
                -len(row["thresholds"]),-len(row["adjacentCounts"]),
                row.get("researchPool") is True,
                str(row.get("baseLabel") or ""),str(row["setName"]))
    for entry in candidates:
        row,_=entry
        identity=("id",row["setId"]) if type(row.get("setId")) is int and row["setId"]>0 else ("name",row["setName"])
        if identity not in best or key(entry)<key(best[identity]):best[identity]=entry
    return sorted(best.values(),key=key)[:limit]

def run(cli,root,site):
    site=Path(site).resolve();root=Path(root).resolve();cli=Path(cli).resolve()
    def read(name):return json.loads((site/name).read_text(encoding="utf-8"))
    snapshot=read("combat-presets.json");catalog=read("gear-catalog.json");registry=read("set-effects.json")
    if snapshot.get("commit")!=mod.COMMIT or registry.get("commit")!=mod.COMMIT:raise ValueError("Mismatched native snapshot")
    admitted=read("acquisition-admitted.json")
    if admitted.get("format")!="tomb-acquisition-admitted/1" or admitted.get("build")!=catalog["meta"].get("client_build") or not isinstance(admitted.get("items"),list):raise ValueError("Current-phase admission snapshot missing or mismatched")
    allowed_ids={num(x.get("id")) for x in admitted["items"] if isinstance(x,dict)}
    if len(allowed_ids)!=len(admitted["items"]) or 0 in allowed_ids:raise ValueError("Invalid phase-admitted item IDs")
    coverage=batch.load_effect_coverage(site/"engine-effect-coverage.json")
    metadata=set_trial_metadata(site)
    results=[];jobs=[];portfolios={};prepared=prepare_catalog(catalog["items"],admitted["items"],metadata,registry["sets"]);ep_by_spec={}
    research_prepared=None
    try:
        extra=read("acquisition-native-research.json")
        if metadata is not None and extra.get("format")=="tomb-native-research/1" and extra.get("commit")==mod.COMMIT and extra.get("build")==catalog["meta"].get("client_build") and isinstance(extra.get("items"),list):
            research_items=[x for x in extra["items"] if isinstance(x,dict) and x.get("nativeResearchOnly") is True and num(x.get("id"))>0 and num(x["id"]) not in allowed_ids and isinstance(x.get("allowedSpecs"),list)]
            if research_items:
                research_prepared=prepare_catalog(catalog["items"],admitted["items"]+research_items,metadata,registry["sets"])
    except (ValueError,OSError,TypeError,KeyError):pass
    print("Native baseline-only catalog records:",sum(x.get("nativeBaselineOnly") is True for x in prepared[0].values()),flush=True)
    planning={f"spec-{i}:{scenario}":{"spec":f"spec-{i}","scenario":scenario,"requestsExamined":0,"planningErrors":0,"plans":0,"rejections":{}} for i in range(1,29) for scenario in ("guild-boss","guild-50k","guild-5x50k")}
    try:
        ep=read("ep-presets.json")
        if ep.get("commit")==mod.COMMIT:
            for profile in ep.get("profiles",[]):ep_by_spec.setdefault(profile["spec"],[]).append(profile)
    except (OSError,ValueError,KeyError,TypeError):pass
    # First boss, then single mob, then five mobs. Round-robin specs within each.
    order={"guild-boss":0,"guild-50k":1,"guild-5x50k":2}
    for case in sorted(snapshot.get("cases",[]),key=lambda x:(order.get(x.get("scenario"),9),num(str(x.get("spec","")).split("-")[-1]))):
        sid=case.get("spec");scenario=case.get("scenario");file=case.get("requestFile")
        if scenario not in order or not isinstance(sid,str) or sid not in {"spec-"+str(i) for i in range(1,29)} or not file:continue
        if not isinstance(file,str) or not file.startswith("combat-requests/"+sid+"-") or ".." in file:continue
        diagnostic=planning[sid+":"+scenario]
        diagnostic["requestsExamined"]+=1
        try:
            request=read(file);excluded=set()
            for rank in range(3):
                plan=set_plan(request,sid,catalog["items"],registry["sets"],excluded,prepared,profile_for(ep_by_spec,sid,case.get("label")),diagnostics=diagnostic["rejections"])
                if not plan and research_prepared is not None:
                    # No partial EP comparison between complete and incomplete stat records.
                    plan=set_plan(request,sid,catalog["items"],registry["sets"],excluded,research_prepared,None,research_pool=True)
                    if not plan:plan=set_plan(request,sid,catalog["items"],registry["sets"],excluded,research_prepared,None,worn_research=True,research_pool=True)
                if not plan and metadata is not None:
                    plan=set_plan(request,sid,catalog["items"],registry["sets"],excluded,prepared,profile_for(ep_by_spec,sid,case.get("label")),diagnostics=None,worn_research=True)
                if not plan:break
                excluded.add(plan["name"])
                row={"spec":sid,"scenario":scenario,"setName":plan["name"],"setId":plan["setId"],"source":plan["source"],"thresholds":plan["thresholds"],"registeredThresholds":plan["registeredThresholds"],"adjacentCounts":plan["adjacentCounts"],"positions":plan["positions"],"items":plan["items"],"epProfile":plan["epProfile"],"crossArmor":plan["crossArmor"],"requiredProfession":plan["requiredProfession"],"baseLabel":case.get("label"),"sourceRequestFile":file,"candidateRank":rank,"cases":[],"failed":[]}
                row["researchOnly"]=plan["researchOnly"]
                row["researchPool"]=plan["researchPool"]
                row["acquisitionScope"]="research only: pinned native numeric records with acquisition observations; TW stats unverified" if plan["researchPool"] else "research only: original worn set pieces may be unadmitted; scatter controls admitted" if plan["researchOnly"] else "current-phase replacements; unchanged baseline items may be unverified"
                portfolios.setdefault((sid,scenario),[]).append((row,plan["cases"]))
        except (ValueError,KeyError,TypeError,OSError):
            diagnostic["planningErrors"]+=1
            continue
    for (sid,scenario),candidates in portfolios.items():
        diagnostic=planning[sid+":"+scenario]
        diagnostic["candidatePlans"]=len(candidates)
        for rank,(row,cases) in enumerate(select_set_trial_plans(candidates)):
            row["candidateRank"]=rank
            results.append(row);jobs.append((row,cases));diagnostic["plans"]+=1
            if row["researchOnly"]:diagnostic["researchPlans"]=diagnostic.get("researchPlans",0)+1
    start=time.monotonic()
    planned_cases=sum(len(cases) for _,cases in jobs)
    rejections=Counter()
    for diagnostic in planning.values():rejections.update(diagnostic["rejections"])
    print("Set trial rejection reasons:",json.dumps(dict(rejections),sort_keys=True),flush=True)
    print("Set trial planning:",json.dumps({"admittedItems":len(allowed_ids),"plans":len(jobs),"researchPlans":sum(row.get("researchOnly") is True for row,_ in jobs),"plannedCases":planned_cases,"requestsExamined":sum(x["requestsExamined"] for x in planning.values()),"planningErrors":sum(x["planningErrors"] for x in planning.values())}),flush=True)
    def save(finished=False,stop_reason=""):
        dest=site/"set-trials.json";temp=dest.with_suffix(".tmp")
        temp.write_text(json.dumps({"commit":mod.COMMIT,"release":mod.RELEASE,"catalogBuild":catalog["meta"].get("client_build"),"acquisitionAdmission":"tomb-acquisition-admitted/1","effectCoverageCommit":mod.COMMIT if coverage is not None else None,"scope":"同部位原生套裝控制比較；有上游EP時依可核對的部分面板權重挑選合法跨甲散件，否則接近物品等級（研究型候選允許合法跨甲）；替換件須通過當前階段取得初審，未變更基準裝備仍可能未驗證；每專精遭遇最多3套候選，不代表全目錄最佳散件或完整BiS。研究型備援僅保留原已穿著套裝件與取得初審散件比較，不列當前BiS。","finished":finished,"stopReason":stop_reason,"planning":list(planning.values()),"plannedCases":planned_cases,"successfulCases":sum(len(x["cases"]) for x in results),"failedCases":sum(len(x["failed"]) for x in results),"elapsedSeconds":round(time.monotonic()-start,1),"trials":results},ensure_ascii=False,allow_nan=False),encoding="utf-8");temp.replace(dest)
    save()
    def execute(row,count,request):
        try:
            import tempfile
            with tempfile.TemporaryDirectory() as tmp:
                path=Path(tmp)/"request.json";path.write_text(json.dumps(request),encoding="utf-8")
                raw=mod.invoke(cli,root,["sim","--infile",str(path)])
            metrics,duration,_=mod.direct_metrics(raw,row["spec"],allow_zero=count>0)
            if row["spec"] in mod.TANKS and not all(mod.finite(metrics.get(k)) for k in ("tps","dtps","death")):raise ValueError("Tank metrics missing")
            file=mod.write_request_file(site,row["spec"],request)
            gear=player(request)["equipment"]["items"]
            unverified=sorted({num(x.get("id")) for x in gear if x.get("id") and num(x.get("id")) not in allowed_ids})
            row["cases"].append({"pieces":count,"metrics":metrics,"duration":duration,"iterations":raw["iterationsDone"],"requestFile":file,"unverifiedItemIds":unverified,**set_trial_effect_coverage(gear,coverage,metadata)})
            print("Set trial:",row["spec"],row["scenario"],row["setName"],count,
                  json.dumps({"researchOnly":row["researchOnly"],"base":row["baseLabel"],"metrics":metrics,
                              "duration":duration,"iterations":raw["iterationsDone"],"unverifiedItems":len(unverified)},ensure_ascii=False,allow_nan=False),flush=True)
        except (OSError,ValueError,KeyError,TypeError,mod.subprocess.SubprocessError) as e:
            row["failed"].append({"pieces":count,"reason":mod.failure_kind(e)})
        save()
    # Pair 0 pieces with the first threshold so limited CI time produces
    # useful comparisons instead of many isolated controls. Then add higher
    # thresholds in rounds, prioritizing the same boss for each spec.
    for rank in range(3):
      for scenario in order:
        cohort=[(row,cases) for row,cases in jobs if row["scenario"]==scenario and row["candidateRank"]==rank]
        for row,cases in cohort:
            if time.monotonic()-start>660:save(False,"time_budget");return
            execute(row,*cases[0])
            if not row["cases"]:continue
            if len(cases)>1 and time.monotonic()-start<=660:execute(row,*cases[1])
        for step in range(2,max((len(row["thresholds"])+1 for row,_ in cohort),default=0)):
            for row,cases in cohort:
                if time.monotonic()-start>660:save(False,"time_budget");return
                if step<=len(row["thresholds"]) and any(c["pieces"]==0 for c in row["cases"]):execute(row,*cases[step])
      # Additional adjacent-count trials follow all three encounters for this rank.
      for scenario in order:
        for row,cases in jobs:
            if row["scenario"]!=scenario or row["candidateRank"]!=rank or not any(c["pieces"]==0 for c in row["cases"]):continue
            for count,request in cases[len(row["thresholds"])+1:]:
                if time.monotonic()-start>660:save(False,"time_budget");return
                execute(row,count,request)
    attempted=sum(len(x["cases"])+len(x["failed"]) for x in results)
    # A failed zero-piece control blocks later thresholds; those are not completed.
    save(attempted==planned_cases,"" if attempted==planned_cases else "blocked_controls")
    print("Set trial results:",json.dumps({"planned":planned_cases,"successful":sum(len(x["cases"]) for x in results),"failed":sum(len(x["failed"]) for x in results),"attempted":attempted}),flush=True)
if __name__=="__main__":run(*sys.argv[1:])
