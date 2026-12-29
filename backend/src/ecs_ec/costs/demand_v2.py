"""BT4.3 demand over documented reading cycles and the calendar actually effective in each interval."""

from collections.abc import Iterator
from datetime import datetime, timedelta
from decimal import Decimal
from typing import NamedTuple
from uuid import UUID

from ecs_ec.costs.calendar import is_peak, month_bounds, shift_month
from ecs_ec.costs.demand import block_power, top_two
from ecs_ec.costs.money import decimal_text, number
from ecs_ec.costs.profiles import applicable_segments
from ecs_ec.costs.schemas import (
    DemandKind, DemandMaximum, DemandPeriodDetail, InputEvidenceV2, MonthlyMaximum, PhysicalBlock, ProfileInput, ProfileSegment,
)


QUARTER = timedelta(minutes=15)


class DemandWindows(NamedTuple):
    """Months required by each charge and whether the previous season's limits can be proven."""

    supplied: tuple[str, ...]
    peak: tuple[str, ...]
    season_unresolved: bool


def covered_calendar(profile: ProfileInput, start: datetime, end: datetime) -> tuple[ProfileSegment, ...]:
    """Return all applicable calendar segments only when they cover the requested instant range."""
    segments = applicable_segments(profile, start, end)
    cursor = start
    for segment in segments:
        if max(start, segment.valid_from) != cursor:
            return ()
        cursor = min(end, segment.valid_to or end)
    return segments if cursor == end else ()


def peak_intervals(start: datetime, end: datetime, segments: tuple[ProfileSegment, ...], timezone: str) -> Iterator[tuple[datetime, str]]:
    """Yield full eligible quarter hours together with the governing historical calendar version."""
    segment_index = 0
    cursor = start
    while cursor < end:
        upper = cursor + QUARTER
        segment = segments[segment_index]
        while segment.valid_to is not None and cursor >= segment.valid_to:
            segment_index += 1
            segment = segments[segment_index]
        if (segment.valid_to is None or upper <= segment.valid_to) and is_peak(cursor, upper, segment.peak_calendar, timezone):
            yield cursor, segment.peak_calendar.version
        cursor = upper


def aligned_boundary(moment: datetime) -> bool:
    """Check the boundary of a real UTC quarter. DST changes never change the length of a block."""
    return moment.minute % 15 == 0 and moment.second == moment.microsecond == 0


def supports_peak_grid(segments: tuple[ProfileSegment, ...], start: datetime, end: datetime) -> bool:
    """Reject calendars whose transitions could classify a single measured block only in part."""
    return all(aligned_boundary(max(start, segment.valid_from))
        and aligned_boundary(min(end, segment.valid_to or end))
        and all(int(hours.split(':')[1]) % 15 == 0 for hours in (segment.peak_calendar.start_time, segment.peak_calendar.end_time))
        for segment in segments)


def month_has_peak(profile: ProfileInput, reference: str) -> bool | None:
    """Classify a month by its effective calendar, keeping missing vigencies distinct from off-season."""
    start, end = month_bounds(reference, profile.timezone)
    segments = covered_calendar(profile, start, end)
    if not segments or not supports_peak_grid(segments, start, end):
        return None
    if int(reference[-2:]) not in {month for segment in segments for month in segment.peak_calendar.months}:
        return False
    return next(peak_intervals(start, end, segments, profile.timezone), None) is not None


def month_offset(reference: str, offset: int) -> str:
    """Shift a billing month identifier across calendar years."""
    year, month = map(int, reference.split('-'))
    year, month = shift_month(year, month, offset)
    return f'{year:04}-{month:02}'


def windows(profile: ProfileInput, reference: str) -> DemandWindows:
    """Resolve the rolling year and the immediately previous contiguous peak season."""
    supplied = tuple(month_offset(reference, offset) for offset in range(-11, 1))
    current_peak = month_has_peak(profile, reference)
    if current_peak is not False:
        return DemandWindows(supplied, (reference,) if current_peak else (), current_peak is None)
    season: list[str] = []
    for offset in range(-1, -25, -1):
        previous = month_offset(reference, offset)
        active = month_has_peak(profile, previous)
        if active is None:
            break
        if active:
            season.append(previous)
        elif season:
            return DemandWindows(supplied, tuple(reversed(season)), False)
    return DemandWindows(supplied, tuple(reversed(season)), True)


def maximum(reference: str, kind: DemandKind, start: datetime, end: datetime, profile: ProfileInput,
        rows: dict[datetime, PhysicalBlock], documented: DemandPeriodDetail | None,
        source_id: UUID, cutoff_at: datetime) -> DemandMaximum:
    """Prove the maximum from eligible blocks or explicit documentary evidence of the same quantity."""
    calendars: tuple[str, ...] = ()
    eligible: set[datetime] = set()
    reason = None
    if end > cutoff_at:
        reason = 'demand_period_not_closed'
    elif not aligned_boundary(start) or not aligned_boundary(end):
        reason = 'unsupported_demand_alignment'
    elif kind == 'supplied':
        eligible = {start + index * QUARTER for index in range((end - start) // QUARTER)}
    else:
        segments = covered_calendar(profile, start, end)
        if not segments:
            reason = 'historical_peak_calendar_missing'
        elif not supports_peak_grid(segments, start, end):
            reason = 'unsupported_peak_alignment'
        else:
            classified = dict(peak_intervals(start, end, segments, profile.timezone))
            eligible = set(classified)
            calendars = tuple(sorted(set(classified.values())))
            if not eligible:
                reason = 'no_peak_blocks_for_period'
    observed = tuple(rows[instant] for instant in eligible if instant in rows and rows[instant].end == instant + QUARTER)
    greatest = min(observed, key=lambda row: (-number(row.energy_kwh), row.start)) if observed else None
    observed_kw = block_power(greatest.energy_kwh, 900000000) if greatest is not None else None
    measured = greatest if len(observed) == len(eligible) else None
    value = observed_kw if measured is not None else None
    documentary_kw = None
    if documented is not None and documented.source_id == source_id and reason is None:
        if kind == 'supplied':
            documentary_kw = documented.supplied_kw
        elif tuple(sorted(documented.peak_calendar_versions)) == calendars:
            documentary_kw = documented.peak_kw
        elif documented.peak_kw is not None and value is None:
            reason = 'demand_document_calendar_mismatch'
    if documentary_kw is not None:
        documented_value = number(documentary_kw)
        if observed_kw is not None and (observed_kw > documented_value or (value is not None and value != documented_value)):
            reason, value, measured = 'demand_evidence_conflict', None, None
        elif value is None:
            value = documented_value
    return DemandMaximum(start=start, end=end, month=reference, kind=kind,
        maximum_kw=decimal_text(value) if value is not None else None,
        reason=reason or ('insufficient_demand_history' if value is None else None), calendar_versions=calendars,
        document_reference=documented.document_reference if documented else None,
        period_id=documented.id if documented else None, record_id=measured.record_id if measured else None,
        record_revision=measured.revision if measured else None, expected_blocks=len(eligible), observed_blocks=len(observed))


def selected_maxima(values: tuple[DemandMaximum, ...], count: int) -> tuple[Decimal | None, frozenset[str]]:
    """Select distinct monthly maxima deterministically, requiring proof for every candidate."""
    if len(values) < count or any(row.maximum_kw is None for row in values):
        return None, frozenset()
    ranked = sorted(values, key=lambda row: (-number(row.maximum_kw), row.month))
    chosen = tuple((row.month, row.maximum_kw) for row in ranked[:count])
    base = number(chosen[0][1]) if count == 1 else top_two(chosen)
    return base, frozenset(month for month, _ in chosen)


def charge_basis(evidence: InputEvidenceV2, kind: DemandKind) -> tuple[Decimal | None, tuple[MonthlyMaximum, ...], tuple[str, ...]]:
    """Expose the basis and missing/selected periods independently for each demand charge."""
    if evidence.billing_month_ref is None:
        return None, (), ('billing_month_unresolved',)
    months = evidence.supplied_months if kind == 'supplied' else evidence.peak_months
    captured = {row.month: row for row in evidence.demand_maxima if row.kind == kind}
    missing = tuple(month for month in months if month not in captured)
    values = tuple(captured[month] for month in months if month in captured)
    unresolved = kind == 'peak' and evidence.peak_season_unresolved
    count = 1 if kind == 'peak' and months == (evidence.billing_month_ref,) else 2
    value, chosen = (None, frozenset()) if missing or unresolved else selected_maxima(values, count)
    rows = tuple(MonthlyMaximum(month=month, kind=kind, maximum_kw=row.maximum_kw if row else None,
        coverage='complete' if row is not None and row.maximum_kw is not None else 'incomplete', selected=month in chosen,
        period_start=row.start if row else None, period_end=row.end if row else None,
        document_reference=row.document_reference if row else None, calendar_versions=row.calendar_versions if row else (),
        reason=row.reason if row else 'demand_period_missing') for month in months for row in (captured.get(month),))
    if value is not None:
        return value, rows, ()
    reasons = {'insufficient_demand_history'}
    reasons.update(row.reason for row in rows if row.reason is not None)
    if unresolved:
        reasons.add('historical_peak_calendar_missing')
    return None, rows, tuple(sorted(reasons))
