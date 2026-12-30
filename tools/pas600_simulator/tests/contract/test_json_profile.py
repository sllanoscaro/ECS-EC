"""JSON contract against the reviewed DOCA0172EN-22 reference; this reader imports no backend code."""
import json
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
from pas600_simulator.json_writer import encode_json
from pas600_simulator.report import generate_run
from pas600_simulator.scenario import SimulationScenario

REFERENCE = Path(__file__).parents[1] / 'fixtures/reference'
EXPECTED = json.loads((REFERENCE / 'expected.json').read_text(encoding='utf-8'))
ENERGY = [(datetime.fromisoformat(r['instant']), Decimal(r['value'])) for r in EXPECTED['energy']['readings']]


def read(data):
    """Check the CewsMessage envelope of appendix D and return its message and dated series."""
    expected = EXPECTED['json']
    root = json.loads(data.decode('utf-8'), parse_float=Decimal, parse_int=Decimal)
    message = root['message']
    assert sorted(root) == expected['root_keys'] and root['$schema'] == expected['schema']
    assert sorted(message) == expected['message_keys']
    assert message['contentType'] == expected['content_type'] and message['cewsVersion'] == expected['cews_version']
    assert message['timestamp'].endswith('Z')
    assert list(message['content']) == ['data'] and list(message['content']['data']) == ['timeseries']
    series = []
    for item in message['content']['data']['timeseries']:
        assert sorted(item) == expected['series_keys'] and item['timestamp'].endswith('Z')
        base = datetime.fromisoformat(item['timestamp'])
        for record in item['records']:
            assert sorted(set(record) - set(expected['optional_record_keys'])) == expected['record_keys']
            assert record['t'] == record['t'].to_integral_value()
        series.append((item['valueItemId'], [(base + timedelta(milliseconds=int(r['t'])), r['v'], r.get('s'))
            for r in item['records']]))
    return message, series


def test_reference_matches_static_expectations():
    """The reviewed file and its hand-written expectations agree before judging the writer."""
    expected = EXPECTED['json']
    _, series = read((REFERENCE / expected['file']).read_bytes())
    assert [dict(valueItemId=name, records=[[instant.isoformat(), value, quality] for instant, value, quality in records])
        for name, records in series] == expected['series']


def test_known_json():
    """Energy shares the reference envelope, with exact numeric tokens and no quality or private field."""
    scenario = SimulationScenario()
    meter = scenario.categories[2].meter
    message, series = read(encode_json(scenario, scenario.publication_time, [(meter, ENERGY)]))
    assert message['remoteId'] == scenario.publisher.publisher_remote_id
    assert series == [(meter.json_value_item_id, [(instant, value, None) for instant, value in ENERGY])]
    assert all(type(value) is Decimal and value.is_finite() for _, value, _ in series[0][1])
    first, last = (value for _, value, _ in series[0][1])
    assert last - first == Decimal(EXPECTED['energy']['expected_interval']['energy_kwh'])


def test_file_name_and_devices(tmp_path):
    """One file gathers the seven devices and is named with the millisecond date and index from 1."""
    generate_run(SimulationScenario(format='json'), tmp_path / 'run')
    files = [path for path in (tmp_path / 'run').rglob('*.json') if 'control' not in path.parts]
    assert [path.name for path in files] == ['20260102000000000_1.json']
    data = files[0].read_bytes()
    assert len(data) <= 256000 and len(read(data)[1]) == 7
