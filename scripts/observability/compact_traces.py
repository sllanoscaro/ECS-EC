"""007 operator maintenance: make Badger rewrite the trace tables that exist now, dropping expired spans.

Badger hides an expired span at once but frees its bytes only when it compacts, which low
traffic never triggers. A clean restart writes the pending table and the fifth one starts a
compaction, so this repeats {harmless span, restart} until every initial table is gone.
Live spans are rewritten, not lost; each restart interrupts trace ingestion a few seconds.
It never deletes files itself, reads payloads or touches functional volumes.
"""

import argparse
import json
from pathlib import Path
import re
import subprocess
import time

from retention_probe import owned_container

CYCLES = 8
MARKER = """
import os, time, httpx
now = time.time_ns()
span = dict(traceId=os.urandom(16).hex(), spanId=os.urandom(8).hex(), name="maintenance",
            kind=1, startTimeUnixNano=str(now), endTimeUnixNano=str(now))
service = dict(key="service.name", value=dict(stringValue="ecs-ec-maintenance"))
body = dict(resourceSpans=[dict(resource=dict(attributes=[service]), scopeSpans=[dict(spans=[span])])])
for _ in range(40):
    try:
        httpx.post("http://127.0.0.1:4318/v1/traces", json=body, timeout=2, trust_env=False).raise_for_status()
        break
    except httpx.HTTPError:
        time.sleep(0.5)
else:
    raise SystemExit(1)
time.sleep(2)
"""


def tables(root):
    """Name the immutable tables on disk; Badger never reuses their numbers."""
    return {path.name for path in (root / "data/jaeger/keys").glob("*.sst")}


def compact(root, project, image):
    """Restart only the owned Jaeger, a bounded number of times, until no initial table remains."""
    if not root.is_absolute() or root.is_symlink() or root.resolve() != root:
        raise ValueError()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", project):
        raise ValueError()
    jaeger = owned_container(root, project, "jaeger")
    initial = tables(root)
    cycles = 0
    while initial & tables(root) and cycles < CYCLES:
        cycles += 1
        subprocess.run(
            ["docker", "run", "--rm", "--network", "container:" + jaeger, image,
             "/app/.venv/bin/python", "-c", MARKER],
            capture_output=True, check=True, timeout=60,
        )
        subprocess.run(
            ["docker", "restart", "--timeout", "30", jaeger],
            capture_output=True, check=True, timeout=60,
        )
        for _ in range(10):
            if not initial & tables(root):
                break
            time.sleep(0.5)
    return {"initial": len(initial), "remaining": sorted(initial & tables(root)), "restarts": cycles}


def main():
    """Print counts only; a nonzero exit means that some initial table is still on disk."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--project", required=True)
    parser.add_argument("--image", required=True)
    args = parser.parse_args()
    try:
        result = compact(args.root, args.project, args.image)
    except (ValueError, OSError, KeyError, subprocess.SubprocessError):
        raise SystemExit("trace_compaction_failed") from None
    print(json.dumps(result))
    raise SystemExit(1 if result["remaining"] else 0)


if __name__ == "__main__":
    main()
