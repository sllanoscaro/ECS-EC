"""Vector consumption chart drawn directly from the hourly, daily or monthly aggregate blocks."""

from collections import Counter
from decimal import Decimal

from reportlab.lib.colors import HexColor
from reportlab.pdfbase.pdfmetrics import stringWidth

from ecs_ec.core.timezones import iana_zone
from ecs_ec.reports.formatting import SHORT_MONTHS, number
from ecs_ec.reports.layout import BRAND, MUTED, RULE, TINT, TextLayout
from ecs_ec.reports.schemas import Snapshot

PARTIAL = HexColor("#A0BEAE")
GAP = HexColor("#6E7E75")


def draw_chart(layout: TextLayout, snapshot: Snapshot, y: float) -> float:
    """Show every block, keeping recorded zero, partial coverage and absent values distinct."""
    canvas = layout.canvas
    canvas.setFillColor(BRAND)
    y = layout.lines("Evolución del consumo", y, size=14, section="chart") - 3
    blocks = snapshot.chart_blocks
    values = [Decimal(block.energy_kwh) if block.energy_kwh is not None else None for block in blocks]
    if all(value is None for value in values):
        canvas.setFillColor(TINT)
        canvas.rect(30, y - 31, 535, 38, stroke=0, fill=1)
        canvas.setFillColor(MUTED)
        return layout.lines("Sin datos para graficar la evolución del período.", y - 15, x=42, section="chart") - 22

    maximum = max(value for value in values if value is not None)
    interval = {"diario": "hora", "mensual": "día", "anual": "mes"}[snapshot.scale]
    canvas.setFillColor(MUTED)
    y = layout.lines(f"Máximo por {interval} · {number(maximum)} kWh", y, section="chart") - 9
    ticks = (number(maximum), number(maximum / 2), "0") if maximum else ("0",)
    tick_width = max(stringWidth(tick, "ECS", 10) for tick in ticks)
    if tick_width > 100:
        ticks = ("100 %", "50 %", "0")
        tick_width = stringWidth(ticks[0], "ECS", 10)
    x = 42 + tick_width
    width = 565 - x
    # Reserve vertical space for the financial comparison rows on the same A4 page.
    height = 82 if snapshot.financial_snapshot.comparison_totals else 106
    bottom = y - height
    step = width / len(blocks)
    bar_width = min(32, step - 4)
    canvas.setStrokeColor(RULE)
    for gridline in (bottom, bottom + height / 2, y):
        canvas.line(x, gridline, x + width, gridline)
    tick_positions = (y, bottom + height / 2, bottom) if maximum else (bottom,)
    for tick, position in zip(ticks, tick_positions, strict=True):
        left = x - 9 - stringWidth(tick, "ECS", 10)
        layout.lines(tick, position - 3, x=left, section="chart")
    for index, (block, value) in enumerate(zip(blocks, values, strict=True)):
        bar_x = x + (index + 0.5) * step - bar_width / 2
        if value is None:
            canvas.setStrokeColor(GAP)
            canvas.rect(bar_x, bottom, bar_width, 4, fill=0, stroke=1)
        else:
            partial = block.coverage_state == "incomplete" and value > 0
            canvas.setFillColor(PARTIAL if partial else BRAND)
            canvas.setStrokeColor(BRAND)
            bar_height = float(value / maximum) * height if value > 0 else 1.5
            canvas.rect(bar_x, bottom, bar_width, bar_height, fill=1, stroke=int(partial))

    zone = iana_zone(snapshot.timezone)
    times = [block.start.astimezone(zone) for block in blocks]
    stride = 1 if snapshot.scale == "anual" else max(1, (len(blocks) + 6) // 7)
    canvas.setFillColor(MUTED)
    for index in range(0, len(blocks), stride):
        moment = times[index]
        label = (
            f"{moment:%H:%M}" if snapshot.scale == "diario"
            else str(moment.day) if snapshot.scale == "mensual"
            else SHORT_MONTHS[moment.month - 1]
        )
        label_x = max(x, x + (index + 0.5) * step - stringWidth(label, "ECS", 10) / 2)
        layout.lines(label, bottom - 15, x=label_x, section="chart")

    y = bottom - 34
    legend = []
    if any(block.coverage_state == "incomplete" for block, value in zip(blocks, values, strict=True) if value):
        legend.append("Barra clara: cobertura parcial")
    if any(value is None for value in values):
        legend.append("Contorno: sin datos")
    if any(value == 0 for value in values):
        legend.append("Trazo verde: consumo cero")
    if legend:
        y = layout.lines(" · ".join(legend), y, section="chart")

    if snapshot.scale == "diario":
        local_hours = [f"{moment:%H:%M}" for moment in times]
        counts = Counter(local_hours)
        repeated = []
        for hour, moment in zip(local_hours, times, strict=True):
            if counts[hour] > 1:
                offset = f"{moment:%z}"
                repeated.append(f"{hour} UTC{offset[:3]}:{offset[3:]}")
        if repeated:
            y = layout.lines("Horas repetidas, en orden: " + " / ".join(repeated), y, section="chart")
    return y
