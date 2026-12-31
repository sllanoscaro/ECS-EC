"""The probe keeps observing after queries expire until the original files are gone; waits are simulated."""

from datetime import timedelta
import importlib
import json
from pathlib import Path
import time

import pytest

SCRIPTS = Path(__file__).parents[4] / "scripts/observability"
DATABASE = "index/delete_requests/delete_requests.gz"


@pytest.fixture
def expired(tmp_path, monkeypatch):
    """Prepare an expired cohort whose files disappear in the given order, one reading at a time."""
    monkeypatch.syspath_prepend(str(SCRIPTS))
    probe = importlib.import_module("retention_probe")
    maintenance = importlib.import_module("compact_traces")

    def listed(*names):
        return {"files": [{"path": name} for name in names]}

    def execute(steps, compact):
        current = probe.now()
        state = dict(
            phase="waiting_real_ttl", project="ecs007-unit", password_file="/unused",
            boot_id=Path("/proc/sys/kernel/random/boot_id").read_text().strip(),
            boottime_start=time.clock_gettime(time.CLOCK_BOOTTIME) - 90000,
            expires_at=probe.stamp(current - timedelta(minutes=1)),
            precheck_at=probe.stamp(current - timedelta(minutes=11)),
            verification_deadline=probe.stamp(current + timedelta(seconds=1)),
            pre_ttl={}, observations=[],
            physical_baseline=dict(
                logs=listed("fake/chunk", DATABASE), traces=listed("keys/000001.sst", "keys/LOCK")
            ),
        )
        (tmp_path / probe.STATE).write_text(json.dumps(state))
        pending = list(steps)

        def readings(root, state):
            logs, traces = pending.pop(0) if len(pending) > 1 else pending[0]
            return dict(
                logs=0, metric_operations=None, traces=[404] * 10,
                storage=dict(logs=listed(DATABASE, *logs), traces=listed("keys/LOCK", *traces)),
            )

        monkeypatch.setattr(probe, "validate", lambda *_: None)
        monkeypatch.setattr(probe, "readings", readings)
        monkeypatch.setattr(probe.time, "sleep", lambda _: None)
        monkeypatch.setattr(maintenance, "compact", compact)
        probe.run(tmp_path, "image")
        return json.loads((tmp_path / probe.STATE).read_text())

    return execute


def test_maintains_traces_once_and_waits_for_delayed_log_files(expired):
    """Traces are compacted after expiry, then the delayed chunk removal is awaited."""
    calls = []

    def compact(*arguments):
        calls.append(arguments[1:])
        return {"initial": 1, "remaining": [], "restarts": 4}

    state = expired([(["fake/chunk"], ["keys/000001.sst"]), (["fake/chunk"], []), ([], [])], compact)
    assert calls == [("ecs007-unit", "image")]
    assert state["trace_maintenance"]["restarts"] == 4
    assert state["loki_original_files_removed"] is True
    assert state["phase"] == "expired_query_confirmed_physical_review_pending"
    assert len(state["observations"]) == 3


def test_files_left_at_deadline_are_not_reported_as_removed(expired):
    """An expired query alone never claims that the original log files were deleted."""
    state = expired([(["fake/chunk"], [])], lambda *_: pytest.fail("No trace file is left"))
    assert state["loki_original_files_removed"] is False
    assert state["physical_badger_accepted"] is False
