"""Stable synthetic descriptors shared by local provisioning and the external publisher."""
import hashlib
import json
from datetime import date
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

EVIDENCE = 'synthetic:ecs-ec-local-demo-interval-v1'
CHECKSUM = hashlib.sha256(EVIDENCE.encode()).hexdigest()
BINDING_ID = str(uuid5(NAMESPACE_URL, EVIDENCE))


# Kilowatt-hours per quarter hour. Separate ranges give each category a recognisable share of the total;
# their sum averages about 30 kWh, like the former identical 0-10 ranges, so the building stays the same size.
LOAD_RANGES = {'CAT-02': ('8', '16'), 'CAT-03': ('1', '3'), 'CAT-04': ('3', '7'), 'CAT-05': ('4', '9'),
    'CAT-06': ('0.5', '2'), 'CAT-07': ('1.5', '4.5')}
LOADS_FROM = Path('/demo/load-profile.json')


def has_distinct_loads(day):
    """Tell whether a local day uses LOAD_RANGES; days before the recorded start keep their published values."""
    return not LOADS_FROM.exists() or day >= date.fromisoformat(json.loads(LOADS_FROM.read_text())['from'])


def record_loads_start(has_readings, tomorrow):
    """Fix the first local day with distinct loads once: every day of an empty installation, else tomorrow.

    Today's accepted prefix is sent again after a restart, so changing its values would be rejected as a conflict.
    """
    if not has_readings or not LOADS_FROM.exists():
        LOADS_FROM.write_text(json.dumps({'from': (tomorrow if has_readings else date.min).isoformat()}))


def channels():
    """Return seven stable source UUIDs and explicit native interval descriptors."""
    return [dict(source_id=str(uuid5(NAMESPACE_URL, f'{EVIDENCE}/{i}')),
        category_id=f'CAT-0{i}', device_local_id=str(i), reduced_id=f'{i}_mb',
        device_name=f'iEM3150 CAT0{i}', csv_topic_id=f'SYNTHETIC.{i}.energy',
        json_value_item_id=f'synthetic/{i}/energy', unit='kWh', sampling_minutes=15,
        semantics='interval', timestamp_role='interval_end', provenance='synthetic',
        evidence_ref=EVIDENCE, checksum=CHECKSUM) for i in range(1, 8)]
