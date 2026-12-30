"""CSV contract against the reviewed DOCA0172EN-22 reference; this reader imports no backend code."""
import csv
import io
import json
import re
from datetime import datetime, timedelta, timezone, UTC
from decimal import Decimal
from pathlib import Path
import pytest
from pas600_simulator.csv_writer import encode_csv
from pas600_simulator.report import generate_run
from pas600_simulator.scenario import SimulationScenario

REFERENCE = Path(__file__).parents[1] / 'fixtures/reference'
EXPECTED = json.loads((REFERENCE / 'expected.json').read_text(encoding='utf-8'))
ENERGY = [(datetime.fromisoformat(r['instant']), Decimal(r['value'])) for r in EXPECTED['energy']['readings']]


def read(data):
    """Split the documented rows by position, checking quotes and CRLF on the raw text first."""
    text = data.decode('utf-8')
    assert text.endswith('\r\n') and text.count('\n') == text.count('\r\n')
    lines = text.split('\r\n')[:-1]
    assert all(line == '' or re.fullmatch(r'"(?:[^"]|"")*"(?:,"(?:[^"]|"")*")*', line) for line in lines)
    rows = list(csv.reader(io.StringIO(text, newline=''), strict=True))
    readings = [(row[0], datetime.strptime(row[2], '%Y-%m-%d %H:%M:%S').replace(
        tzinfo=timezone(timedelta(minutes=int(row[1])))).astimezone(UTC), row[3:]) for row in rows[7:]]
    return rows, readings


def check_layout(rows, topics):
    """Apply the facts of appendix D shared by the voltage reference and the energy files."""
    expected = EXPECTED['csv']
    padding = expected['padding_cells']
    assert rows[0] == expected['headers'] and len(rows[1]) == len(expected['headers'])
    assert [number for number, row in enumerate(rows, 1) if not row] == expected['blank_rows']
    for row in rows[3:5]:
        assert len(row) == padding + topics and not ''.join(row[:padding]).strip()
    assert rows[3][padding:] == expected['topic_headings'][:topics]
    assert rows[6][:3] == expected['data_headings'] and len(rows[6]) == 3 + topics
    assert int(rows[1][9]) == len(rows) - 7
    assert all(len(row) == 3 + topics for row in rows[7:])


def test_reference_matches_static_expectations():
    """The reviewed file and its hand-written expectations agree before judging the writer."""
    expected = EXPECTED['csv']
    rows, readings = read((REFERENCE / expected['file']).read_bytes())
    check_layout(rows, 2)
    assert rows[4][3:] == expected['topic_ids'] and rows[6][3:] == expected['measurements']
    assert rows[1][8:] == [str(expected['logging_interval_minutes']), str(expected['historical_intervals'])]
    assert [dict(error=e, instant=i.isoformat(), values=v) for e, i, v in readings] == expected['rows']


def test_known_csv():
    """Energy files share the reference layout and keep exact 100/104 with the publisher identity."""
    scenario = SimulationScenario()
    meter = scenario.categories[2].meter.model_copy(update={'device_name': 'Medidor "energía", exterior'})
    rows, readings = read(encode_csv(scenario, meter, ENERGY))
    check_layout(rows, 1)
    publisher = scenario.publisher
    assert rows[1] == [publisher.name, publisher.publisher_serial, publisher.ip, publisher.mac,
        'Medidor "energía", exterior', meter.device_local_id, meter.device_type_id, meter.device_type_name, '15', '2']
    assert rows[4][3] == meter.csv_topic_id and rows[6][3] == f'{meter.csv_measurement_name} (kWh)'
    assert readings == [('0', instant, [str(value)]) for instant, value in ENERGY]
    assert Decimal(readings[1][2][0]) - Decimal(readings[0][2][0]) == Decimal(EXPECTED['energy']['expected_interval']['energy_kwh'])


def test_offset_is_local_minus_utc():
    """Rows carry local time and its UTC offset in minutes; both return the original instant."""
    scenario = SimulationScenario().model_copy(update={'timezone': 'America/Santiago'})
    rows, readings = read(encode_csv(scenario, scenario.categories[2].meter, ENERGY))
    assert rows[7][1:3] == ['-180', '2025-12-31 21:00:00']
    assert [instant for _, instant, _ in readings] == [instant for instant, _ in ENERGY]


@pytest.mark.parametrize('name,native', [('iEM3150 3P+N', 'iEM3150 3P+N'), ('Piso 1/2: "A"', 'Piso 1~2~ ~A~')])
def test_file_names(tmp_path, name, native):
    """One file per device, named with its identifier, name, millisecond date and index from 1."""
    data = SimulationScenario(format='csv').model_dump(mode='json')
    data['categories'][2]['meter']['device_name'] = name
    generate_run(SimulationScenario.model_validate(data), tmp_path / 'run')
    names = sorted(path.name for path in (tmp_path / 'run').rglob('*.csv'))
    assert len(names) == 7
    assert f'3_mb_{native}_20260102000000000_1.csv' in names
