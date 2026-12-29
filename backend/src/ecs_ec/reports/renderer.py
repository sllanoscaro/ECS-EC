"""005 real embedded-fontReportLab renderer: oneA4 page, vectors and a measured manifest, no remote assets."""

from io import BytesIO
from datetime import datetime
from pathlib import Path
import threading
from uuid import UUID
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import A4
from ecs_ec.reports.content import sections
from ecs_ec.reports.financial_table import draw_financial_table
from ecs_ec.reports.energy_table import draw_categories, table_rows
from ecs_ec.reports.formatting import MONTHS, calendar_date, short_datetime
from ecs_ec.reports.layout import BRAND, INK, MUTED, RULE, TINT, CompositionError, LayoutManifest, TextBox, TextLayout, wrap
from ecs_ec.reports.charts import draw_chart
from ecs_ec.reports.schemas import Snapshot
from ecs_ec.core.timezones import iana_zone

FONT_LOCK = threading.Lock()


def register_font():
    """Load the redistributable bundledUnicodeTTF exactly once across concurrent render threads."""
    with FONT_LOCK:
        if "ECS" not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(
                TTFont("ECS", str(Path(__file__).parent / "fonts/DejaVuSans.ttf"))
            )


def period_label(snapshot: Snapshot) -> str:
    """Name the selected whole calendar interval in the building's local time."""
    start = snapshot.start.astimezone(iana_zone(snapshot.timezone))
    if snapshot.scale == "anual":
        return str(start.year)
    month = MONTHS[start.month - 1]
    if snapshot.scale == "mensual":
        return f"{month.capitalize()} de {start.year}"
    return f"{start.day} de {month} de {start.year}"


def draw_overview(layout: TextLayout, snapshot: Snapshot, top: float) -> float:
    """Lead with the producer's total and its coverage, independent of the category or chart detail."""
    canvas = layout.canvas
    _, value, coverage, origin, state = table_rows(snapshot)[0]
    total = value if snapshot.energy_rows[0].energy_kwh is None else f"{value} kWh"
    detail = state if origin == "Sin fuente" else f"{origin} · {state}"
    value_y = top - 43
    detail_y = value_y - 24 * max(len(wrap(total, 282, size=21)), len(wrap(coverage, 195, size=21))) + 5
    bottom = detail_y - 13
    canvas.setFillColor(TINT)
    canvas.rect(30, bottom, 535, top - bottom, stroke=0, fill=1)
    canvas.setStrokeColor(RULE)
    canvas.line(338, bottom + 12, 338, top - 12)

    canvas.setFillColor(MUTED)
    layout.lines("Consumo total", top - 18, x=44, section="energy")
    layout.lines("Cobertura del total", top - 18, x=354, section="energy")
    canvas.setFillColor(BRAND)
    layout.lines(total, value_y, x=44, width=282, size=21, section="energy")
    layout.lines(coverage, value_y, x=354, width=195, size=21, section="energy")
    canvas.setFillColor(INK)
    layout.lines(detail, detail_y, x=44, width=282, section="energy")
    layout.lines("Del intervalo seleccionado", detail_y, x=354, width=195, section="energy")
    return bottom - 24


def render(snapshot: Snapshot, report_id: UUID, issued_at: datetime) -> tuple[bytes, LayoutManifest]:
    """Compose the single-page executive report from the captured evidence."""
    register_font()
    output = BytesIO()
    canvas = Canvas(output, pagesize=A4, pageCompression=1)
    canvas.setTitle(f"Informe ejecutivo de consumo · {period_label(snapshot)}")
    canvas.setAuthor("ECS-EC")
    canvas.setSubject(f"Informe {report_id.hex[:16].upper()}")
    boxes: list[TextBox] = []
    layout = TextLayout(canvas, boxes)
    zone = iana_zone(snapshot.timezone)
    canvas.setFillColor(BRAND)
    canvas.rect(30, 808, 535, 3, stroke=0, fill=1)
    y = layout.lines("Informe ejecutivo de consumo", 779, size=23, section="identification") - 4
    y = layout.lines(period_label(snapshot), y, size=16, section="identification")
    canvas.setFillColor(INK)
    y = layout.lines(snapshot.building_name, y, size=12, section="identification") - 3
    canvas.setFillColor(MUTED)
    cutoff = short_datetime(snapshot.cutoff_at.astimezone(zone))
    temporal = "Período en curso · Datos provisionales" if snapshot.provisional else "Período terminado"
    y = layout.lines(f"Datos al {cutoff} · {temporal}", y, section="identification") - 7

    y = draw_overview(layout, snapshot, y)
    y = draw_chart(layout, snapshot, y) - 13
    y = draw_categories(layout, snapshot, y) - 6
    content = sections(snapshot)
    next_y = y
    if snapshot.financial_snapshot.comparison_totals:
        next_y = draw_financial_table(layout, snapshot, y)
    else:
        for key, title, x in (
            ("costs", "Costos por cierre de ciclo", 30),
            ("comparison", "Contraste con boletas", 306),
        ):
            canvas.setFillColor(BRAND)
            column_y = layout.lines(title, y, x=x, width=257, size=12, section=key) - 2
            canvas.setFillColor(INK)
            for line in content[key]:
                column_y = layout.lines(line, column_y, x=x, width=257, section=key)
            next_y = min(next_y, column_y)

    canvas.setFillColor(BRAND)
    y = layout.lines("Calidad de los datos", next_y - 9, size=12, section="quality") - 2
    canvas.setFillColor(INK)
    for line in content["quality"]:
        y = layout.lines(line, y, section="quality")
    if y < 44:
        raise CompositionError("page_overflow")
    canvas.setStrokeColor(RULE)
    canvas.line(30, 52, 565, 52)
    canvas.setFillColor(MUTED)
    emitted = calendar_date(issued_at.astimezone(zone).date())
    layout.lines(f"ECS-EC · Emitido el {emitted} · Hora local ({snapshot.timezone})", 35, section="identification")
    canvas.showPage()
    canvas.save()
    return output.getvalue(), dict(
        version=1,
        boxes=boxes,
        sections=[
            "identification",
            "energy",
            "chart",
            "costs",
            "comparison",
            "quality",
        ],
    )
