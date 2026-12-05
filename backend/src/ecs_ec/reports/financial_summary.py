"""Presentation-only financial scopes copied from004: available subtotals and exact revision pairs stay separate."""

from ecs_ec.core.timezones import iana_zone
from ecs_ec.reports.formatting import calendar_date, money, number, percentage
from ecs_ec.reports.schemas import Snapshot

CONCEPTS = {
    "supplied": "Potencia suministrada", "peak": "Demanda en punta",
    "energy": "Energía", "energia": "Energía", "transmission": "Transmisión",
    "transmision": "Transmisión", "peak_demand": "Demanda en punta",
    "demanda_punta": "Demanda en punta", "potencia_suministrada": "Potencia suministrada",
    "fixed": "Cargo fijo", "fijo": "Cargo fijo", "servicio_publico": "Servicio público",
    "tax": "Impuesto", "impuesto": "Impuesto", "iva": "IVA",
}
BASES = {"neto": "neto", "impuesto_incluido": "impuesto incluido", "impuesto_separado": "impuesto separado"}


def concept_label(code: str) -> str:
    """Use the concept name as the label for custom and standard charges."""
    return CONCEPTS.get(code, code.replace("_", " ").replace("-", " ").capitalize())


def cycle_scope(snapshot: Snapshot) -> list[str]:
    """Describe the financial capture and the states of its closed cycles."""
    f = snapshot.financial_snapshot
    if not f.cycles:
        return ["Sin cierres de ciclo en este período."]
    zone = iana_zone(f.timezone)
    start = calendar_date(min(cycle.start_at for cycle in f.cycles).astimezone(zone).date())
    end = calendar_date(max(cycle.end_at for cycle in f.cycles).astimezone(zone).date())
    span = start if start == end else f"{start} a {end}"
    count = len(f.cycles)
    cycle_label = "ciclo cerrado" if count == 1 else "ciclos cerrados"
    return [
        f"{count} {cycle_label} · Alcance de consumo: {span}",
        f"Cálculos completos: {f.complete_cycle_count} · Parciales: {f.partial_cycle_count} · No calculables: {f.uncalculable_cycle_count} · Fallidos: {f.failed_cycle_count}",
    ]


def costs_lines(snapshot: Snapshot) -> list[str]:
    """Describe effective closed cycles and each compatible available group without combining tax bases."""
    f = snapshot.financial_snapshot
    lines = cycle_scope(snapshot)
    if not f.cycles:
        return lines
    for total in f.available_totals:
        lines.append(
            f"Subtotal disponible · {concept_label(total.code)}: {money(total.amount, total.currency, BASES[total.tax_basis])}"
        )
    if not f.available_totals:
        lines.append("Costo no disponible para los ciclos cerrados.")
    return lines


def comparison_lines(snapshot: Snapshot) -> list[str]:
    """Render precisely the producer's paired subset and its exclusions; do not calculate differences here."""
    f = snapshot.financial_snapshot
    lines = []
    for total in f.comparison_totals:
        lines.append(
            f"{concept_label(total.code)} · {total.cycle_count} pares · {total.currency} ({BASES[total.tax_basis]}): "
            f"calculado {number(total.calculated)}, facturado comparable {number(total.billed)}, "
            f"diferencia {number(total.delta_amount)} ({percentage(total.delta_percent)})."
        )
    return lines + comparison_notes(snapshot)


def comparison_notes(snapshot: Snapshot) -> list[str]:
    """Identify exclusions and missing comparisons independently of how paired amounts are displayed."""
    f = snapshot.financial_snapshot
    lines = []
    pending = sum(
        c.comparison_status == "missing_for_selected_revisions" for c in f.cycles
    )
    missing = sum(c.comparison_status == "no_bill" for c in f.cycles)
    if pending:
        lines.append(
            f"Contraste pendiente para estas revisiones: {pending} ciclos excluidos del contraste."
        )
    if missing:
        lines.append(f"Sin boleta: {missing} {'ciclo' if missing == 1 else 'ciclos'}.")
    if not f.comparison_totals:
        lines.append(
            "Sin pares comparables; importe facturado y diferencia no disponibles."
        )
    for c in f.cycles:
        if c.comparison:
            for line in c.comparison.excluded_lines:
                lines.append(
                    f"Fuera del contraste · {concept_label(line.code)}: {number(line.amount)} {c.comparison.currency}."
                )
    return lines
