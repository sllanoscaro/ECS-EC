"""005 functional quality/provenance synthesis, grouped by shared cause instead of suppressing limitations."""

from collections import defaultdict
from uuid import UUID

from ecs_ec.core.timezones import iana_zone
from ecs_ec.reports.energy_table import CATEGORY_LABELS, MODES
from ecs_ec.reports.formatting import short_datetime
from ecs_ec.reports.schemas import Snapshot

REASONS = {
    "partial_calculation_basis": "Total calculado solo con las categorías disponibles",
    "measurement_crosses_block": "Intervalos cruzados excluidos de la evolución",
    "outside_registered_history": "Período fuera del historial registrado",
    "filter_both": "Intervalo fuera de ambos límites del filtro",
    "unsupported_content": "Contenido no disponible en la fuente",
    "before_operation": "Período anterior al inicio del registro",
    "unconfigured_period": "Período sin configuración",
    "missing_contributions": "Faltan contribuciones para el total",
    "calculation_configuration_changed": "Cambio de configuración dentro del intervalo; sin valor numérico",
    "pending_incorporation": "Total pendiente de incorporación",
    "no_calculation_basis": "Sin base para calcular el total",
    "detail_withdrawn": "Detalle retirado; total conservado",
    "filter_excludes_block": "Bloques no contenidos excluidos",
}


def quality_lines(snapshot: Snapshot) -> list[str]:
    """Explain limitations and changes in the basis of the total using reader-facing labels."""
    groups: dict[str, list[str]] = defaultdict(list)
    for row in snapshot.energy_rows:
        for reason in row.reason_codes:
            if reason not in {"measured_total", "no_source", "missing_coverage", "partial_coverage"}:
                label = REASONS.get(reason, "Otra limitación registrada")
                name = CATEGORY_LABELS[row.category_id]
                if name not in groups[label]:
                    groups[label].append(name)
    lines = []
    for label, categories in sorted(groups.items()):
        scope = "todas las categorías" if len(categories) == len(snapshot.energy_rows) else ", ".join(categories)
        lines.append(f"{label}: {scope}.")
    lines.extend(provenance_lines(snapshot))
    lines.extend(snapshot.provenance)
    if snapshot.energy_rows[0].energy_kwh is not None and not any(
        block.energy_kwh is not None for block in snapshot.chart_blocks
    ):
        lines.append("El total conservado no se recalcula a partir del gráfico sin detalle.")
    return lines or ["Sin limitaciones adicionales declaradas por las fuentes."]


def provenance_lines(snapshot: Snapshot) -> list[str]:
    """Label metering changes by order of appearance and calculation bases by category."""
    general = snapshot.energy_rows[0]
    segments = general.provenance_segments
    zone = iana_zone(snapshot.timezone)
    meters: dict[UUID, int] = {}
    lines: list[str] = []
    for index, segment in enumerate(segments):
        description = MODES[segment.source_mode]
        if segment.source_id is not None:
            meter = meters.setdefault(segment.source_id, len(meters) + 1)
            description = f"Medidor general {meter}"
        elif segment.base_categories:
            description += " con " + ", ".join(CATEGORY_LABELS[category] for category in segment.base_categories)
            if index and segments[index - 1].base_categories == segment.base_categories and segments[index - 1].basis_sources != segment.basis_sources:
                description += " (cambio de medidor)"
        if len(segments) > 1:
            start = short_datetime(segment.start.astimezone(zone))
            end = short_datetime(segment.end.astimezone(zone))
            lines.append(f"{start} a {end} · {description}.")
        elif segment.base_categories:
            lines.append(f"Base del total · {description}.")
    return lines
