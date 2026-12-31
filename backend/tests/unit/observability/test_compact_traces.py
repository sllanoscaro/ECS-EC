"""Trace maintenance stops at the first full rewrite, is bounded, and restarts only the owned Jaeger."""

import importlib
from pathlib import Path
import subprocess
from types import SimpleNamespace

import pytest

SCRIPTS = Path(__file__).parents[4] / "scripts/observability"


@pytest.fixture
def maintenance(tmp_path, monkeypatch):
    """Simulate Badger: each restart adds one table; the configured count compacts them all."""
    monkeypatch.syspath_prepend(str(SCRIPTS))
    module = importlib.import_module("compact_traces")
    keys = tmp_path / "data/jaeger/keys"
    keys.mkdir(parents=True)
    (keys / "000001.sst").write_bytes(b"expired")
    state = SimpleNamespace(module=module, root=tmp_path, keys=keys, threshold=5, restarted=[], number=1)

    def run(command, **_):
        if command[1] == "restart":
            state.restarted.append(command[-1])
            state.number += 1
            (keys / f"{state.number:06}.sst").touch()
            if len(list(keys.glob("*.sst"))) >= state.threshold:
                for path in keys.glob("*.sst"):
                    path.unlink()
                state.number += 1
                (keys / f"{state.number:06}.sst").touch()
        return subprocess.CompletedProcess(command, 0)

    monkeypatch.setattr(module.subprocess, "run", run)
    monkeypatch.setattr(module.time, "sleep", lambda _: None)
    monkeypatch.setattr(module, "owned_container", lambda root, project, service: f"{project}-{service}-1")
    return state


def test_restarts_until_initial_tables_are_rewritten(maintenance):
    """Four written tables plus the original one trigger the compaction, and nothing else restarts."""
    result = maintenance.module.compact(maintenance.root, "ecs007-unit", "image")
    assert result == {"initial": 1, "remaining": [], "restarts": 4}
    assert set(maintenance.restarted) == {"ecs007-unit-jaeger-1"}


def test_reports_remaining_table_after_bounded_restarts(maintenance):
    """A store that never compacts is reported as pending instead of restarting forever."""
    maintenance.threshold = 100
    result = maintenance.module.compact(maintenance.root, "ecs007-unit", "image")
    assert result == {"initial": 1, "remaining": ["000001.sst"], "restarts": 8}


def test_empty_store_needs_no_restart(maintenance):
    """Without tables there is nothing to interrupt."""
    (maintenance.keys / "000001.sst").unlink()
    assert maintenance.module.compact(maintenance.root, "ecs007-unit", "image")["restarts"] == 0
