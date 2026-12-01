"""Create a small, public build status snapshot after verification gates."""
import hashlib
import json
import math
import os
import re
from datetime import datetime, timezone
from pathlib import Path

def read(root, name):
    try:
        data = json.loads((root / name).read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}

def verified_engine(root, engine, pinned):
    if not (engine.get("format") == "tomb-wasm/1" and engine.get("commit") == pinned
            and engine.get("verified") is True and engine.get("browserVerified") is True):
        return False
    assets = engine.get("assets")
    if not isinstance(assets, dict):
        return False
    for name in ("lib.wasm.gz", "wasm_exec.js", "items.json", "LICENSE"):
        info = assets.get(name)
        if not isinstance(info, dict) or type(info.get("bytes")) is not int or info["bytes"] <= 0:
            return False
        try:
            path = root / "native-engine" / name
            if path.stat().st_size != info["bytes"]:
                return False
            with path.open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
            if digest != info.get("sha256"):
                return False
        except OSError:
            return False
    try:
        return (root / "native-engine/worker.js").stat().st_size > 0
    except OSError:
        return False

def finite_nonnegative(value):
    return type(value) in (int, float) and 0 <= value <= 1e100 and math.isfinite(value)

def valid_spec(value):
    return isinstance(value, str) and re.fullmatch(r"spec-(?:[1-9]|1[0-9]|2[0-8])", value) is not None

def valid_measurement(row, metric):
    return (isinstance(row, dict) and not row.get("error")
            and type(row.get("iterations")) is int and row["iterations"] > 0
            and finite_nonnegative(row.get("duration")) and row["duration"] > 0
            and finite_nonnegative(metric))

def result_coverage(presets, sets, trials, pinned):
    cases = presets.get("cases")
    valid = [c for c in cases if isinstance(c, dict) and valid_spec(c.get("spec"))
             and valid_measurement(c, c.get("dps"))] if presets.get("commit") == pinned and isinstance(cases, list) else []
    entries = sets.get("sets")
    registered = [r for r in entries if isinstance(r, dict) and isinstance(r.get("name"), str)
                  and r["name"].strip() and isinstance(r.get("bonuses"), list)
                  and r["bonuses"] and all(isinstance(b, dict) and type(b.get("pieces")) is int
                  and 1 <= b["pieces"] <= 14 for b in r["bonuses"])
                  and len({b["pieces"] for b in r["bonuses"]}) == len(r["bonuses"])] if sets.get("commit") == pinned and isinstance(entries, list) else []
    trial_rows = trials.get("trials")
    comparisons = []
    if trials.get("commit") == pinned and isinstance(trial_rows, list):
        for row in trial_rows:
            if not isinstance(row, dict) or row.get("researchOnly") is True or not valid_spec(row.get("spec")) or not isinstance(row.get("cases"), list):
                continue
            metric = "tps" if row["spec"] in ("spec-3", "spec-5", "spec-27") else "hps" if row["spec"] in ("spec-4", "spec-13", "spec-14", "spec-18", "spec-28") else "dps"
            measured = [c for c in row["cases"] if isinstance(c, dict) and type(c.get("pieces")) is int
                        and 0 <= c["pieces"] <= 14 and isinstance(c.get("metrics"), dict)
                        and valid_measurement(c, c["metrics"].get(metric))]
            bases = [c for c in measured if c["pieces"] == 0 and c["metrics"][metric] > 0]
            if len(bases) == 1 and any(c["pieces"] > 0 and c["iterations"] == bases[0]["iterations"]
                                      and abs(c["duration"] - bases[0]["duration"]) < 1e-6 for c in measured):
                comparisons.append(row)
    return {"nativePresetCases": len(valid), "nativePresetSpecs": len({c["spec"] for c in valid}),
            "nativePresetsFinished": presets.get("commit") == pinned and presets.get("finished") is True,
            "setEffectEntries": len(registered), "setTrialComparisons": len(comparisons),
            "setTrialSpecs": len({r["spec"] for r in comparisons}),
            "setTrialsFinished": trials.get("commit") == pinned and trials.get("finished") is True}

def item_progress(data, pinned, catalog_build, sid):
    """Count completed research, not final BiS. Unknown or stale input stays null."""
    fields = ("itemMeasured", "itemEffectComplete", "weaponMeasured", "draftAdmitted",
              "draftOccupied", "draftMeasured", "draftEffectComplete")
    out = dict.fromkeys(fields)
    if (data.get("format") != "tomb-item-trials/1" or data.get("commit") != pinned
            or not isinstance(catalog_build, str) or data.get("build") != catalog_build):
        return out
    metric = "tps" if sid in ("spec-3", "spec-5", "spec-27") else "hps" if sid in ("spec-4", "spec-13", "spec-14", "spec-18", "spec-28") else "dps"
    def measured(row):
        if not isinstance(row, dict) or row.get("error"):
            return False
        a, b = row.get("control"), row.get("variant")
        if not all(isinstance(x, dict) and isinstance(x.get("metrics"), dict)
                   and valid_measurement(x, x["metrics"].get(metric))
                   and abs(x["duration"] - 180) < 1e-6 for x in (a, b)):
            return False
        return a["iterations"] == b["iterations"] and a["metrics"][metric] > 0
    def complete(row):
        return measured(row) and all(row[arm].get(k) == [] for arm in ("control", "variant")
            for k in ("missingEffectItemIds", "missingEffectEnchantIds", "missingSetThresholds"))
    rows, plans = data.get("trials"), data.get("planning")
    if isinstance(rows, list) and isinstance(plans, list) and any(
            isinstance(p, dict) and p.get("spec") == sid for p in plans):
        own = [r for r in rows if isinstance(r, dict) and r.get("spec") == sid and measured(r)]
        out.update(itemMeasured=len(own), itemEffectComplete=sum(complete(r) for r in own),
                   weaponMeasured=sum(r.get("weaponTrial") is True for r in own))
    seeds = data.get("admittedSeeds")
    if isinstance(seeds, list):
        matching = [r for r in seeds if isinstance(r, dict) and r.get("spec") == sid]
        if len(matching) == 1:
            seed = matching[0]
            a, b = seed.get("admitted"), seed.get("occupied")
            if type(a) is int and type(b) is int and 0 <= a <= b <= 17:
                out.update(draftAdmitted=a, draftOccupied=b)
            comparison = seed.get("comparison")
            done = seed.get("comparisonStatus") == "measured" and measured(comparison)
            out.update(draftMeasured=int(done), draftEffectComplete=int(done and complete(comparison)))
    return out

def budget_progress(data,pinned,build,sid):
    out=dict.fromkeys(("budgetDraftAdmitted","budgetDraftOccupied","budgetDraftStatus","budgetDirectStatus"))
    if data.get("format")!="tomb-item-trials/1" or data.get("commit")!=pinned or not isinstance(build,str) or data.get("build")!=build:return out
    seeds=data.get("budgetSeeds");blockers=data.get("budgetBlockers")
    matching=[x for x in seeds if isinstance(x,dict) and x.get("spec")==sid and x.get("profile")=="budget"] if isinstance(seeds,list) else []
    if len(matching)==1:
        seed=matching[0];a,b=seed.get("admitted"),seed.get("occupied")
        if type(a) is int and type(b) is int and 0<a<=b<=17:
            out.update(budgetDraftAdmitted=a,budgetDraftOccupied=b)
            for field,key in (("budgetDraftStatus","comparisonStatus"),("budgetDirectStatus","profileComparisonStatus")):
                if seed.get(key) in ("measured","pending","failed","not-needed"):out[field]=seed[key]
    elif not matching and isinstance(blockers,list):
        hits=[x for x in blockers if isinstance(x,dict) and x.get("spec")==sid]
        if len(hits)==1 and hits[0].get("reason") in ("no-eligible-budget-position","budget-source-audit-missing"):
            out["budgetDraftStatus"]=hits[0]["reason"]
    return out

def bis_progress(root, pinned, catalog_build, presets, sets, trials):
    """Report evidence coverage, never claim that a reference is final BiS."""
    refs = read(root, "bis-reference-sets.json")
    ep = read(root, "ep-presets.json")
    acquisition = read(root, "acquisition-coverage.json")
    item_trials = read(root, "item-trials.json")
    def pinned_rows(data, key):
        rows = data.get(key)
        return [r for r in rows if isinstance(r, dict)] if data.get("commit") == pinned and isinstance(rows, list) else []
    reference_rows = pinned_rows(refs, "sets")
    ep_rows = pinned_rows(ep, "profiles")
    cases = [c for c in pinned_rows(presets, "cases")
             if valid_spec(c.get("spec")) and valid_measurement(c, c.get("dps"))]
    failed = pinned_rows(presets, "failed")
    pending_healers = pinned_rows(presets, "healerPending")
    trial_rows = pinned_rows(trials, "trials")
    acq_rows = acquisition.get("specs")
    acq_valid = (acquisition.get("format") == "tomb-acquisition-coverage/1"
                 and isinstance(catalog_build, str) and acquisition.get("build") == catalog_build
                 and isinstance(acq_rows, list))
    def nonnegative_integer(x):
        return x if type(x) is int and x >= 0 else None
    result = []
    for n in range(1,29):
        sid = f"spec-{n}"
        rows = [c for c in cases if c.get("spec") == sid]
        matching = [r for r in acq_rows if isinstance(r,dict) and r.get("spec")==sid] if acq_valid else []
        a = matching[0] if len(matching)==1 else {}
        positions = a.get("positions")
        budget_positions = a.get("budgetPositions")
        variants = a.get("variants")
        own_trials = {"commit":pinned,"trials":[r for r in trial_rows if r.get("spec")==sid]}
        result.append({"spec":sid,
            "referenceSets":sum(isinstance(r.get("specs"),list) and sid in r["specs"]
                                and isinstance(r.get("items"),list) and len(r["items"])>=10 for r in reference_rows),
            "epProfiles":sum(r.get("spec")==sid for r in ep_rows),
            "theoryCandidates":nonnegative_integer(a.get("theory")),
            "budgetCandidates":nonnegative_integer(a.get("budget")),
            "positionCategories":len(positions) if isinstance(positions,list) else None,
            "budgetPositionCategories":len(budget_positions) if isinstance(budget_positions,list) else None,
            "anyBuildTheory":nonnegative_integer(a.get("anyBuildTheory")),
            "anyBuildBudget":nonnegative_integer(a.get("anyBuildBudget")),
            "buildVariants":len(variants) if isinstance(variants,list) else None,
            "healerPending":any(r.get("spec")==sid for r in pending_healers),
            "nativeCases":len(rows),
            "nativeFailures":sum(r.get("spec")==sid for r in failed),
            "scenarioCases":{key:sum(c.get("scenario")==key for c in rows)
                             for key in ("guild-50k","guild-boss","guild-5x50k")},
            "setComparisons":result_coverage({},sets,own_trials,pinned)["setTrialComparisons"],
            **item_progress(item_trials, pinned, catalog_build, sid),
            **budget_progress(item_trials,pinned,catalog_build,sid),
            "finalBisVerified":False})
    return {"scope":"Evidence coverage only; not verified final BiS", "specs":result}

def build(root, commit, run_id, browser_smoke, stages=None):
    if not re.fullmatch(r"[0-9a-f]{40}", commit) or not re.fullmatch(r"[0-9]+", run_id):
        raise ValueError("Invalid build provenance")
    engine = read(root, "native-engine/manifest.json")
    items = read(root, "native-engine/items.json")
    catalog = read(root, "gear-catalog.json")
    talent = read(root, "talent-client.json")
    community = read(root, "talent-community.json")
    presets = read(root, "combat-presets.json")
    sets = read(root, "set-effects.json")
    trials = read(root, "set-trials.json")
    pinned = "3b9c125a9b1387cd53ce2bb12969e0c6b54b813e"
    catalog_items = catalog.get("items")
    catalog_meta = catalog.get("meta")
    catalog_build = catalog_meta.get("client_build") if isinstance(catalog_meta, dict) else None
    engine_ok = verified_engine(root, engine, pinned)
    coverage = result_coverage(presets, sets, trials, pinned)
    stages = {k: v for k, v in (stages or {}).items() if k in ("presets", "go", "wasm", "healerResearch", "setTrials", "browser") and v in ("success", "failure", "skipped", "cancelled")}
    return {
        "format": "tomb-site-status/1",
        "commit": commit,
        "runId": run_id,
        "builtAt": datetime.now(timezone.utc).isoformat(),
        "browserSmokePassed": browser_smoke,
        "engineVerified": engine_ok,
        "equipmentMetadataVersion": items.get("metadataVersion") if engine_ok else None,
        "catalogRecords": len(catalog_items) if isinstance(catalog_items, list) else 0,
        "catalogBuild": catalog_build if isinstance(catalog_build, str) else None,
        "talentClientBuild": talent.get("build") if talent.get("format") == "zephras-talents/1" else None,
        "communityTalentPresent": bool(community),
        "nativePresetsPresent": coverage["nativePresetCases"] > 0,
        "setEffectsPresent": coverage["setEffectEntries"] > 0,
        "coverage": coverage,
        "bisProgress": bis_progress(root, pinned, catalog_build, presets, sets, trials),
        "stages": stages,
    }

if __name__ == "__main__":
    root = Path(".")
    stage_env = {"presets": "PRESETS_OUTCOME", "go": "GO_OUTCOME", "wasm": "WASM_OUTCOME",
                 "healerResearch": "HEALER_RESEARCH_OUTCOME", "setTrials": "SET_TRIALS_OUTCOME", "browser": "BROWSER_SMOKE_OUTCOME"}
    data = build(root, os.environ["GITHUB_SHA"], os.environ["GITHUB_RUN_ID"],
                 os.environ.get("BROWSER_SMOKE_OUTCOME") == "success",
                 {k: os.environ.get(v) for k, v in stage_env.items()})
    if not data["engineVerified"]:
        (root / "native-engine/manifest.json").unlink(missing_ok=True)
    (root / "site-status.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Site build provenance:", data["commit"][:8], "native engine verified:", data["engineVerified"])
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
            summary.write("\n### Native data generation and coverage\n\n")
            for key, value in {**data["stages"], **data["coverage"]}.items():
                summary.write(f"- {key}: {value}\n")
            summary.write("\nCounts describe available measurements, not verified final BiS.\n")
            summary.write("\n### BiS evidence by specialization\n\n| Spec | References | EP | Theory | Budget | Position categories | Native cases | Failed | 50k / Boss / 5x | Set comparisons |\n|---|---:|---:|---:|---:|---:|---:|---:|---|---:|\n")
            for row in data["bisProgress"]["specs"]:
                sc = row["scenarioCases"]
                def shown(key):
                    return "unknown" if row[key] is None else str(row[key])
                summary.write("| " + " | ".join([row["spec"], shown("referenceSets"), shown("epProfiles"),
                    shown("theoryCandidates"), shown("budgetCandidates"), shown("positionCategories"),
                    shown("nativeCases"), shown("nativeFailures"),
                    "/".join(str(sc[k]) for k in ("guild-50k","guild-boss","guild-5x50k")), shown("setComparisons")]) + " |\n")
