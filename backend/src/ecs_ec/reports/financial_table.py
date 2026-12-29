"""Lay out paired financial amounts and independent available subtotals in a space-bounded A4 table."""

from ecs_ec.reports.financial_summary import BASES, comparison_notes, concept_label, cycle_scope
from ecs_ec.reports.formatting import number, percentage
from ecs_ec.reports.layout import BRAND, INK, MUTED, TextLayout
from ecs_ec.reports.schemas import Snapshot


def draw_financial_table(layout: TextLayout, snapshot: Snapshot, y: float) -> float:
    """Align compatible currency/concept/basis groups, preserving excluded lines and unpaired subtotals."""
    financial = snapshot.financial_snapshot
    layout.canvas.setFillColor(BRAND)
    y = layout.lines("Costos por cierre de ciclo · Contraste con boletas", y, size=12, section="costs") - 2
    layout.canvas.setFillColor(INK)
    for line in cycle_scope(snapshot):
        y = layout.lines(line, y, section="costs")
    columns = ((30, 134), (168, 45), (215, 64), (282, 34), (318, 64), (385, 62), (450, 62), (515, 50))
    layout.canvas.setFillColor(MUTED)
    labels = ("Concepto y base", "Moneda", "Disponible", "Pares", "Calculado", "Facturado", "Diferencia", "Dif. %")
    for label, (x, width) in zip(labels, columns, strict=True):
        layout.lines(label, y, x=x, width=width, section="comparison")
    y -= 15
    available = {(r.code, r.currency, r.tax_basis): r for r in financial.available_totals}
    paired = {(r.code, r.currency, r.tax_basis): r for r in financial.comparison_totals}
    layout.canvas.setFillColor(INK)
    for group in sorted(available.keys() | paired.keys()):
        code, currency, basis = group
        total, pair = available.get(group), paired.get(group)
        values = (f"{concept_label(code)} ({BASES[basis]})", currency, number(total.amount) if total else "—",
                  str(pair.cycle_count) if pair else "—", number(pair.calculated) if pair else "—",
                  number(pair.billed) if pair else "—", number(pair.delta_amount) if pair else "—",
                  percentage(pair.delta_percent) if pair else "—")
        y = min(layout.lines(value, y, x=x, width=width, section="comparison")
                for value, (x, width) in zip(values, columns, strict=True))
    for line in comparison_notes(snapshot):
        y = layout.lines(line, y, section="comparison")
    return y
