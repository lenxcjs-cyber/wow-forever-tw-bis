"""Offline reference parser tests: exact slots, suffixes, and full builds."""
import importlib.util
import json
import tempfile
from pathlib import Path
spec=importlib.util.spec_from_file_location("refs",Path(__file__).resolve().parents[1]/"scripts/build-bis-references.py")
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
with tempfile.TemporaryDirectory() as tmp:
    p=Path(tmp)
    f=p/"defaults.siml"
    f.write_text("siml 1\nsettings:\n  race human\ngear:\n  head hood of_shadow_wrath_123 + arcanum\n  finger1 ring_ilvl65\n\nconsumables:\n  head not_an_item\n")
    assert mod.read_gear(f)==[{"slot":"head","key":"hood","suffix":"of_shadow_wrath_123"},{"slot":"finger1","key":"ring_ilvl65"}]
    f.write_text("siml 1\nhead hood\nmain_hand staff + enchant\n")
    assert mod.read_gear(f)==[{"slot":"head","key":"hood"},{"slot":"main_hand","key":"staff"}]
    items=[{"id":1,"randomSuffix":-5}]+[{}]*13+[{"id":2},{},{}]
    j=p/"default.build.json"
    j.write_text(json.dumps({"player":{"equipment":{"items":items},"itemSwap":{"items":[{"id":99}]*17}}}))
    assert mod.read_gear(j)==[{"slot":"head","id":1,"randomSuffix":-5},{"slot":"main_hand","id":2}]
    j.write_text(json.dumps({"items":items}))
    assert mod.read_gear(j)[1]["id"]==2
    f.write_text("head hood\nhead duplicate\n")
    try:
        mod.read_gear(f)
        raise AssertionError("duplicate accepted")
    except ValueError:
        pass
    data=mod.build(p)
    assert len(data["uncovered"])==28 and not data["sets"]
assert len(mod.SETS)+len(mod.EXTRA)==30
print("PASS: reference presets, full build gear only, random suffix preservation and missing coverage")
