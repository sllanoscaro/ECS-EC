"""005 presentation labels; energy and configuration segments remain the producer's original values."""

from decimal import Decimal

from reportlab.lib.colors import HexColor
from ecs_ec.reports.formatting import number, percentage
from ecs_ec.reports.layout import BRAND, INK, MUTED, RULE, TINT, TextLayout
from ecs_ec.reports.schemas import Snapshot

CATEGORY_LABELS = {
    "CAT-01": "Consumo total",
    "CAT-02": "Climatización y agua caliente",
    "CAT-03": "Iluminación exterior",
    "CAT-04": "Iluminación interior",
    "CAT-05": "Enchufes",
    "CAT-06": "Agua y saneamiento",
    "CAT-07": "Ascensores",
}
CATEGORY_COLORS = {
    "CAT-02": HexColor("#A65E2E"),
    "CAT-03": HexColor("#7A6EAB"),
    "CAT-04": HexColor("#2876B7"),
    "CAT-05": HexColor("#B54979"),
    "CAT-06": HexColor("#16857C"),
    "CAT-07": HexColor("#596579"),
}

MODES = {
    "measured": "Medido",
    "calculated": "Calculado",
    "mixed": "Origen mixto",
    "unavailable": "Sin fuente",
}
STATES = {
    "available": "Disponible",
    "incomplete": "Incompleto",
    "no_data": "Sin datos",
    "no_meter": "Sin medidor",
}


def table_rows(snapshot: Snapshot) -> list[tuple[str, str, str, str, str]]:
    """Label the seven categories with names suitable for the executive report."""
    return [
        (
            CATEGORY_LABELS[r.category_id],
            number(r.energy_kwh),
            percentage(r.coverage_percent),
            MODES[r.source_mode],
            STATES[r.state],
        )
        for r in snapshot.energy_rows
    ]


def draw_categories(layout: TextLayout, snapshot: Snapshot, y: float) -> float:
    """Draw the six independently measured uses on a shared scale, with exact values alongside."""
    canvas = layout.canvas
    rows = snapshot.energy_rows[1:]
    maximum = max((Decimal(row.energy_kwh) for row in rows if row.energy_kwh is not None), default=Decimal(0))
    canvas.setFillColor(BRAND)
    y = layout.lines("Consumo por categoría", y, size=14, section="energy") - 4
    canvas.setFillColor(MUTED)
    for title, x in (("Categoría", 30), ("Energía (kWh)", 332), ("Cobertura", 430), ("Estado", 498)):
        layout.lines(title, y, x=x, section="energy")
    y -= 19

    for row, (name, value, coverage, _, state) in zip(rows, table_rows(snapshot)[1:], strict=True):
        canvas.setStrokeColor(RULE)
        canvas.line(30, y - 7, 565, y - 7)
        if row.energy_kwh is not None:
            canvas.setFillColor(TINT)
            canvas.rect(192, y - 1, 126, 7, stroke=0, fill=1)
            energy = Decimal(row.energy_kwh)
            if energy > 0:
                canvas.setFillColor(CATEGORY_COLORS[row.category_id])
                canvas.rect(192, y - 1, 126 * float(energy / maximum), 7, stroke=0, fill=1)
        canvas.setFillColor(INK)
        next_y = min(
            layout.lines(text, y, x=x, width=width, section="energy")
            for text, x, width in ((name, 30, 158), (value, 332, 92), (coverage, 430, 64), (state, 498, 67))
        )
        y = next_y - 6
    return y
