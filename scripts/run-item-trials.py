"""Bounded, controlled single-slot armor/trinket and weapon trials, not optimized BiS."""
import copy, importlib.util, json, math, sys, tempfile, time
from pathlib import Path
loader=importlib.util.spec_from_file_location("set_trials",Path(__file__).with_name("run-set-trials.py"))
sets=importlib.util.module_from_spec(loader);loader.loader.exec_module(sets)
mod=sets.mod
SLOT_TYPES=[1,2,3,4,5,6,7,8,9,10,11,11,12,12]
# Keep the 13-minute total, but reserve more time for complete equipment
# comparisons instead of spending most of it on isolated slot research.
PHASE_SECONDS={"single":360,"combination":60,"theory":120,"budget":120,"direct":120}
PHASE_DEADLINES={name:sum(list(PHASE_SECONDS.values())[:i+1]) for i,name in enumerate(PHASE_SECONDS)}
# Spell-centric DPS only. No relaxation for weapon-skill-dependent melee,
# feral, hunters, tank shield mechanics, ranged weapons or relics.
CROSS_FAMILY_SPECS={"spec-15","spec-16","spec-19","spec-20","spec-21","spec-22","spec-23","spec-24","spec-25"}

# Pinned Forever CLASS_WEAPON_TYPES, CLASS_RANGED_WEAPON_TYPES and
# SPEC_CAN_DUAL_WIELD, using proto/common.proto numeric enumerations.
NATIVE_WEAPONS={
    "Warrior":({1,2,3,4,5,6,7,8,9},{1,4,6,8,9}),
    "Paladin":({1,4,5,6,7,9},{1,4,6,9}),
    "Hunter":({1,2,3,6,8,9},{1,6,8,9}),
    "Rogue":({1,2,3,4,5,9},set()),
    "Priest":({2,4,5,8},{8}),
    "Shaman":({1,2,3,4,5,7,8},{1,4,8}),
    "Mage":({2,5,8,9},{8}),
    "Warlock":({2,5,8,9},{8}),
    "Druid":({2,3,4,5,6,8},{4,6,8}),
}
NATIVE_RANGED={"Warrior":{1,2,3,4},"Paladin":{7},"Hunter":{1,2,3},"Rogue":{1,2,3,4},"Priest":{5},"Shaman":{8},"Mage":{5},"Warlock":{5},"Druid":{6}}

def native_weapon_slot(cls,a,pos,gear,index):
    """Independent native family and hand check, even if catalog flags lie."""
    if not isinstance(a,list) or len(a)<6 or any(type(v) is not int for v in a):return None
    kind,hand,weapon,_,ranged,_=a[:6]
    if pos==16:
        if kind!=14 or ranged not in NATIVE_RANGED.get(cls,set()):return None
        return "遠程" if ranged<=5 else "聖物"
    if pos not in (14,15) or kind!=13 or weapon not in NATIVE_WEAPONS[cls][0]:return None
    # Staves and polearms require two hands; dual wield requires the
    # spec capability, not just a generic one-hand item.
    if hand==4 and weapon not in NATIVE_WEAPONS[cls][1]:return None
    if weapon in (6,8) and hand!=4:return None
    if pos==14:
        if weapon in (5,7):return None
        if hand==4 and not gear[15].get("id"):return "雙手武器"
        if hand in (1,2):return "主手"
    if pos==15 and hand in (2,3):
        if weapon not in (5,7) and cls not in ("Warrior","Hunter","Rogue"):return None
        main=index.get(str(gear[14].get("id",0)))
        if isinstance(main,list) and len(main)>=3 and main[0]==13 and main[1] in (1,2) and main[2] not in (5,7):return "副手"
    return None

def controlled_weapon_swap_items(player,metadata):
    """Pinned engine supports one swap set. Preserve it, and never change its slots.
    Only weapon-slot swaps are admitted for armor trials; unknown shapes fail closed."""
    if not sets.batch.has_item_swap(player):return []
    if "item_swap" in player or "enable_item_swap" in player:return None
    swap=player.get("itemSwap")
    # Pinned character.go only enables the swap when EnableItemSwap is
    # true AND ItemSwap is non-nil. APL references alone do not equip items.
    # Preserve those references exactly; do not remove or rewrite actions.
    enabled=player.get("enableItemSwap",False)
    if type(enabled) is not bool:return None
    if not enabled and swap is None:return []
    if not isinstance(swap,dict) or set(swap)-{"items","prepullBonusStats"}:return None
    rows=swap.get("items",[])
    # The engine indexes repeated items by position; a shorter list is
    # trailing empty slots, not a compact list of arbitrary weapon IDs.
    if not isinstance(rows,list) or len(rows)>17 or any(not isinstance(x,dict) for x in rows):return None
    if not enabled and not any(x.get("id") or any(x.values()) for x in rows) and not swap.get("prepullBonusStats"):return []
    index=metadata.get("items",{})
    for pos,x in enumerate(rows):
        if not x.get("id"):
            if any(x.values()):return None
            continue
        if pos<14 or type(x["id"]) is not int or x["id"]<=0:return None
        a=index.get(str(x["id"]))
        if not isinstance(a,list) or len(a)<6 or a[0]!=(14 if pos==16 else 13):return None
    if not any(x.get("id") for x in rows):return None
    return [x for x in rows if x.get("id")]

def candidate_plans(request,sid,formal,research,metadata,limit=2,allow_set_loss=False,diagnostics=None,admitted_pair=False,ep=None,per_slot=2):
    """Keep all other equipment/APL fixed; optionally study removal of one worn set piece."""
    def note(key):
        if diagnostics is not None:diagnostics[key]=diagnostics.get(key,0)+1
    if not isinstance(metadata,dict):note("missing_metadata");return []
    p=sets.player(request)
    gear=p.get("equipment",{}).get("items",[])
    if len(gear)!=17 or any(not isinstance(x,dict) for x in gear):note("invalid_slot_count");return []
    swaps=controlled_weapon_swap_items(p,metadata)
    if swaps is None:note("unsupported_item_swap");return []
    if swaps:note("preserved_weapon_swap")
    elif sets.batch.has_item_swap(p):note("inactive_swap_reference_preserved")
    swap_ids={x["id"] for x in swaps}
    ids=[sets.num(x.get("id")) for x in gear if x.get("id")]
    if not sets.compatible_gear_ids(ids):note("duplicate_or_exclusive_baseline");return []
    index=metadata.get("items",{});setids=metadata.get("setIds",{});details=metadata.get("baselineItems",{})
    if any(str(i) not in index for i in ids):note("missing_baseline_item");return []
    cls=sets.CLASSES[int(sid.split("-")[1])-1]
    clsid=sets.CLASS_IDS[cls]
    def row(i,slot,baseline=False):
        a=index.get(str(i));d=details.get(str(i));setid=setids.get(str(i))
        if not isinstance(a,list) or len(a)<6 or any(type(v) is not int for v in a) or a[0]!=SLOT_TYPES[slot] or not 0<=a[3]<=sets.ARMOR[cls]+1 or not 0<=a[5]<=60 or a[6:] and clsid not in a[6:]:return None
        if not isinstance(d,list) or len(d)!=4 or not isinstance(d[3],str) or type(d[1]) is not int or d[1]<=0 or type(setid) is not int or setid<0:return None
        if setid or d[3]:
            if not (baseline and allow_set_loss and setid>0 and d[3].strip()):return None
        return d
    weights=ep.get("catalogWeights",{}) if isinstance(ep,dict) else {}
    plans=[]
    for pos,slot in enumerate(sets.SLOTS):
        old=sets.num(gear[pos].get("id"))
        base=row(old,pos,baseline=True)
        if not base:
            if old:note("set_or_unverified_baseline_slot")
            continue
        set_loss=bool(setids.get(str(old)))
        blocked=(set(ids)-{old})|swap_ids
        pool=[]
        for tier,items in enumerate((formal,[] if admitted_pair else research)):
            for x in items:
                i=sets.num(x.get("id"))
                if i<=0 or (i==old and not admitted_pair) or i in blocked or sets.quest_choice_conflict(i,blocked) or sid not in x.get("allowedSpecs",[]) or not sets.slot_matches(x,slot) or not sets.eligible(x,cls,allow_reputation=tier==0 and x.get("nativeResearchOnly") is not True):continue
                if (x.get("nativeResearchOnly") is True)!=bool(tier):continue
                d=row(i,pos)
                if not d:continue
                if tier and x.get("nativeResearchOnly") is not True:continue
                # No guessed EP: closest ilvl, then highest quality, deterministic ID.
                key=(tier,abs(d[1]-base[1]),-sets.num(x.get("quality")),i)
                pool.append((key,x,d))
        if not pool:note("no_eligible_same_slot_scatter");continue
        control_id=old;control_detail=base
        if admitted_pair:
            # Compare two acquisition-admitted alternatives, using original
            # gear only as a positional reference.
            ranked=sorted(pool,key=lambda a:a[0])
            _,first,control_detail=ranked[0];control_id=sets.num(first["id"])
            remaining=[v for v in ranked if sets.num(v[1]["id"])!=control_id]
            if not remaining:continue
            # Use matched partial EP to sample a promising formal challenger.
            # No EP comparison with estimated/research items, no simulated win claim.
            chosen=sorted(remaining,key=lambda v:(-sets.ep_score(v[1],weights),-v[2][1],v[0][2],v[0][3]))[:max(1,per_slot-1)]
        else:
            chosen=[min(pool,key=lambda a:a[0])]
        sampled=sorted({control_id,*[sets.num(x["id"]) for _,x,_ in chosen]})
        for rank,(key,x,d) in enumerate(chosen):
            i=sets.num(x["id"])
            control=copy.deepcopy(request);variant=copy.deepcopy(request)
            sets.player(control)["equipment"]["items"][pos]={"id":control_id}
            sets.player(variant)["equipment"]["items"][pos]={"id":i}
            record={"spec":sid,"slot":slot,"position":pos,"baseId":control_id,"baseName":control_detail[0],"itemId":i,"itemName":d[0],"researchCandidate":bool(key[0]),"baseIlvl":control_detail[1],"itemIlvl":d[1],"setLoss":set_loss and not admitted_pair,"removedSet":base[3] if set_loss and not admitted_pair else None,"removedSetId":setids.get(str(old)) if set_loss and not admitted_pair else None,"preservedWeaponSwap":bool(swaps),"inactiveSwapReference":not swaps and sets.batch.has_item_swap(p),"swapItemIds":sorted(swap_ids),"admittedPair":admitted_pair,"referenceItemId":old if admitted_pair else None}
            if admitted_pair and weights:
                record["candidateEP"]={"label":ep.get("label"),"variant":ep.get("variant"),"control":sets.ep_score(first,weights),"challenger":sets.ep_score(x,weights),"partial":True}
            # Include trinkets early because their effects are not captured by panel stats.
            if admitted_pair and len(sampled)>2:record["sampledIds"]=sampled
            plans.append(((rank,set_loss,key[0],0 if slot=="Trinket" else 1,key[1],pos),record,control,variant))
    return [(r,a,b) for _,r,a,b in sorted(plans,key=lambda x:x[0])[:limit]]

def weapon_plans(request,sid,formal,metadata,limit=3,research=(),per_slot=1,admitted_pair=False,cross_family=False):
    """Keep weapon family, hand configuration, rotation and all other slots fixed."""
    if not isinstance(metadata,dict):return []
    p=sets.player(request);gear=p.get("equipment",{}).get("items",[])
    if len(gear)!=17 or any(not isinstance(x,dict) for x in gear):return []
    # Only compare a fixed weapon loadout. Inactive APL references do
    # not enable swapping in the pinned engine and remain untouched.
    if controlled_weapon_swap_items(p,metadata)!=[]:return []
    ids=[sets.num(x.get("id")) for x in gear if x.get("id")]
    if not sets.compatible_gear_ids(ids):return []
    index=metadata.get("items",{});setids=metadata.get("setIds",{});details=metadata.get("baselineItems",{})
    if any(str(i) not in index for i in ids):return []
    cls=sets.CLASSES[int(sid.split("-")[1])-1];clsid=sets.CLASS_IDS[cls]
    def data(i):
        a=index.get(str(i));d=details.get(str(i))
        if not isinstance(a,list) or len(a)<6 or any(type(v) is not int for v in a) or a[5]<0 or a[5]>60 or a[6:] and clsid not in a[6:]:return None
        if setids.get(str(i))!=0 or not isinstance(d,list) or len(d)!=4 or d[3] or type(d[1]) is not int or d[1]<=0:return None
        return a,d
    def position(a,pos):
        return native_weapon_slot(cls,a,pos,gear,index)
    plans=[]
    for pos in (14,15,16):
        old=sets.num(gear[pos].get("id"));base=data(old)
        if not base:continue
        a,d=base;label=position(a,pos)
        if label is None:continue
        blocked=set(ids)-{old};pool=[]
        for research_pool,items in ((False,formal),(True,[] if admitted_pair else research)):
            for x in items:
                tier=x.get("nativeResearchOnly") is True
                if tier!=research_pool:continue
                i=sets.num(x.get("id"))
                # Formal items already passed current-phase Alliance acquisition.
                # Reputation is a source gate, not a combat stat or equip skill.
                # Keep unverified research reputation, profession and skill barred.
                if i<=0 or (i==old and not admitted_pair) or i in blocked or sets.quest_choice_conflict(i,blocked) or x.get("item_class") not in ("Weapon","Armor") or sets.num(x.get("estimated")) or (tier and x.get("required_reputation")) or x.get("required_skill") or x.get("required_profession") or sid not in x.get("allowedSpecs",[]) or label not in x.get("allowedWeaponPositions",{}).get(sid,[]):continue
                new=data(i)
                if not new:continue
                b,e=new
                # Same family (including dagger vs sword), legal hand, and same ranged type.
                if position(b,pos)!=label:continue
                same_family=(a[0],a[2],a[4])==(b[0],b[2],b[4])
                caster_main_change=cross_family and sid in CROSS_FAMILY_SPECS and pos==14 and a[0]==b[0]==13 and a[2] in (1,2,3,4,6,8,9) and b[2] in (1,2,3,4,6,8,9)
                if not same_family and not caster_main_change:continue
                # Client catalog classifies shields, held items and relics as Armor;
                # native types remain Weapon/Ranged. Require agreement on both.
                auxiliary=b[0]==13 and b[2] in (5,7) or b[0]==14 and b[4] in (6,7,8,9)
                if auxiliary:
                    expected="Shield" if b[2]==7 else "Held In Off-hand" if b[2]==5 else "Relic"
                    if x.get("slot")!=expected:continue
                elif x.get("item_class")!="Weapon":continue
                special=bool(x.get("pinnedProcRate")) or bool(x.get("effects")) and str(x.get("effects")).strip().lower() not in ("","none","0","[]","{}")
                key=(tier,not special,abs(e[1]-d[1]),-sets.num(x.get("quality")),i)
                pool.append((key,x,e))
        if not pool:continue
        # First choice keeps the original admitted/special/nearest-level priority.
        # Alternate seeks a different effect category or a higher item level;
        # research candidates remain explicitly marked, never promoted to BiS.
        first=min(pool,key=lambda v:v[0])
        unique={sets.num(first[1]["id"])}
        chosen=[first]
        while len(chosen)<per_slot:
            remaining=[v for v in pool if sets.num(v[1]["id"]) not in unique]
            if not remaining:break
            # Prefer an effect-category contrast, then formal acquisition and
            # highest level. This is sampling, not a performance prediction.
            # For admitted spell-caster trials, sample another weapon family
            # as well as effects; still fix the original hand configuration.
            other=min(remaining,key=lambda v:(cross_family and sid in CROSS_FAMILY_SPECS and pos==14 and index[str(v[0][4])][2]==index[str(first[0][4])][2],v[0][1]==first[0][1],v[0][0],-v[2][1],v[0][3],v[0][4]))
            chosen.append(other);unique.add(sets.num(other[1]["id"]))
        control_id=old;control_detail=d
        if admitted_pair:
            # Same weapon family/hand, both alternatives admitted. Do not
            # let an unverified original weapon determine the local winner.
            control_id=sets.num(first[1]["id"]);control_detail=first[2]
            chosen=chosen[1:]
        for rank,(key,x,e) in enumerate(chosen):
            i=sets.num(x["id"])
            control=copy.deepcopy(request);variant=copy.deepcopy(request)
            sets.player(control)["equipment"]["items"][pos]={"id":control_id}
            sets.player(variant)["equipment"]["items"][pos]={"id":i}
            row={"spec":sid,"slot":label,"position":pos,"baseId":control_id,"baseName":control_detail[0],"itemId":i,"itemName":e[0],"researchCandidate":key[0],"baseIlvl":control_detail[1],"itemIlvl":e[1],"weaponTrial":True,"specialCandidate":not key[1],"candidateIndex":rank+1,"admittedPair":admitted_pair,"referenceItemId":old if admitted_pair else None,"specialControl":not first[0][1] if admitted_pair else None,"inactiveSwapReference":sets.batch.has_item_swap(p),"crossFamily":index[str(control_id)][2]!=index[str(i)][2],"changedReferenceFamily":index[str(control_id)][2]!=a[2] or index[str(i)][2]!=a[2]}
            if admitted_pair and len(chosen)>1:row["sampledIds"]=sorted({control_id,*[sets.num(v[1]["id"]) for v in chosen]})
            plans.append((rank,pos,row,control,variant))
    # Give each occupied weapon position its first trial before any second.
    return [(row,a,b) for _,_,row,a,b in sorted(plans,key=lambda v:v[:2])[:limit]]

def caster_layout_plan(request,sid,formal,metadata,ep=None):
    """Compare legal fixed two-hand vs main+stat offhand, never a local slot winner."""
    if sid not in CROSS_FAMILY_SPECS or not isinstance(metadata,dict):return None
    p=sets.player(request);gear=p.get("equipment",{}).get("items",[])
    if len(gear)!=17 or any(not isinstance(x,dict) for x in gear) or controlled_weapon_swap_items(p,metadata)!=[]:return None
    cls=sets.CLASSES[int(sid.split("-")[1])-1];clsid=sets.CLASS_IDS[cls]
    index=metadata.get("items",{});details=metadata.get("baselineItems",{});setids=metadata.get("setIds",{})
    blocked=[x["id"] for pos,x in enumerate(gear) if pos not in (14,15) and x.get("id")]
    if not sets.compatible_gear_ids(blocked):return None
    # Do not change a worn set threshold in this layout-only experiment.
    for old in gear[14:16]:
        if old.get("id") and setids.get(str(old["id"]))!=0:return None
    pools={"雙手武器":[],"主手":[],"副手":[]}
    weights=ep.get("catalogWeights",{}) if isinstance(ep,dict) else {}
    for x in formal:
        i=sets.num(x.get("id"));a=index.get(str(i));detail=details.get(str(i))
        if i<=0 or i in blocked or sets.quest_choice_conflict(i,blocked) or x.get("nativeResearchOnly") is True or sets.num(x.get("estimated")) or x.get("required_skill") or x.get("required_profession") or sid not in x.get("allowedSpecs",[]):continue
        if not isinstance(a,list) or len(a)<6 or any(type(v) is not int for v in a) or not 0<=a[5]<=60 or a[6:] and clsid not in a[6:] or setids.get(str(i))!=0 or not isinstance(detail,list) or len(detail)!=4 or detail[3] or type(detail[1]) is not int or detail[1]<=0:continue
        if a[0]!=13:continue
        if a[2] in (5,7):
            if a[1] not in (2,3) or x.get("slot")!=("Shield" if a[2]==7 else "Held In Off-hand") or x.get("item_class") not in ("Armor","Weapon"):continue
            label="副手"
        elif x.get("item_class")=="Weapon" and a[1] in (1,2,4):
            label="雙手武器" if a[1]==4 else "主手"
        else:continue
        if label not in x.get("allowedWeaponPositions",{}).get(sid,[]):continue
        # Only the pinned family and hand check may establish legality.
        test=copy.deepcopy(gear);test[14]={"id":i};test[15]={}
        if label=="副手":
            if a[2] not in NATIVE_WEAPONS[cls][0]:continue
        elif native_weapon_slot(cls,a,14,test,index)!=label:continue
        pools[label].append(((-sets.ep_score(x,weights),-detail[1],i),i,detail[0]))
    if any(not v for v in pools.values()):return None
    two=min(pools["雙手武器"])
    pair=None
    for main in sorted(pools["主手"]):
        for off in sorted(pools["副手"]):
            ids=blocked+[main[1],off[1]]
            if not sets.compatible_gear_ids(ids):continue
            test=copy.deepcopy(gear);test[14]={"id":main[1]};test[15]={"id":off[1]}
            if native_weapon_slot(cls,index[str(off[1])],15,test,index)!="副手":continue
            pair=(main,off);break
        if pair:break
    if not pair:return None
    main,off=pair
    a,b=copy.deepcopy(request),copy.deepcopy(request)
    ga=sets.player(a)["equipment"]["items"];gb=sets.player(b)["equipment"]["items"]
    ga[14]={"id":two[1]};ga[15]={}
    gb[14]={"id":main[1]};gb[15]={"id":off[1]}
    if not sets.compatible_gear_ids(blocked+[two[1]]):return None
    row={"spec":sid,"slot":"主副手配置","position":14,"baseId":two[1],"baseName":two[2],"itemId":main[1],"itemName":main[2],"offhandId":off[1],"offhandName":off[2],"weaponTrial":True,"layoutTrial":True,"researchCandidate":False,"admittedPair":False,"specialCandidate":False,"inactiveSwapReference":sets.batch.has_item_swap(p)}
    return row,a,b

def pair_effect_complete(job,coverage,metadata):
    """Predict known effect coverage on both exact request arms."""
    if coverage is None:return False
    for req in job[1:]:
        player=sets.player(req)
        swaps=controlled_weapon_swap_items(player,metadata)
        if swaps is None or swaps:return False
        effect=sets.set_trial_effect_coverage(player["equipment"]["items"],coverage,metadata)
        if any(effect.get(k)!=[] for k in ("missingEffectItemIds","missingEffectEnchantIds","missingSetThresholds")):return False
    return True

def shared_pair_portfolio(portfolios,coverage=None,metadata=None):
    """Choose one original request for admitted armor/weapon pairs.

    Maximize distinct positions, not duplicate trials of the same slot.
    Prefer both families when coverage ties; then more sampled comparisons.
    The stable file order is only a deterministic tie-break, not a DPS claim.
    """
    def rank(entry):
        file,armor,weapons=entry
        positions={job[0]["position"] for job in armor+weapons}
        complete={job[0]["position"] for job in armor+weapons if pair_effect_complete(job,coverage,metadata)}
        return (-len(complete),-len(positions),-int(bool(armor) and bool(weapons)),
                -len(armor)-len(weapons),file)
    eligible=[entry for entry in portfolios if entry[1] or entry[2]]
    return min(eligible,key=rank) if eligible else (None,[],[])

def round_robin_jobs(jobs):
    """Preserve each spec's interleaved ordering without silently truncating."""
    groups={}
    for job in jobs:groups.setdefault(job[0]["spec"],[]).append(job)
    return [group[i] for i in range(max(map(len,groups.values()),default=0)) for group in groups.values() if i<len(group)]

def control_cache_key(req,sid):
    # Exact request identity, including rotation, swap, encounter and seed.
    return sid,json.dumps(req,sort_keys=True,separators=(",",":"),allow_nan=False)

def cached_measure(cache, measure, req, sid, variant):
    """Reuse exact completed native requests across both arms and all phases.
    A zero-primary variant is valid research but never a valid control.
    Cache only successes, with independent copies for the published rows.
    """
    key=control_cache_key(req,sid)
    if key in cache:
        result=cache[key]
        metric="hps" if sid in mod.HEALERS else "tps" if sid in mod.TANKS else "dps"
        if not variant and result["metrics"][metric]<=0:
            raise ValueError("Missing valid role metric: "+metric+"; baseline must be positive")
        return copy.deepcopy(result),True
    result=measure(req,sid,variant)
    cache[key]=copy.deepcopy(result)
    return result,False

def measured_winner(row,critical=1.96):
    """Only select a local winner beyond conservative sampling uncertainty."""
    if row.get("error") or row.get("admittedPair") is not True:return None
    a,b=row.get("control",{}),row.get("variant",{})
    # A statistically significant result is not a trustworthy local winner
    # when either arm omits an item, enchant or active set effect. Unknown
    # coverage (including swap-dependent set thresholds) also fails closed.
    # Keep raw comparisons visible as research, but do not promote them to
    # combined trials or positional gear drafts.
    coverage_keys=("missingEffectItemIds","missingEffectEnchantIds","missingSetThresholds")
    if any(not isinstance(arm,dict) or any(arm.get(k)!=[] for k in coverage_keys) for arm in (a,b)):return None
    metric="tps" if row["spec"] in mod.TANKS else "dps"
    n=a.get("iterations");x=a.get("metrics",{});y=b.get("metrics",{})
    if type(n) is not int or n<30 or n!=b.get("iterations"):return None
    if not all(mod.finite(z) and abs(z-180)<=1e-6 for z in (a.get("duration"),b.get("duration"))):return None
    values=[x.get(metric),y.get(metric),x.get(metric+"Stdev"),y.get(metric+"Stdev")]
    if not all(mod.finite(z) and z>=0 for z in values):return None
    if not mod.finite(critical) or critical<1.96:return None
    delta=values[1]-values[0];bound=critical*(values[2]+values[3])/math.sqrt(n)
    if abs(delta)<=max(1e-8,bound):return None
    win,lose=(y,x) if delta>0 else (x,y)
    if metric=="tps":
        if not all(mod.finite(z.get(k)) and z[k]>=0 and (k!="death" or z[k]<=1) for z in (win,lose) for k in ("dtps","death")):return None
        if any(win[k]>lose[k]+1e-8 for k in ("dtps","death")):return None
    return (row["itemId"],row["baseId"]) if delta>0 else (row["baseId"],row["itemId"])

def resolved_pair_rows(rows, allowed=None):
    """Resolve directly measured candidates within the requested admission pool.

    A budget subset may reuse eligible measured arms from a theory sample,
    even when its original common control was theory-only. Never infer a win
    across different controls or promote an unmeasured eligible arm.
    """
    singles=[];groups={}
    for row in rows:
        if row.get("admittedPair") is not True:continue
        if "sampledIds" not in row:
            if allowed is None or all(row.get(k) in allowed for k in ("baseId","itemId")):singles.append(row)
            continue
        key=(row.get("spec"),row.get("sourceRequestFile"),row.get("position"),row.get("referenceItemId"))
        groups.setdefault(key,[]).append(row)
    for (_,_,_,old),group in groups.items():
        first=group[0];expected=first.get("sampledIds");base=first.get("baseId")
        if not isinstance(expected,list) or len(expected)<3 or any(type(i) is not int or i<=0 for i in expected) or len(set(expected))!=len(expected) or base not in expected:continue
        if any(r.get("sampledIds")!=expected or r.get("baseId")!=base or r.get("itemId") not in expected or r.get("itemId")==base for r in group):continue
        eligible=[i for i in expected if allowed is None or i in allowed]
        if len(eligible)<2:continue
        relevant=[r for r in group if r.get("itemId") in eligible]
        if not relevant:continue
        first=relevant[0]
        if any(r.get("error") or r.get("control")!=first.get("control") for r in relevant):continue
        if not isinstance(first.get("control"),dict):continue
        arms={base:first["control"]} if base in eligible else {}
        valid=True
        for r in relevant:
            i=r["itemId"]
            if i in arms and arms[i]!=r.get("variant"):valid=False;break
            arms[i]=r.get("variant")
        if not valid or set(arms)!=set(eligible) or any(not isinstance(a,dict) for a in arms.values()):continue
        def duel(a,b):
            return {**first,"baseId":a,"itemId":b,"control":arms[a],"variant":arms[b]}
        winners=[i for i in eligible if all(measured_winner(duel(j,i))==(i,j) for j in eligible if j!=i)]
        if len(winners)!=1:continue
        winner=winners[0]
        loser=old if old in arms and old!=winner else next(i for i in eligible if i!=winner)
        singles.append({**duel(loser,winner),"sampleResolved":True,"resolvedEligibleIds":eligible})
    return singles


def accessory_pair_plans(request,sid,formal,metadata,ep=None):
    """Compare two complete admitted accessory layouts, not summed slot deltas."""
    p=sets.player(request);gear=p.get("equipment",{}).get("items",[])
    if len(gear)!=17 or any(not isinstance(x,dict) for x in gear):return []
    swaps=controlled_weapon_swap_items(p,metadata)
    if swaps is None:return []
    index=metadata.get("items",{});details=metadata.get("baselineItems",{});setids=metadata.get("setIds",{})
    cls=sets.CLASSES[int(sid.split("-")[1])-1];clsid=sets.CLASS_IDS[cls]
    weights=ep.get("catalogWeights",{}) if isinstance(ep,dict) else {}
    plans=[]
    for pos,slot in ((10,"Finger"),(12,"Trinket")):
        old=[gear[j].get("id",0) for j in (pos,pos+1)]
        if any(type(i) is not int or i<=0 or setids.get(str(i))!=0 for i in old):continue
        baseline=[details.get(str(i)) for i in old]
        if any(not isinstance(x,list) or len(x)!=4 or type(x[1]) is not int or x[1]<=0 for x in baseline):continue
        blocked=[x["id"] for j,x in enumerate(gear) if j not in (pos,pos+1) and x.get("id")]
        if not sets.compatible_gear_ids(blocked):continue
        swap_ids={x["id"] for x in swaps}
        pool={}
        for x in formal:
            i=sets.num(x.get("id"));a=index.get(str(i));detail=details.get(str(i))
            if i<=0 or i in blocked or i in swap_ids or sets.quest_choice_conflict(i,set(blocked)|swap_ids) or x.get("nativeResearchOnly") is True or sid not in x.get("allowedSpecs",[]) or not sets.slot_matches(x,slot) or not sets.eligible(x,cls,allow_reputation=True):continue
            if not isinstance(a,list) or len(a)<6 or any(type(v) is not int for v in a) or a[0]!=SLOT_TYPES[pos] or a[3]!=0 or not 0<=a[5]<=60 or a[6:] and clsid not in a[6:] or setids.get(str(i))!=0 or not isinstance(detail,list) or len(detail)!=4 or detail[3] or type(detail[1]) is not int or detail[1]<=0:continue
            pool[i]=(detail[1],sets.ep_score(x,weights),bool(x.get("pinnedProcRate") or x.get("effects")),detail[0])
        # Bound the research sample; the source pool is not an exhaustive optimum.
        near=sorted(pool,key=lambda i:(min(abs(pool[i][0]-x[1]) for x in baseline),i))[:8]
        promising=sorted(pool,key=lambda i:(-pool[i][1],-pool[i][0],i))[:8]
        special=sorted(pool,key=lambda i:(not pool[i][2],-pool[i][0],i))[:4]
        ids=sorted(set(near+promising+special))
        pairs=[(i,j) for n,i in enumerate(ids) for j in ids[n+1:] if sets.compatible_gear_ids(blocked+[i,j])]
        if not pairs:continue
        def distance(pair):
            return min(sum(abs(pool[i][0]-x[1]) for i,x in zip(order,baseline)) for order in (pair,pair[::-1]))
        reference_only=len(pairs)==1
        if reference_only:
            # A unique admitted layout is worth measuring against the original,
            # but this is not a competition between two admitted layouts.
            control=tuple(old);variant=pairs[0]
            if set(control)==set(variant) or not sets.compatible_gear_ids(blocked+list(control)) or any(i in swap_ids or sets.quest_choice_conflict(i,swap_ids) for i in control):continue
        else:
            control=min(pairs,key=lambda v:(distance(v),v))
            variant=min((v for v in pairs if v!=control),key=lambda v:(-sum(pool[i][1] for i in v),-sum(pool[i][2] for i in v),-sum(pool[i][0] for i in v),v))
        # Keep shared items in the same physical position when possible.
        if sum(i==j for i,j in zip(control,variant[::-1]))>sum(i==j for i,j in zip(control,variant)):variant=variant[::-1]
        a,b=copy.deepcopy(request),copy.deepcopy(request)
        ga=sets.player(a)["equipment"]["items"];gb=sets.player(b)["equipment"]["items"]
        changes=[]
        for j,(i,k) in enumerate(zip(control,variant),pos):
            ga[j]={"id":i};gb[j]={"id":k}
            changes.append({"position":j,"slot":slot,"controlId":i,"variantId":k})
        plans.append(({"spec":sid,"scenario":"guild-boss","changes":changes,"researchOnly":True,"accessoryPair":slot,"sampledPairCount":len(pairs),"accessoryReferenceOnly":reference_only},a,b))
    return plans

def combination_plans(rows,requests,allowed,metadata):
    """Combine only distinct-slot winners from the exact same original request.
    Re-simulate all winners versus all losers; never sum single-item deltas."""
    groups={}
    for row in resolved_pair_rows(rows):
        result=measured_winner(row)
        file=row.get("sourceRequestFile")
        if not result or file not in requests or not all(i in allowed for i in result):continue
        groups.setdefault((row["spec"],file),[]).append((row,result))
    plans={}
    for (sid,file),choices in groups.items():
        original=requests[file]
        swaps=controlled_weapon_swap_items(sets.player(original),metadata)
        if swaps is None:continue
        a=copy.deepcopy(original);b=copy.deepcopy(original)
        ga=sets.player(a)["equipment"]["items"];gb=sets.player(b)["equipment"]["items"]
        # The same position can have several successful pair trials. Do
        # not let input order choose a winner OR a different control item.
        # Deduplicate identical directed pairs; skip contested positions
        # until a common, controlled comparison resolves the alternatives.
        by_position={}
        for row,pair in choices:
            pos=row.get("position")
            if type(pos) is not int or not 0<=pos<17 or ga[pos].get("id")!=row.get("referenceItemId"):continue
            by_position.setdefault(pos,{}).setdefault(pair,row)
        used=set();changes=[]
        for pos,pairs in sorted(by_position.items()):
            if len(pairs)!=1:continue
            (win,lose),row=next(iter(pairs.items()))
            # Pair planners already checked hand, family, class, and acquisition.
            # Re-check cross-slot duplicate/exclusive conflicts on both arms.
            olda,oldb=ga[pos],gb[pos]
            ga[pos]={"id":lose};gb[pos]={"id":win}
            def valid(gear):
                ids=[x["id"] for x in gear if x.get("id")]
                if not sets.compatible_gear_ids(ids):return False
                return not any(x["id"] in {z["id"] for z in swaps} or sets.quest_choice_conflict(x["id"],{z["id"] for z in swaps}) for x in (gear[pos],))
            if not valid(ga) or not valid(gb):ga[pos],gb[pos]=olda,oldb;continue
            used.add(pos);changes.append({"position":pos,"slot":row["slot"],"controlId":lose,"variantId":win})
        if len(changes)<2:continue
        rec={"spec":sid,"scenario":"guild-boss","sourceRequestFile":file,"baseLabel":choices[0][0].get("baseLabel"),"changes":changes,"researchOnly":True}
        if sid not in plans or len(changes)>len(plans[sid][0]["changes"]):plans[sid]=(rec,a,b)
    return list(plans.values())

def measured_set_layout(row,sid,metadata):
    """Resolve the exact measured threshold portfolio, never sum item gains."""
    if sid in mod.HEALERS or row.get("spec")!=sid or row.get("scenario")!="guild-boss" or row.get("researchOnly") is not False or row.get("researchPool") is not False or row.get("requiredProfession"):return None
    ident=row.get("setId");items=row.get("items");thresholds=row.get("thresholds");cases=row.get("cases")
    if type(ident) is not int or ident<=0 or not isinstance(items,list) or not items or not isinstance(thresholds,list) or not thresholds or not isinstance(cases,list):return None
    if any(not isinstance(x,dict) or type(x.get("position")) is not int or not 0<=x["position"]<10 or any(type(x.get(k)) is not int or x[k]<=0 for k in ("setId","scatterId")) for x in items):return None
    positions=[x["position"] for x in items]
    if len(set(positions))!=len(positions) or row.get("positions")!=positions:return None
    setids=metadata.get("setIds",{})
    if any(setids.get(str(x["setId"]))!=ident or setids.get(str(x["scatterId"]))!=0 for x in items):return None
    adjacent=row.get("adjacentCounts",[])
    if not isinstance(adjacent,list):return None
    expected=[0,*thresholds,*adjacent]
    if len(set(expected))!=len(expected) or any(type(n) is not int or not 0<=n<=len(items) for n in expected):return None
    arms={}
    for c in cases:
        if not isinstance(c,dict) or type(c.get("pieces")) is not int or c["pieces"] not in expected or c["pieces"] in arms:return None
        arms[c["pieces"]]=c
    if set(arms)!=set(expected):return None
    layouts={n:tuple((x["position"],x["setId"] if j<n else x["scatterId"]) for j,x in enumerate(items)) for n in expected}
    winners=[n for n in expected if all(measured_winner({"spec":sid,"admittedPair":True,"baseId":a,"itemId":n,"control":arms[a],"variant":arms[n]})==(n,a) for a in expected if a!=n)]
    if len(winners)!=1:return None
    n=winners[0]
    return {"setId":ident,"pieces":n,"positions":positions,"winner":layouts[n],"layouts":list(layouts.values())}

def measured_weapon_layout(row,sid):
    if sid not in CROSS_FAMILY_SPECS or row.get("spec")!=sid or row.get("layoutTrial") is not True or row.get("weaponTrial") is not True or row.get("researchCandidate") is not False or row.get("position")!=14:return None
    ids=[row.get(k) for k in ("baseId","itemId","offhandId")]
    if any(type(i) is not int or i<=0 for i in ids) or len(set(ids))!=3:return None
    verdict=measured_winner({**row,"admittedPair":True})
    if verdict is None:return None
    a=(ids[0],0);b=(ids[1],ids[2])
    return (b,a) if verdict[0]==ids[1] else (a,b)

def measured_accessory_layout(row,sid,pos):
    """Return the winning ordered pair, only for matched admitted-layout trials."""
    slot="Finger" if pos==10 else "Trinket" if pos==12 else None
    if not slot or row.get("spec")!=sid or row.get("accessoryPair")!=slot or row.get("accessoryReferenceOnly") is not False or row.get("error"):return None
    changes=row.get("changes")
    if not isinstance(changes,list) or len(changes)!=2 or any(not isinstance(c,dict) for c in changes):return None
    if [c.get("position") for c in changes]!=[pos,pos+1] or any(c.get("slot")!=slot for c in changes):return None
    a=tuple(c.get("controlId") for c in changes);b=tuple(c.get("variantId") for c in changes)
    if any(type(i) is not int or i<=0 for i in a+b) or len(set(a))!=2 or len(set(b))!=2 or set(a)==set(b):return None
    # Reuse identical effect coverage, uncertainty and tank survival gates.
    verdict=measured_winner({**row,"admittedPair":True,"baseId":1,"itemId":2})
    if verdict is None:return None
    return (b,a) if verdict[0]==2 else (a,b)

def admitted_seed(request,sid,formal,metadata,trial_rows=(),research=(),ep=None,pair_allowed=None,accessory_rows=(),set_rows=()):
    """A positional draft, not a simulated optimum. Keep unresolved slots visible."""
    req=copy.deepcopy(request);p=sets.player(req);gear=p.get("equipment",{}).get("items",[])
    if len(gear)!=17 or any(not isinstance(x,dict) for x in gear):return None
    original=[x.get("id",0) for x in gear]
    if any(type(i) is not int or i<0 for i in original) or not sets.compatible_gear_ids([i for i in original if i]):return None
    swaps=controlled_weapon_swap_items(p,metadata)
    if swaps is None:return None
    index=metadata.get("items",{});details=metadata.get("baselineItems",{})
    formal_by_id={sets.num(x.get("id")):x for x in formal if sid in x.get("allowedSpecs",[]) and x.get("nativeResearchOnly") is not True}
    cls=sets.CLASSES[int(sid.split("-")[1])-1];clsid=sets.CLASS_IDS[cls]
    def label(pos,i):
        if pos<14:return sets.SLOTS[pos]
        if pos==16:return "聖物" if index.get(str(i),[0,0,0,0,0])[4:5] in ([6],[7],[8],[9]) else "遠程"
        if pos==15:return "副手"
        a=index.get(str(i),[])
        return "雙手武器" if len(a)>1 and a[1]==4 else "主手"
    def admitted(pos,i,layout=None):
        x=formal_by_id.get(i);a=index.get(str(i))
        if not x or sets.num(x.get("estimated")) or x.get("required_skill") or x.get("required_profession") or not isinstance(a,list) or len(a)<6 or any(type(v) is not int for v in a) or not 0<=a[5]<=60 or (a[6:] and clsid not in a[6:]):return False
        if pos<14:return a[0]==SLOT_TYPES[pos] and 0<=a[3]<=sets.ARMOR[cls]+1 and sets.slot_matches(x,sets.SLOTS[pos]) and sets.eligible(x,cls,allow_reputation=True)
        native_label=native_weapon_slot(cls,a,pos,gear if layout is None else layout,index)
        return native_label is not None and native_label in x.get("allowedWeaponPositions",{}).get(sid,[])
    protected_set=None
    def compatible(pos,i):
        if protected_set is not None and (metadata.get("setIds",{}).get(str(i))==protected_set or metadata.get("setIds",{}).get(str(gear[pos].get("id",0)))==protected_set):return False
        other={x["id"] for j,x in enumerate(gear) if j!=pos and x.get("id")}|{x["id"] for x in swaps}
        return admitted(pos,i) and i not in other and not sets.quest_choice_conflict(i,other)
    weights=ep.get("catalogWeights",{}) if isinstance(ep,dict) else {}
    def armor_draft_options(pos,old):
        # Unlike a single-scatter trial, a positional draft may contain set
        # pieces. Their thresholds are checked in the subsequent full sim.
        base=details.get(str(old))
        if not isinstance(base,list) or len(base)!=4 or type(base[1]) is not int:return []
        options=[]
        for i,x in formal_by_id.items():
            if i==old or not compatible(pos,i) or not sets.eligible(x,cls,allow_reputation=True):continue
            d=details.get(str(i));setid=metadata.get("setIds",{}).get(str(i))
            if not isinstance(d,list) or len(d)!=4 or type(d[1]) is not int or d[1]<=0 or not isinstance(d[3],str) or type(setid) is not int or setid<0 or bool(setid)!=bool(d[3].strip()):continue
            # Coverage draft only; item level is not a DPS prediction.
            options.append((-sets.ep_score(x,weights),abs(d[1]-base[1]),-sets.num(x.get("quality")),i))
        return [i for _,_,_,i in sorted(options)]
    statuses={};reasons={};weapon_layout=None;set_layout=None;normalized_positions=set()
    # Select one unambiguous measured set portfolio before single-slot choices.
    # Keep its exact count and all tested positions fixed for the full sim.
    if not swaps:
        candidates=[]
        for row in set_rows:
            selected=measured_set_layout(row,sid,metadata)
            if not selected:continue
            ident=selected["setId"];positions=selected["positions"]
            outside=[x["id"] for j,x in enumerate(gear) if j not in positions and x.get("id")]
            if any(metadata.get("setIds",{}).get(str(i))==ident for i in outside):continue
            if any(not all(admitted(j,i) for j,i in layout) or not sets.compatible_gear_ids(outside+[i for j,i in layout]) for layout in selected["layouts"]):continue
            old=tuple((j,original[j]) for j in positions)
            if not all(i for _,i in old):continue
            if all(admitted(j,i) for j,i in old) and old not in selected["layouts"]:continue
            if any(i and metadata.get("setIds",{}).get(str(i)) is None for i in outside):continue
            if selected not in candidates:candidates.append(selected)
        if len(candidates)==1:
            selected=candidates[0];protected_set=selected["setId"]
            set_layout={k:selected[k] for k in ("setId","pieces","positions")}
            normalized_positions.update(selected["positions"])
            for j,i in selected["winner"]:
                if i!=original[j]:gear[j]={"id":i}
                statuses[j]="local-winner"
    def apply_weapon_layout():
        nonlocal weapon_layout
        if sid not in CROSS_FAMILY_SPECS or swaps or not original[14]:return False
        old=tuple(original[14:16])
        if any(i and metadata.get("setIds",{}).get(str(i))!=0 for i in old):return False
        outside=[x["id"] for j,x in enumerate(gear) if j not in (14,15) and x.get("id")]
        def legal(pair):
            trial=copy.deepcopy(gear)
            trial[14:16]=[{"id":i} if i else {} for i in pair]
            if not pair[0] or not sets.compatible_gear_ids(outside+[i for i in pair if i]):return False
            main=index.get(str(pair[0]),[])
            if len(main)<3 or (main[1]==4)!=(pair[1]==0):return False
            return all(not i or (admitted(j,i,trial) and metadata.get("setIds",{}).get(str(i))==0) for j,i in enumerate(pair,14))
        choices=set()
        old_ok=legal(old)
        for row in all_trial_rows:
            result=measured_weapon_layout(row,sid)
            if not result:continue
            win,lose=result
            if not legal(win) or not legal(lose):continue
            if old_ok and old not in (win,lose):continue
            choices.add((win,lose))
        if len(choices)!=1:return False
        win,_=next(iter(choices))
        if win!=old:
            weapon_layout={"referenceIds":list(old),"candidateIds":list(win)}
            for j,i in enumerate(win,14):
                gear[j]={"id":i} if i else {}
        normalized_positions.update((14,15))
        for j in (14,15):statuses[j]="local-winner"
        return True
    # Prefer a directly measured two-slot layout over independently chosen
    # pieces. Recheck both positions against the current full equipment.
    def apply_accessory(pos):
        old=tuple(original[pos:pos+2])
        if not all(old) or protected_set is not None and any(metadata.get('setIds',{}).get(str(i))==protected_set for i in old):return False
        choices=set()
        outside=[x["id"] for j,x in enumerate(gear) if j not in (pos,pos+1) and x.get("id")]
        swap_ids={x["id"] for x in swaps}
        old_ok=all(admitted(pos+j,i) for j,i in enumerate(old))
        for row in accessory_rows:
            result=measured_accessory_layout(row,sid,pos)
            if not result:continue
            win,lose=result
            if not all(admitted(pos+j,i) and metadata.get("setIds",{}).get(str(i))==0 for pair in (win,lose) for j,i in enumerate(pair)):continue
            if any(not sets.compatible_gear_ids(outside+list(pair)) or any(i in swap_ids or sets.quest_choice_conflict(i,swap_ids) for i in pair) for pair in (win,lose)):continue
            # Do not replace an admitted original with an unrelated duel.
            if old_ok and old not in (win,lose):continue
            choices.add((win,lose))
        if len(choices)!=1:return False
        win,_=next(iter(choices))
        # Slot ordering can affect activation priority. Keep the measured order.
        normalized_positions.update((pos,pos+1))
        for j,i in enumerate(win,pos):
            if i!=original[j]:gear[j]={"id":i}
            statuses[j]="local-winner"
        return True
    all_trial_rows=trial_rows
    trial_rows=resolved_pair_rows(trial_rows,pair_allowed)
    for pos,old in enumerate(original):
        if pos==14 and apply_weapon_layout():continue
        if not old:continue # empty offhand with two-hander is not a missing item
        if pos in statuses:continue
        if pos in (10,12) and apply_accessory(pos):continue
        current_ok=admitted(pos,old)
        # Pair evidence is local to the exact original request and slot.
        tested=[]
        for r in trial_rows:
            if r.get("spec")!=sid or r.get("position")!=pos or r.get("referenceItemId")!=old:continue
            winner=measured_winner(r)
            if winner and all(i in formal_by_id for i in winner) and (not current_ok or old in winner) and compatible(pos,winner[0]):tested.append(winner)
        if len(set(tested))==1:
            chosen=tested[0][0];statuses[pos]="local-winner"
        elif current_ok:
            chosen=old;statuses[pos]="retained-admitted"
        else:
            # Re-plan against already chosen slots, so duplicate/exclusive
            # gear cannot be silently selected. No estimated/research pool.
            if pos<14:
                options=armor_draft_options(pos,old)
            else:
                options=[r["itemId"] for r,_,_ in weapon_plans(req,sid,list(formal_by_id.values()),metadata,limit=3,cross_family=True) if r["position"]==pos and compatible(pos,r["itemId"])]
            chosen=options[0] if options else old
            statuses[pos]="unmeasured-candidate" if options else "unresolved"
            if not options:
                if pos>=14 and swaps:reasons[pos]="weapon-swap-fixed"
                elif pos>=14:reasons[pos]="no-controlled-weapon-replacement"
                elif any(admitted(pos,i) for i in formal_by_id):reasons[pos]="candidate-conflict-or-restriction"
                else:reasons[pos]="no-admitted-slot-candidate"
        if chosen!=old:gear[pos]={"id":chosen}
    # Fail closed if later choices somehow altered the measured set count.
    if set_layout is not None:
        setids=metadata.get("setIds",{})
        occupied_ids=[x["id"] for x in gear if x.get("id")]
        if any(str(i) not in setids for i in occupied_ids) or sum(setids[str(i)]==set_layout["setId"] for i in occupied_ids)!=set_layout["pieces"]:return None
    # Surface actual research candidates for unresolved slots, without
    # changing the formal draft or increasing its acquisition coverage.
    research_by_id={sets.num(x.get("id")):x for x in research if x.get("nativeResearchOnly") is True and sid in x.get("allowedSpecs",[]) and sets.num(x.get("id")) not in formal_by_id}
    def gap_research(pos,old):
        if statuses[pos]!="unresolved":return []
        old_meta=index.get(str(old));old_detail=details.get(str(old))
        if not isinstance(old_meta,list) or len(old_meta)<6 or not isinstance(old_detail,list) or len(old_detail)!=4 or type(old_detail[1]) is not int:return []
        other={x["id"] for j,x in enumerate(gear) if j!=pos and x.get("id")}|{x["id"] for x in swaps}
        candidates=[]
        for i,x in research_by_id.items():
            a=index.get(str(i));d=details.get(str(i))
            if i<=0 or i in other or sets.quest_choice_conflict(i,other) or not isinstance(a,list) or len(a)<6 or any(type(v) is not int for v in a) or not 0<=a[5]<=60 or (a[6:] and clsid not in a[6:]) or not isinstance(d,list) or len(d)!=4 or type(d[1]) is not int or d[1]<=0:continue
            if pos<14:
                if a[0]!=SLOT_TYPES[pos] or not 0<=a[3]<=sets.ARMOR[cls]+1 or not sets.slot_matches(x,sets.SLOTS[pos]) or not sets.eligible(x,cls):continue
            else:
                if swaps or a[0]!=old_meta[0] or a[2]!=old_meta[2] or a[4]!=old_meta[4] or label(pos,old) not in x.get("allowedWeaponPositions",{}).get(sid,[]):continue
                if native_weapon_slot(cls,a,pos,gear,index)!=label(pos,old):continue
                if pos==14 and (a[1]==4)!=(old_meta[1]==4):continue
                if pos==14 and a[1] not in (1,2,4) or pos==15 and a[1] not in (2,3):continue
            candidates.append((abs(d[1]-old_detail[1]),-sets.num(x.get("quality")),i,d[0]))
        return [{"id":i,"name":name,"researchOnly":True} for _,_,i,name in sorted(candidates)[:3]]
    slots=[]
    for pos,entry in enumerate(gear):
        i=entry.get("id",0)
        if not i:continue
        d=details.get(str(i),[])
        slots.append({"position":pos,"slot":label(pos,i),"id":i,"name":d[0] if d else str(i),"originalId":original[pos],"status":statuses[pos],"setName":d[3] if len(d)==4 else None,"reason":reasons.get(pos),"researchAlternatives":gap_research(pos,i)})
    swap_ids=[x["id"] for x in swaps]
    # Swap equipment isn't replaced in this draft; unknown role/position
    # eligibility must not be upgraded just because an ID is globally admitted.
    unresolved_swap=[i for i in swap_ids if i not in formal_by_id]
    return {"spec":sid,"slots":slots,"occupied":len(slots),"admitted":sum(x["status"]!="unresolved" for x in slots),"unresolvedSwapIds":unresolved_swap,"swapPositionReview":bool(swap_ids),"inactiveSwapReference":not swaps and sets.batch.has_item_swap(p),"researchOnly":True,"normalizedPositions":sorted(normalized_positions),**({"weaponLayout":weapon_layout} if weapon_layout else {}),**({"setLayout":set_layout} if set_layout else {})}

def budget_seed(request,sid,formal,metadata,trial_rows=(),ep=None,accessory_rows=(),set_rows=()):
    """Build a separate affordable-source draft without inheriting theory-only winners."""
    pool=[x for x in formal if x.get("budgetAdmitted") is True and x.get("nativeResearchOnly") is not True]
    allowed={sets.num(x.get("id")) for x in pool if sid in x.get("allowedSpecs",[])}
    if not allowed:return None # original gear alone is not a budget candidate
    draft=admitted_seed(request,sid,pool,metadata,trial_rows,(),ep=ep,pair_allowed=allowed,accessory_rows=accessory_rows,set_rows=set_rows)
    if draft is not None:draft["profile"]="budget"
    return draft

def draft_normalized_positions(draft):
    positions=draft.get("normalizedPositions",[])
    if not isinstance(positions,list) or any(type(i) is not int or not 0<=i<17 for i in positions) or len(set(positions))!=len(positions):return None
    result=set(positions)
    # Old drafts may omit the explicit normalization list.
    if draft.get("weaponLayout"):result.update((14,15))
    if draft.get("setLayout"):
        layout=draft["setLayout"]
        if not isinstance(layout,dict):return None
        slots=layout.get("positions")
        if not isinstance(slots,list) or not slots or any(type(i) is not int or not 0<=i<10 for i in slots) or len(set(slots))!=len(slots):return None
        result.update(slots)
    return result

def seed_comparison_requests(original,draft,allow_identical=False):
    """Rebuild the exact draft; normalize only changed slots in both arms."""
    a=copy.deepcopy(original);b=copy.deepcopy(original)
    ga=sets.player(a)["equipment"]["items"];gb=sets.player(b)["equipment"]["items"]
    if len(ga)!=17 or len(gb)!=17:return None
    normalized=draft_normalized_positions(draft)
    if normalized is None:return None
    seen=set();changes=0
    layout=draft.get("weaponLayout")
    layout_positions=set()
    if layout is not None:
        if not isinstance(layout,dict):return None
        old=layout.get("referenceIds");new=layout.get("candidateIds")
        if not all(isinstance(ids,list) and len(ids)==2 and all(type(i) is int and i>=0 for i in ids) and ids[0]>0 and ids[0]!=ids[1] for ids in (old,new)):return None
        if old==new or old!=[x.get("id",0) for x in ga[14:16]]:return None
        layout_positions={14,15}
        for j,i in enumerate(new,14):
            ga[j]={"id":old[j-14]} if old[j-14] else {}
            gb[j]={"id":i} if i else {}
            changes+=int(old[j-14]!=i)
    for slot in draft["slots"]:
        pos=slot["position"];i=slot["id"]
        if type(pos) is not int or not 0<=pos<17 or pos in seen or type(i) is not int or i<=0:return None
        seen.add(pos)
        old=ga[pos].get("id",0)
        if old!=slot["originalId"]:return None
        if pos in layout_positions:
            if i!=gb[pos].get("id",0) or slot["status"]!="local-winner":return None
            continue
        if old!=i:
            if slot["status"] not in ("local-winner","unmeasured-candidate"):return None
            ga[pos]={"id":old};gb[pos]={"id":i};changes+=1
    if seen!={pos for pos,x in enumerate(gb) if x.get("id")}:return None
    for pos in normalized:
        if pos not in layout_positions and (pos not in seen or not ga[pos].get("id")) and not (pos==15 and 14 in normalized and not ga[pos].get("id") and not gb[pos].get("id")):return None
        ga[pos]={"id":ga[pos]["id"]} if ga[pos].get("id") else {}
        gb[pos]={"id":gb[pos]["id"]} if gb[pos].get("id") else {}
    if (not changes and not allow_identical) or not all(sets.compatible_gear_ids([x["id"] for x in gear if x.get("id")]) for gear in (ga,gb)):return None
    return a,b

def budget_source_gaps(req,sid,formal,metadata):
    """Report budget-source eligibility independently of cached performance."""
    allowed={sets.num(x.get("id")) for x in formal if x.get("budgetAdmitted") is True
             and x.get("nativeResearchOnly") is not True and sid in x.get("allowedSpecs",[])}
    p=sets.player(req)
    swaps=controlled_weapon_swap_items(p,metadata)
    if swaps is None:return None
    return sorted({x["id"] for x in p["equipment"]["items"]+swaps if x.get("id")}-allowed)

def direct_profile_requests(original,theory,budget):
    """Direct theory versus budget comparison with identical modification policy."""
    a_pair=seed_comparison_requests(original,theory,allow_identical=True)
    b_pair=seed_comparison_requests(original,budget,allow_identical=True)
    if a_pair is None or b_pair is None:return None
    a,b=a_pair[1],b_pair[1]
    original_gear=sets.player(original)["equipment"]["items"]
    ga=sets.player(a)["equipment"]["items"];gb=sets.player(b)["equipment"]["items"]
    if all(x.get("id")==y.get("id") for x,y in zip(ga,gb)):return None
    # Normalize the union of modified positions in both profiles, including
    # the original item when only one profile changed a slot.
    normalized=draft_normalized_positions(theory)|draft_normalized_positions(budget)
    for i,old in enumerate(original_gear):
        if i in normalized or ga[i].get("id")!=old.get("id") or gb[i].get("id")!=old.get("id"):
            ga[i]={"id":ga[i]["id"]} if ga[i].get("id") else {}
            gb[i]={"id":gb[i]["id"]} if gb[i].get("id") else {}
    return a,b

def enchant_subtype_matches(record,pos,item_metadata):
    """Conservative pinned enum gate; exact observation remains mandatory.
    Unknown types and incomplete weapon metadata do not authorize an enchant.
    """
    kind=record.get("enchantType")
    if type(kind) is not int or kind not in range(6):return False
    if pos not in (14,15):
        return kind in (0,3) and (kind!=3 or pos<14)
    if not isinstance(item_metadata,list) or len(item_metadata)<3 or any(type(v) is not int for v in item_metadata[:3]):return False
    item_type,hand,weapon=item_metadata[:3]
    if item_type!=13:return False
    if kind==1:return pos==14 and hand==4 and weapon not in (5,7)
    if kind==2:return pos==15 and weapon==7 and hand in (2,3)
    if kind==4:return pos==14 and hand==4 and weapon==8
    if kind==5:return pos==15 and weapon==5 and hand in (2,3)
    if kind==3:return False
    return weapon not in (5,7) and (hand in (1,2,4) if pos==14 else hand in (2,3))

def observed_enchant_plans(request,sid,sources,metadata,coverage,limit=3,slot_limit=1):
    """Sample up to three observed effects per physical slot, up to two slots.
    Candidates in each slot share the exact unenchanted control. Never infer universal
    applicability or current Taiwan acquisition from an upstream observation.
    """
    if sid in mod.HEALERS or coverage is None or type(limit) is not int or not 1<=limit<=3 or type(slot_limit) is not int or not 1<=slot_limit<=2:return []
    p=sets.player(request);gear=p.get("equipment",{}).get("items",[])
    if len(gear)!=17 or controlled_weapon_swap_items(p,metadata)!=[]:return []
    known=metadata.get("enchants",{});records=metadata.get("enchantRecords")
    missing=coverage.get("missingEnchantIds")
    if not isinstance(known,dict) or not isinstance(missing,(set,frozenset)):return []
    if records is not None and not isinstance(records,dict):return []
    clsid=sets.CLASS_IDS[sets.CLASSES[int(sid.split("-")[1])-1]]
    def context(player):
        return tuple(player.get(k) for k in ("class","race","level","profession1","profession2"))
    def compatible_record(e,pos):
        if records is None:return True # legacy exact-observation research only
        slot_type=SLOT_TYPES[pos] if pos<14 else 13 if pos<16 else 14
        found=records.get(str(e),[])
        if not isinstance(found,list):return False
        matches=[]
        for r in found:
            if not isinstance(r,dict) or type(r.get("type")) is not int or not isinstance(r.get("extraTypes"),list) or not isinstance(r.get("classes"),list):continue
            if slot_type not in [r["type"],*r["extraTypes"]] or r["classes"] and clsid not in r["classes"]:continue
            if not enchant_subtype_matches(r,pos,metadata.get("items",{}).get(str(gear[pos].get("id")))):continue
            profession=r.get("requiredProfession")
            if type(profession) is not int or profession<0:continue
            if profession and (profession not in sets.PROFESSIONS or not sets.profession_allowed({"requiredProfession":sets.PROFESSIONS[profession]},p)):continue
            if r not in matches:matches.append(r)
        return len(matches)==1
    groups={}
    for file,source in sources.items():
        if not file.startswith("combat-requests/"+sid+"-"):continue
        other=sets.player(source);og=other.get("equipment",{}).get("items",[])
        if len(og)!=17 or context(other)!=context(p) or controlled_weapon_swap_items(other,metadata)!=[]:continue
        for pos,(x,y) in enumerate(zip(gear,og)):
            ident=x.get("id",0);e=y.get("enchant",0)
            if type(ident) is not int or ident<=0 or y.get("id")!=ident or x.get("randomSuffix",0)!=y.get("randomSuffix",0):continue
            if type(e) is not int or e<=0 or known.get(str(e)) is not True or e in missing or not compatible_record(e,pos):continue
            group=groups.setdefault((pos,ident),{})
            group[e]=min(file,group.get(e,file))
    if not groups:return []
    jobs=[]
    ranked=sorted(groups,key=lambda key:(-min(limit,len(groups[key])),bool(gear[key[0]].get("enchant")),key))[:slot_limit]
    for pos,ident in ranked:
        group=groups[(pos,ident)]
        ids=sorted(group)[:limit]
        for e in ids:
            a,b=copy.deepcopy(request),copy.deepcopy(request)
            ga=sets.player(a)["equipment"]["items"];gb=sets.player(b)["equipment"]["items"]
            ga[pos].pop("enchant",None);gb[pos]["enchant"]=e
            jobs.append(({"spec":sid,"position":pos,"itemId":ident,"enchantId":e,"observedRequestFile":group[e],"sampledEnchantIds":ids,"observedCandidateCount":len(group),"metadataMatched":records is not None,"acquisitionVerified":False,"researchOnly":True},a,b))
    return jobs

def observed_enchant_plan(request,sid,sources,metadata,coverage):
    plans=observed_enchant_plans(request,sid,sources,metadata,coverage,limit=1)
    return plans[0] if plans else None

def resolve_observed_enchants(rows):
    """Only rank a complete same-control sample, including no enchant."""
    if not isinstance(rows,list) or not rows or any(not isinstance(r,dict) for r in rows):return None
    first=rows[0];ids=first.get("sampledEnchantIds");sid=first.get("spec")
    if not isinstance(ids,list) or not 1<=len(ids)<=3 or any(type(i) is not int or i<=0 for i in ids) or ids!=sorted(set(ids)):return None
    if not isinstance(sid,str) or sid not in {"spec-"+str(i) for i in range(1,29)} or sid in mod.HEALERS:return None
    if len(rows)!=len(ids) or any(type(r.get("enchantId")) is not int for r in rows) or {r["enchantId"] for r in rows}!=set(ids):return None
    if any(not isinstance(r.get(k),dict) or not isinstance(r[k].get("metrics"),dict) for r in rows for k in ("control","variant")):return None
    keys=("spec","profile","position","itemId","sourceRequestFile","sampledEnchantIds")
    if any(r.get("status")!="measured" or r.get("error") or r.get("control")!=first.get("control") or any(r.get(k)!=first.get(k) for k in keys) for r in rows):return None
    arms={0:first["control"],**{r["enchantId"]:r["variant"] for r in rows}}
    # Conservative family-wise threshold for 2–4 arms (same rounded quantiles as UI).
    critical={2:1.96,3:2.40,4:2.64}[len(arms)]
    winners=[i for i in arms if all(measured_winner({"spec":sid,"admittedPair":True,"baseId":j,"itemId":i,"control":arms[j],"variant":arms[i]},critical)==(i,j) for j in arms if j!=i)]
    return winners[0] if len(winners)==1 else None

def joint_observed_enchant_plan(request,sid,profile,file,rows,metadata,coverage,sources):
    """Re-simulate two individually resolved slots on the exact same draft.
    Never add local deltas. Rebuild the exact candidate sample from trusted
    requests here; reject metadata-unmatched or stale observations.
    """
    if profile not in ("theory","budget") or sid in mod.HEALERS or coverage is None or not isinstance(rows,list) or not isinstance(sources,dict) or not isinstance(file,str) or file not in sources or not file.startswith("combat-requests/"+sid+"-"):return None
    p=sets.player(request);gear=p.get("equipment",{}).get("items",[])
    if len(gear)!=17 or controlled_weapon_swap_items(p,metadata)!=[]:return None
    expected={(r["position"],r["enchantId"]):r for r,_,_ in observed_enchant_plans(request,sid,sources,metadata,coverage,slot_limit=2)}
    if len(rows)!=len(expected) or not expected:return None
    seen=set();groups={}
    for r in rows:
        if not isinstance(r,dict) or r.get("spec")!=sid or r.get("profile")!=profile or r.get("sourceRequestFile")!=file or r.get("metadataMatched") is not True or r.get("researchOnly") is not True or r.get("acquisitionVerified") is not False:return None
        pos,e=r.get("position"),r.get("enchantId")
        if type(pos) is not int or type(e) is not int or type(r.get("itemId")) is not int:return None
        key=(pos,e);planned=expected.get(key)
        if key in seen or planned is None or any(r.get(k)!=v for k,v in planned.items()):return None
        seen.add(key)
        pos=r.get("position")
        if type(pos) is not int or not 0<=pos<17 or gear[pos].get("id")!=r.get("itemId"):return None
        groups.setdefault(pos,[]).append(r)
    if len(groups)!=2:return None
    changes=[]
    for pos,group in sorted(groups.items()):
        winner=resolve_observed_enchants(group)
        if winner is None or winner<=0:return None
        chosen=next(r for r in group if r["enchantId"]==winner)
        if any(r.get("sampleWinnerEnchantId")!=winner for r in group):return None
        changes.append({"position":pos,"itemId":chosen["itemId"],"enchantId":winner,"observedRequestFile":chosen["observedRequestFile"]})
    a,b=copy.deepcopy(request),copy.deepcopy(request)
    ga=sets.player(a)["equipment"]["items"];gb=sets.player(b)["equipment"]["items"]
    for c in changes:
        pos=c["position"];ga[pos].pop("enchant",None);gb[pos]["enchant"]=c["enchantId"]
    return {"spec":sid,"profile":profile,"sourceRequestFile":file,"changes":changes,"acquisitionVerified":False,"researchOnly":True,"status":"pending"},a,b

def run(cli,root,site):
    site=Path(site).resolve();root=Path(root).resolve();cli=Path(cli).resolve()
    def read(name):return json.loads((site/name).read_text(encoding="utf-8"))
    metadata=sets.set_trial_metadata(site)
    snapshot=read("combat-presets.json");admitted=read("acquisition-admitted.json");catalog=read("gear-catalog.json")
    build=catalog["meta"]["client_build"]
    if not metadata or snapshot.get("commit")!=mod.COMMIT or admitted.get("format")!="tomb-acquisition-admitted/1" or admitted.get("build")!=build or not isinstance(admitted.get("items"),list):raise ValueError("Missing matched native metadata/acquisition")
    formal=admitted["items"];allowed={sets.num(x["id"]) for x in formal}
    set_rows=[]
    try:
        evidence=read("set-trials.json")
        if evidence.get("commit")==mod.COMMIT and evidence.get("catalogBuild")==build and evidence.get("acquisitionAdmission")=="tomb-acquisition-admitted/1" and evidence.get("effectCoverageCommit")==mod.COMMIT and isinstance(evidence.get("trials"),list):
            set_rows=[r for r in evidence["trials"] if isinstance(r,dict)]
    except (OSError,ValueError,TypeError):pass
    research=[]
    try:
        r=read("acquisition-native-research.json")
        if r.get("format")=="tomb-native-research/1" and r.get("commit")==mod.COMMIT and r.get("build")==build:
            research=[x for x in r.get("items",[]) if x.get("nativeResearchOnly") is True and sets.num(x["id"]) not in allowed]
    except (OSError,ValueError,TypeError,KeyError):pass
    coverage=sets.batch.load_effect_coverage(site/"engine-effect-coverage.json")
    ep_by_spec={};source_ep={}
    try:
        ep_data=read("ep-presets.json")
        if ep_data.get("commit")==mod.COMMIT:
            for profile in ep_data.get("profiles",[]):
                if isinstance(profile,dict) and isinstance(profile.get("catalogWeights"),dict):ep_by_spec.setdefault(profile["spec"],[]).append(profile)
    except (OSError,ValueError,TypeError,KeyError):pass
    jobs=[];planning=[];source_requests={}
    for n in range(1,29):
        sid="spec-"+str(n)
        if sid in mod.HEALERS:continue
        best=[];best_weapons=[];pair_portfolios=[];layouts=[];fallback=[];diagnostic={};requests=0
        for c in snapshot.get("cases",[]):
            file=c.get("requestFile")
            if c.get("spec")!=sid or c.get("scenario")!="guild-boss" or not isinstance(file,str) or not file.startswith("combat-requests/"+sid+"-") or ".." in file:continue
            try:
                request=read(file);requests+=1;source_requests[file]=request
                source_ep[file]=sets.profile_for(ep_by_spec,sid,c.get("label"))
                # One reference comparison per occupied armor/accessory slot.
                # Set-loss cases are research too; keep their explicit flags.
                plans=candidate_plans(request,sid,formal,research,metadata,limit=len(sets.SLOTS),allow_set_loss=True,diagnostics=diagnostic)
                reserve=[]
                weapons=weapon_plans(request,sid,formal,metadata,limit=6,per_slot=2,research=[x for x in research if x.get("nativeResearchOnly") is True])
                pairs=candidate_plans(request,sid,formal,[],metadata,limit=2*len(sets.SLOTS),allow_set_loss=True,admitted_pair=True,ep=source_ep[file],per_slot=3)
                weapon_pairs=weapon_plans(request,sid,formal,metadata,limit=6,per_slot=3,admitted_pair=True,cross_family=True)
                layout=caster_layout_plan(request,sid,formal,metadata,source_ep[file])
                if layout:layouts.append(layout)
                for row,a,b in plans+weapons+reserve+pairs+weapon_pairs+([layout] if layout else []):row.update(scenario="guild-boss",baseLabel=c.get("label"),sourceRequestFile=file,researchOnly=True)
                pair_portfolios.append((file,pairs,weapon_pairs))
                if len(reserve)>len(fallback):fallback=reserve
                if len(plans)>len(best) or len(plans)==len(best) and sum(not x[0]["researchCandidate"] for x in plans)>sum(not x[0]["researchCandidate"] for x in best):best=plans
                if len(weapons)>len(best_weapons) or len(weapons)==len(best_weapons) and sum(x[0]["specialCandidate"] for x in weapons)>sum(x[0]["specialCandidate"] for x in best_weapons):best_weapons=weapons
            except (ValueError,TypeError,KeyError,OSError):continue
        if not best:best=fallback
        pair_source,best_pairs,best_weapon_pairs=shared_pair_portfolio(pair_portfolios,coverage,metadata)
        if layouts:best_weapons=[min(layouts,key=lambda j:(not pair_effect_complete(j,coverage,metadata),j[0]["sourceRequestFile"]))]+best_weapons
        planning.append({"spec":sid,"requests":requests,"sharedPairSource":pair_source,"sharedPairPositions":sorted({j[0]["position"] for j in best_pairs+best_weapon_pairs}),"plannedPositions":sorted({j[0]["position"] for j in best+best_weapons+best_pairs+best_weapon_pairs}),"effectCompletePairPositions":sorted({j[0]["position"] for j in best_pairs+best_weapon_pairs if pair_effect_complete(j,coverage,metadata)}),"armorPlans":len(best)+len(best_pairs),"admittedPairPlans":len(best_pairs)+len(best_weapon_pairs),"admittedWeaponPairPlans":len(best_weapon_pairs),"weaponPlans":len(best_weapons)+len(best_weapon_pairs),"setLossPlans":sum(x[0].get("setLoss") is True for x in best),"rejections":diagnostic})
        # Prefer complete-effect pairs within each family; retain incomplete research.
        best_pairs.sort(key=lambda j:not pair_effect_complete(j,coverage,metadata))
        best_weapon_pairs.sort(key=lambda j:not pair_effect_complete(j,coverage,metadata))
        # Interleave weapon and armor comparisons rather than crowding out either family.
        # Within reference research, prioritize complete effects without
        # removing any incomplete or set-loss comparison from the plan.
        best.sort(key=lambda j:not pair_effect_complete(j,coverage,metadata))
        best_weapons.sort(key=lambda j:not pair_effect_complete(j,coverage,metadata))
        for j in range(max(len(best),len(best_weapons),len(best_pairs),len(best_weapon_pairs))):
            if j<len(best_pairs):jobs.append(best_pairs[j])
            if j<len(best_weapon_pairs):jobs.append(best_weapon_pairs[j])
            if j<len(best):jobs.append(best[j])
            if j<len(best_weapons):jobs.append(best_weapons[j])
    # Round-robin specs within the shared time budget.
    jobs=round_robin_jobs(jobs)
    print("Item trial planning:",json.dumps(planning,ensure_ascii=False),flush=True)
    rows=[];combos=[];seeds=[];budget_seeds=[];budget_blockers=[];enchant_rows=[];joint_enchant_rows=[];combo_planned=0;start=time.monotonic();control_cache={};cache_hits=0
    def save(finished):
        out=site/"item-trials.json";temp=out.with_suffix(".tmp")
        temp.write_text(json.dumps({"format":"tomb-item-trials/1","commit":mod.COMMIT,"build":build,"finished":finished,"planned":len(jobs),"unattempted":len(jobs)-len(rows),"phaseDeadlinesSeconds":PHASE_DEADLINES,"planning":planning,"trials":rows,"combinationPlanned":combo_planned,"combinations":combos,"admittedSeeds":seeds,"budgetSeeds":budget_seeds,"budgetBlockers":budget_blockers,"enchantResearch":enchant_rows,"jointEnchantResearch":joint_enchant_rows},ensure_ascii=False,allow_nan=False),encoding="utf-8");temp.replace(out)
    def measure(req,sid,variant):
        with tempfile.TemporaryDirectory() as tmp:
            f=Path(tmp)/"request.json";f.write_text(json.dumps(req),encoding="utf-8")
            with mod.invocation_budget(max(0,min(30,deadline-(time.monotonic()-start)))):
                raw=mod.invoke(cli,root,["sim","--infile",str(f)])
        metrics,duration,_=mod.direct_metrics(raw,sid,allow_zero=variant)
        if sid in mod.TANKS and not all(mod.finite(metrics.get(k)) for k in ("tps","dtps","death")):raise ValueError("Missing tank metrics")
        p=sets.player(req);gear=p["equipment"]["items"]
        swaps=controlled_weapon_swap_items(p,metadata)
        if swaps is None:raise ValueError("Unsupported swap during measurement")
        all_items=gear+swaps
        effect=sets.set_trial_effect_coverage(gear,coverage,metadata)
        if swaps:
            # Item/enchant omissions include the alternate weapons; set thresholds
            # from a concatenated inventory are invalid, so report unknown there.
            swap_effect=sets.set_trial_effect_coverage(all_items,coverage,metadata)
            effect.update({k:swap_effect[k] for k in ("missingEffectItemIds","missingEffectEnchantIds")})
            effect["missingSetThresholds"]=None
        return {"metrics":metrics,"duration":duration,"iterations":raw["iterationsDone"],"requestFile":mod.write_request_file(site,sid,req),"unverifiedItemIds":sorted({sets.num(x.get("id")) for x in all_items if x.get("id")}-allowed),**effect}
    def measure_reused(req,sid,variant):
        nonlocal cache_hits
        result,hit=cached_measure(control_cache,measure,req,sid,variant)
        cache_hits+=int(hit)
        return result
    deadline=PHASE_DEADLINES["single"]
    save(False)
    for row,a,b in jobs:
        if time.monotonic()-start>=deadline:break
        try:
            row["control"]=measure_reused(a,row["spec"],False)
            row["variant"]=measure_reused(b,row["spec"],True)
            if row["control"]["iterations"]!=row["variant"]["iterations"] or abs(row["control"]["duration"]-row["variant"]["duration"])>1e-6:raise ValueError("Incomparable encounter")
            print("Item trial:",json.dumps(row,ensure_ascii=False,allow_nan=False),flush=True)
        except (OSError,ValueError,TypeError,KeyError,mod.subprocess.SubprocessError) as e:
            row["error"]=mod.failure_kind(e)
        rows.append(row);save(False)
    # Reserve the next minute for multi-slot re-simulation.
    deadline=PHASE_DEADLINES["combination"]
    combo_jobs=combination_plans(rows,source_requests,allowed,metadata)
    accessory={}
    for file,req in source_requests.items():
        sid=file.split("/")[1].rsplit("-",1)[0]
        for job in accessory_pair_plans(req,sid,formal,metadata,source_ep.get(file)):
            row=job[0];row["sourceRequestFile"]=file
            key=(sid,row["accessoryPair"])
            rank=(row["accessoryReferenceOnly"],not pair_effect_complete(job,coverage,metadata),-row["sampledPairCount"],file)
            if key not in accessory or rank<accessory[key][0]:accessory[key]=(rank,job)
    combo_jobs=round_robin_jobs(combo_jobs+[v[1] for v in accessory.values()])
    combo_planned=len(combo_jobs);save(len(rows)==len(jobs))
    for row,a,b in combo_jobs:
        if time.monotonic()-start>=deadline:break
        try:
            row["control"]=measure_reused(a,row["spec"],False)
            row["variant"]=measure_reused(b,row["spec"],True)
            if row["control"]["iterations"]!=row["variant"]["iterations"] or abs(row["control"]["duration"]-row["variant"]["duration"])>1e-6:raise ValueError("Incomparable encounter")
            print("Combination trial:",json.dumps(row,ensure_ascii=False,allow_nan=False),flush=True)
        except (OSError,ValueError,TypeError,KeyError,mod.subprocess.SubprocessError) as e:
            row["error"]=mod.failure_kind(e)
        combos.append(row);save(len(rows)==len(jobs))
    # Publish one most-covered positional draft per spec, not an optimum.
    best_seeds={}
    for file,req in source_requests.items():
        sid=file.split("/")[1].rsplit("-",1)[0]
        draft=admitted_seed(req,sid,formal,metadata,[r for r in rows if r.get("sourceRequestFile")==file],research,ep=source_ep.get(file),accessory_rows=[r for r in combos if r.get("sourceRequestFile")==file],set_rows=[r for r in set_rows if r.get("sourceRequestFile")==file])
        if draft and source_ep.get(file):draft["candidateEPProfile"]={k:source_ep[file].get(k) for k in ("label","variant","source","omitted")}
        if not draft:continue
        draft["sourceRequestFile"]=file
        key=(draft["admitted"],-len(draft["unresolvedSwapIds"]),sum(x["status"]=="local-winner" for x in draft["slots"]))
        if sid not in best_seeds or key>best_seeds[sid][0]:best_seeds[sid]=(key,draft)
    seeds.extend(x[1] for x in best_seeds.values());save(len(rows)==len(jobs))
    # A separate bounded phase measures the actual complete research draft.
    # More acquisition coverage is not evidence of higher performance.
    deadline=PHASE_DEADLINES["theory"]
    seed_planned=0;seed_attempted=0;seed_success=0
    for draft in seeds:
        pair=seed_comparison_requests(source_requests[draft["sourceRequestFile"]],draft)
        draft["comparisonStatus"]="not-needed" if pair is None else "pending"
        seed_planned+=int(pair is not None)
    save(len(rows)==len(jobs))
    for draft in seeds:
        if draft["comparisonStatus"]!="pending":continue
        if time.monotonic()-start>=deadline:break
        seed_attempted+=1
        a,b=seed_comparison_requests(source_requests[draft["sourceRequestFile"]],draft)
        result={}
        try:
            result["control"]=measure_reused(a,draft["spec"],False)
            result["variant"]=measure_reused(b,draft["spec"],True)
            if result["control"]["iterations"]!=result["variant"]["iterations"] or any(abs(result[k]["duration"]-180)>1e-6 for k in ("control","variant")):raise ValueError("Incomparable encounter")
            draft["comparisonStatus"]="measured";seed_success+=1
        except (OSError,ValueError,TypeError,KeyError,mod.subprocess.SubprocessError) as e:
            draft["comparisonStatus"]="failed";result["error"]=mod.failure_kind(e)
        draft["comparison"]=result
        save(len(rows)==len(jobs))
    # Keep the same original character, encounter and rotation as the theory
    # draft. Only explicitly budget-admitted source records may fill slots.
    # Old audit exports lacking the flag do not silently become budget gear.
    deadline=PHASE_DEADLINES["budget"]
    if all(type(x.get("budgetAdmitted")) is bool for x in formal):
        for theory in seeds:
            file=theory["sourceRequestFile"];sid=theory["spec"]
            draft=budget_seed(source_requests[file],sid,formal,metadata,
                              [r for r in rows if r.get("sourceRequestFile")==file],source_ep.get(file),[r for r in combos if r.get("sourceRequestFile")==file],[r for r in set_rows if r.get("sourceRequestFile")==file])
            if draft is None or draft["admitted"]==0:
                budget_blockers.append({"spec":sid,"reason":"no-eligible-budget-position"})
                continue
            draft["sourceRequestFile"]=file
            pair=seed_comparison_requests(source_requests[file],draft)
            rebuilt=seed_comparison_requests(source_requests[file],draft,allow_identical=True)
            draft["budgetUnadmittedItemIds"]=budget_source_gaps(rebuilt[1],sid,formal,metadata) if rebuilt else None
            draft["comparisonStatus"]="not-needed" if pair is None else "pending"
            budget_seeds.append(draft)
        save(len(rows)==len(jobs))
        for draft in budget_seeds:
            if draft["comparisonStatus"]!="pending":continue
            if time.monotonic()-start>=deadline:break
            a,b=seed_comparison_requests(source_requests[draft["sourceRequestFile"]],draft)
            result={}
            try:
                result["control"]=measure_reused(a,draft["spec"],False)
                result["variant"]=measure_reused(b,draft["spec"],True)
                if result["control"]["iterations"]!=result["variant"]["iterations"] or any(abs(result[k]["duration"]-180)>1e-6 for k in ("control","variant")):raise ValueError("Incomparable encounter")
                draft["comparisonStatus"]="measured"
            except (OSError,ValueError,TypeError,KeyError,mod.subprocess.SubprocessError) as e:
                draft["comparisonStatus"]="failed";result["error"]=mod.failure_kind(e)
            draft["comparison"]=result
            save(len(rows)==len(jobs))
    else:
        budget_blockers.extend({"spec":d["spec"],"reason":"budget-source-audit-missing"} for d in seeds)
    # Compare the two profiles directly, rather than subtracting two deltas
    # whose original controls may have different enchant removal policies.
    deadline=PHASE_DEADLINES["direct"]
    theory_by_spec={d["spec"]:d for d in seeds}
    for draft in budget_seeds:
        theory=theory_by_spec.get(draft["spec"])
        file=draft["sourceRequestFile"]
        pair=direct_profile_requests(source_requests[file],theory,draft) if theory and theory["sourceRequestFile"]==file else None
        draft["profileComparisonStatus"]="pending" if pair else "not-needed"
    save(len(rows)==len(jobs))
    for draft in budget_seeds:
        if draft["profileComparisonStatus"]!="pending":continue
        if time.monotonic()-start>=deadline:break
        a,b=direct_profile_requests(source_requests[draft["sourceRequestFile"]],theory_by_spec[draft["spec"]],draft)
        result={}
        try:
            result["control"]=measure_reused(a,draft["spec"],False)
            result["variant"]=measure_reused(b,draft["spec"],True)
            if result["control"]["iterations"]!=result["variant"]["iterations"] or any(abs(result[k]["duration"]-180)>1e-6 for k in ("control","variant")):raise ValueError("Incomparable encounter")
            draft["profileComparisonStatus"]="measured"
        except (OSError,ValueError,TypeError,KeyError,mod.subprocess.SubprocessError) as e:
            draft["profileComparisonStatus"]="failed";result["error"]=mod.failure_kind(e)
        draft["profileComparison"]=result
        save(len(rows)==len(jobs))
    # Optional research uses the remaining workflow allowance, never steals
    # the reserved complete-layout comparison phases.
    deadline=PHASE_DEADLINES["direct"]+90
    enchant_jobs=[];enchant_drafts={}
    for profile,drafts in (("theory",seeds),("budget",budget_seeds)):
        for draft in drafts:
            file=draft["sourceRequestFile"];sid=draft["spec"]
            pair=seed_comparison_requests(source_requests[file],draft,allow_identical=True)
            if pair is None:continue
            enchant_drafts[(sid,profile,file)]=pair[1]
            for row,a,b in observed_enchant_plans(pair[1],sid,source_requests,metadata,coverage,slot_limit=2):
                row.update(profile=profile,sourceRequestFile=file,status="pending")
                enchant_rows.append(row);enchant_jobs.append((row,a,b))
    save(len(rows)==len(jobs))
    for row,a,b in round_robin_jobs(enchant_jobs):
        if time.monotonic()-start>=deadline:break
        try:
            row["control"]=measure_reused(a,row["spec"],False)
            row["variant"]=measure_reused(b,row["spec"],True)
            if row["control"]["iterations"]!=row["variant"]["iterations"] or any(abs(row[k]["duration"]-180)>1e-6 for k in ("control","variant")):raise ValueError("Incomparable encounter")
            row["status"]="measured"
        except (OSError,ValueError,TypeError,KeyError,mod.subprocess.SubprocessError) as e:
            row["status"]="failed";row["error"]=mod.failure_kind(e)
        save(len(rows)==len(jobs))
    enchant_groups={}
    for row in enchant_rows:enchant_groups.setdefault((row["spec"],row["profile"],row["sourceRequestFile"],row["position"]),[]).append(row)
    for group in enchant_groups.values():
        winner=resolve_observed_enchants(group)
        for row in group:row["sampleWinnerEnchantId"]=winner
    save(len(rows)==len(jobs))
    # A separate final 30-second allowance, plus unused earlier time,
    # measures the combined configuration; individual gains are not summed.
    deadline=PHASE_DEADLINES["direct"]+120
    joint_jobs=[]
    for (sid,profile,file),request in enchant_drafts.items():
        selected=[r for r in enchant_rows if (r["spec"],r["profile"],r["sourceRequestFile"])==(sid,profile,file)]
        plan=joint_observed_enchant_plan(request,sid,profile,file,selected,metadata,coverage,source_requests)
        if plan is not None:
            joint_enchant_rows.append(plan[0]);joint_jobs.append(plan)
    save(len(rows)==len(jobs))
    for row,a,b in round_robin_jobs(joint_jobs):
        if time.monotonic()-start>=deadline:break
        try:
            row["control"]=measure_reused(a,row["spec"],False)
            row["variant"]=measure_reused(b,row["spec"],True)
            if row["control"]["iterations"]!=row["variant"]["iterations"] or any(abs(row[k]["duration"]-180)>1e-6 for k in ("control","variant")):raise ValueError("Incomparable encounter")
            row["status"]="measured"
            row["jointWinner"]=measured_winner({**row,"admittedPair":True,"baseId":0,"itemId":1})
        except (OSError,ValueError,TypeError,KeyError,mod.subprocess.SubprocessError) as e:
            row["status"]="failed";row["error"]=mod.failure_kind(e)
        save(len(rows)==len(jobs))
    print("Budget draft comparison results:",json.dumps({"drafts":len(budget_seeds),"measured":sum(d["comparisonStatus"]=="measured" for d in budget_seeds)}),flush=True)
    print("Admitted seed comparison results:",json.dumps({"planned":seed_planned,"attempted":seed_attempted,"successful":seed_success}),flush=True)
    print("Admitted seed coverage:",json.dumps([{"spec":x["spec"],"admitted":x["admitted"],"occupied":x["occupied"],"unresolvedSwapIds":x["unresolvedSwapIds"],"researchGapSlots":sum(bool(y["researchAlternatives"]) for y in x["slots"])} for x in seeds]),flush=True)
    print("Combination trial results:",json.dumps({"planned":combo_planned,"attempted":len(combos),"successful":sum("variant" in r and not r.get("error") for r in combos)}),flush=True)
    print("Item trial results:",json.dumps({"planned":len(jobs),"success":sum("variant" in r and not r.get("error") for r in rows),"failed":sum(bool(r.get("error")) for r in rows),"attempted":len(rows),"unattempted":len(jobs)-len(rows),"phaseDeadlinesSeconds":PHASE_DEADLINES,"reusedExactMeasurements":cache_hits,"admittedPairSuccess":sum(r.get("admittedPair") is True and "variant" in r and not r.get("error") for r in rows),"admittedWeaponPairSuccess":sum(r.get("admittedPair") is True and r.get("weaponTrial") is True and "variant" in r and not r.get("error") for r in rows),"weaponPlanned":sum(j[0].get("weaponTrial") is True for j in jobs),"weaponSuccess":sum(r.get("weaponTrial") is True and "variant" in r and not r.get("error") for r in rows),"weaponSpecs":sorted({r["spec"] for r in rows if r.get("weaponTrial") is True and "variant" in r and not r.get("error")})}),flush=True)

if __name__=="__main__":run(*sys.argv[1:])
