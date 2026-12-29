"""Continuously generate today's completed intervals and publish through the real SFTP CLI."""
import json
import os
from pathlib import Path
import signal
from dataclasses import replace
from datetime import datetime, time, UTC, timedelta
from decimal import Decimal
from uuid import uuid4
from zoneinfo import ZoneInfo
from demo_profile import CHECKSUM, EVIDENCE, LOAD_RANGES, channels, has_distinct_loads

from pas600_simulator.generator import generate_samples
from pas600_simulator.scenario import SimulationScenario


def scenario(now, timezone, configuration=None):
    """Build a stable daily prefix ending at the latest completed local quarter hour."""
    local = now.astimezone(ZoneInfo(timezone))
    # The UTC round trip resolves a midnight skipped by a daylight saving change.
    start = local.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(UTC)
    end = local.replace(minute=local.minute//15*15, second=0, microsecond=0).astimezone(UTC)
    if end <= start:
        return None
    return day_scenario(start, end, now, timezone, configuration)


def day_scenario(start, end, now, timezone, configuration=None):
    """Describe one local day from its first instant; prepared history and live publications share it."""
    zone = ZoneInfo(timezone)
    start, end = start.astimezone(zone), end.astimezone(zone)
    data = SimulationScenario().model_dump(mode='json')
    data.update(timezone=timezone, start=start.isoformat(), end=end.isoformat(),
        publication_time=now.replace(microsecond=0).isoformat(), format='json', samples_per_publication=100)
    for category in data['categories']:
        meter = category['meter']
        meter.update(semantics='interval', timestamp_role='interval_end')
        meter['provenance'].update(evidence=EVIDENCE, sha256=CHECKSUM)
        if category['category_id'] in LOAD_RANGES and has_distinct_loads(start.date()):
            low, high = LOAD_RANGES[category['category_id']]
            category['expected_range'].update(min=low, max=high)
    if configuration:
        installed = {c['category_id']: c for c in configuration['categories']}
        for category in data['categories']:
            source = installed[category['category_id']]
            expected = next(c['source_id'] for c in channels() if c['category_id'] == category['category_id'])
            if not source['has_meter'] or source['source_id'] != expected:
                category.update(has_meter=False, meter=None, expected_range=None, rates=None)
    if data['categories'][0]['has_meter']:
        # The general channel generates only the unmetered remainder; demo_samples adds the six loads.
        data['categories'][0]['expected_range'].update(min='0.5', max='1.5')
    return SimulationScenario.model_validate(data)


def demo_samples(scenario):
    """Generate native samples with a general meter equal to the six building loads plus a small remainder.

    The building loads do not depend on which category meters are enabled, and their own signals stay unchanged.
    """
    loads = {}
    for sample in generate_samples(scenario):
        if sample.category_id == 'CAT-01':
            if not loads:
                full = day_scenario(scenario.start, scenario.end, scenario.publication_time, scenario.timezone)
                for load in generate_samples(full):
                    if load.category_id != 'CAT-01':
                        loads[load.index] = loads.get(load.index, Decimal(0)) + load.energy
            sample = replace(sample, energy=sample.energy + loads[sample.index])
        yield sample


def next_boundary(now):
    """Return the next UTC quarter hour, including across local offset transitions."""
    return now.replace(minute=now.minute//15*15, second=0, microsecond=0) + timedelta(minutes=15)


def publication_start(data, last_end, configuration):
    """Skip the configuration crossing and preserve the original history when a source changes."""
    lower = max(data.start, last_end) if last_end else data.start
    if configuration.get('effective_from'):
        effective = datetime.fromisoformat(configuration['effective_from'])
        lower = max(lower, next_boundary(effective-timedelta(microseconds=1)))
    return lower


def unfinished_day(now, timezone, last_end, configuration=None):
    """Complete the day of the last publication once it is over; its last quarter closes exactly at midnight."""
    zone = ZoneInfo(timezone)
    day, today = last_end.astimezone(zone).date(), now.astimezone(zone).date()
    if day >= today:
        return None
    # The UTC round trip resolves a midnight skipped by a daylight saving change.
    start, end = (datetime.combine(d, time(), zone).astimezone(UTC) for d in (day, day + timedelta(days=1)))
    return day_scenario(start, end, now, timezone, configuration)


def pending(now, timezone, last_end, configuration):
    """Return the oldest unpublished day and its first interval, or None when everything is delivered."""
    while True:
        data = last_end and unfinished_day(now, timezone, last_end, configuration) or scenario(now, timezone, configuration)
        if not data or (last_end and data.end <= last_end):
            return None
        emit_from = publication_start(data, last_end, configuration)
        if emit_from < data.end:
            return data, emit_from
        last_end = data.end


async def serve():
    """Catch up at startup, then publish newly completed intervals on calendar boundaries."""
    import asyncio
    from pas600_simulator.transport import TransportSettings, publish_run, TransferError
    from pas600_simulator.report import generate_run
    if os.environ.get('ENVIRONMENT') != 'local':
        raise RuntimeError('demo_requires_local_environment')
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for code in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(code, stop.set)
    settings = TransportSettings.model_validate_json(Path('/demo/client/transport.json').read_text())
    last_end = None
    # The receiver admits one delivery per quarter hour, so a second one would be lost.
    admissible = None
    announced = None
    while not stop.is_set():
        now = datetime.now(UTC)
        config_path = Path('/demo/configuration.json')
        if not config_path.exists():
            await asyncio.sleep(1)
            continue
        config = json.loads(config_path.read_text())
        delivery = pending(now, config['timezone'], last_end, config) if admissible is None or now >= admissible else None
        if delivery:
            data, emit_from = delivery
            root = Path('/demo/runs')/str(uuid4())
            generate_run(data, root, emit_from=emit_from, samples=demo_samples)
            try:
                result = await publish_run(root, settings, stop=stop)
                print(json.dumps(dict(result, generated_from=emit_from.isoformat(), generated_until=data.end.isoformat())), flush=True)
                if result['status'] == 'transferred':
                    last_end = data.end
                    # The receiver may confirm a few seconds later, already in the next quarter.
                    admissible = next_boundary(datetime.now(UTC) + timedelta(seconds=30))
            except TransferError as error:
                print(f'Publicación demo: {error.code}', flush=True)
        delay = max(0.05, (next_boundary(datetime.now(UTC)) - datetime.now(UTC)).total_seconds())
        boundary = next_boundary(datetime.now(UTC)).astimezone(ZoneInfo(config['timezone'])).isoformat()
        if boundary != announced:
            print(json.dumps(dict(status='waiting', next_publication_at=boundary)), flush=True)
            announced = boundary
        try:
            await asyncio.wait_for(stop.wait(), min(delay, 30))
        except TimeoutError:
            pass


def main():
    """Run the local calendar publisher with cooperative signal handling."""
    import asyncio
    asyncio.run(serve())


if __name__ == '__main__':
    main()
