"""Create a small, public build status snapshot after verification gates."""
import hashlib
import json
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

def build(root, commit, run_id, browser_smoke):
    if not re.fullmatch(r"[0-9a-f]{40}", commit) or not re.fullmatch(r"[0-9]+", run_id):
        raise ValueError("Invalid build provenance")
    engine = read(root, "native-engine/manifest.json")
    items = read(root, "native-engine/items.json")
    catalog = read(root, "gear-catalog.json")
    talent = read(root, "talent-client.json")
    community = read(root, "talent-community.json")
    presets = read(root, "combat-presets.json")
    sets = read(root, "set-effects.json")
    pinned = "3b9c125a9b1387cd53ce2bb12969e0c6b54b813e"
    catalog_items = catalog.get("items")
    catalog_meta = catalog.get("meta")
    catalog_build = catalog_meta.get("client_build") if isinstance(catalog_meta, dict) else None
    engine_ok = verified_engine(root, engine, pinned)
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
        "nativePresetsPresent": presets.get("commit") == pinned,
        "setEffectsPresent": sets.get("commit") == pinned,
    }

if __name__ == "__main__":
    root = Path(".")
    data = build(root, os.environ["GITHUB_SHA"], os.environ["GITHUB_RUN_ID"], os.environ.get("BROWSER_SMOKE_OUTCOME") == "success")
    if not data["engineVerified"]:
        (root / "native-engine/manifest.json").unlink(missing_ok=True)
    (root / "site-status.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Site build provenance:", data["commit"][:8], "native engine verified:", data["engineVerified"])
