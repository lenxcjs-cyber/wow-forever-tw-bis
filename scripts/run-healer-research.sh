#!/usr/bin/env bash
# Optional healer research must not invalidate the already smoke-tested core engine.
set -euo pipefail
site="$(realpath "$1")"
root="$(realpath "$2")"
commit=3b9c125a9b1387cd53ce2bb12969e0c6b54b813e
preset_root="$root/../wowsims-presets/source"
test "$(git -C "$root" rev-parse HEAD)" = "$commit"
test "$(git -C "$preset_root" rev-parse HEAD)" = "$commit"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# Check exact bytes from the successful build, not a stale WASM file.
python3 - "$site/native-engine" "$commit" <<'PY'
import hashlib,json,sys
from pathlib import Path
root=Path(sys.argv[1])
d=json.loads((root/"manifest.json").read_text())
assert d["format"]=="tomb-wasm/1" and d["commit"]==sys.argv[2] and d["verified"] is True
for name in ("lib.wasm.gz","wasm_exec.js","items.json","LICENSE"):
    asset=d["assets"][name]
    with (root/name).open("rb") as stream:
        assert hashlib.file_digest(stream,"sha256").hexdigest()==asset["sha256"]
    assert (root/name).stat().st_size==asset["bytes"]
PY
gzip -dc "$site/native-engine/lib.wasm.gz" > "$tmp/lib.wasm"
cp "$site/native-engine/wasm_exec.js" "$site/native-engine/items.json" "$tmp/"
# All previous evidence is cleared in the workflow even when this optional step is skipped.
stat_ok=1
if ! timeout --kill-after=10s 3m node "$site/scripts/healer-stat-research.cjs" "$tmp" "$site" "$preset_root" "$root"; then
  rm -f "$site/healer-stat-research.json"
  echo "::warning::Healer native stat evidence unavailable."
  stat_ok=0
fi
# Internal 38-minute worker deadline reserves time to record unexecuted rows; hard 40-minute fallback.
# A completed dataset is written atomically. Preserve completed earlier phases on timeout.
if ! timeout --kill-after=10s 40m node "$site/scripts/healer-cast-probe.cjs" "$tmp" "$site" "$root" "$preset_root"; then
  echo "::warning::Healer research incomplete; completed datasets remain available, core engine unchanged."
  exit 1
fi
test "$stat_ok" = 1
