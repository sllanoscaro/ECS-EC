/** Responsive exact-interval SVG; geometry never changes the underlying decimal or joins gaps. */
"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Decimal from 'decimal.js';
import type { DetailRow, AggregateBlock, CategoryId, Granularity, Period } from '../../lib/api/consumption';
import { blockLabel } from './historyFormat';
import { chartMaximum, energyLabel, instantLabel, instantMicros, intervalLabel, projectRatio } from './format';
import { categoryColors, shortInstant } from '../../lib/visual';
import { smoothLine, type ChartPoint } from './smoothLine';
import { blockTicks, blockTitle } from './periods';
import { dashboardDecimal, dashboardPointLabel } from './dashboardFormat';
const AxisDecimal = Decimal.clone({ precision: 50 });
/** Round a single reading's axis up to a multiple of 2.5 at its order of magnitude. */
function singleReadingMaximum(peak: string): string {
  const value = new AxisDecimal(peak);
  const step = new AxisDecimal(10).pow(value.e).mul('2.5');
  return value.div(step).ceil().mul(step).toFixed();
}

/** Render shared source values at actual container width; each datum has keyboard-accessible exact evidence. */
export function EnergyChart({ rows: detailRows, blocks, points, timezone, categoryId = 'CAT-01', period, smooth = false, footerNote, granularity, presentation = 'detail' }: { granularity?: Granularity; presentation?: 'detail' | 'dashboard' | 'consumption'; footerNote?: ReactNode; smooth?: boolean; points?: readonly { start: string; end: string; energy_kwh: string | null }[]; blocks?: readonly AggregateBlock[]; rows: readonly DetailRow[]; timezone: string; categoryId?: CategoryId; period?: Period }) {
  const [hintState, setActive] = useState<{ categoryId: CategoryId; label: string; text: string; x: number; y: number } | null>(null);
  const compact = presentation !== 'detail';
  const active = hintState?.categoryId === categoryId ? hintState : null;
  const [width, setWidth] = useState(800);
  const container = useRef<HTMLElement>(null);
  const description = useId(), tooltip = useId();
  useEffect(() => {
    if (!container.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => setWidth(Math.max(260, entries[0].contentRect.width)));
    observer.observe(container.current); return () => observer.disconnect();
  }, []);
  const rows = points ? points.map(point => ({...point, record_id: point.start})) : blocks ? blocks.map(block => ({ start: block.start, end: block.end, energy_kwh: block.energy_kwh, record_id: block.aggregate_id ?? block.start })) : detailRows;
  const times = rows.map(row => ({ start: instantMicros(row.start), end: instantMicros(row.end) }));
  const lower = period ? instantMicros(period.start) : times[0]?.start ?? 0n;
  const upper = period ? instantMicros(period.end) : times.reduce((maximum, t) => t.end > maximum ? t.end : maximum, lower + 1n);
  const span = (upper - lower).toString();
  const peak = chartMaximum(rows.flatMap(row => row.energy_kwh === null ? [] : [row.energy_kwh]));
  const singleReading = presentation === 'consumption' && rows.length === 1 && rows[0].energy_kwh !== null;
  // A daily total needs scale headroom so different totals do not always fill the plot.
  const maximum = singleReading ? singleReadingMaximum(peak) : peak;
  // Reserve space for rounded ticks; extreme magnitudes use one-decimal scientific notation.
  const ticks = [0, 1, 2, 3, 4].map(i => {
    const value = new AxisDecimal(maximum).mul(i).div(4);
    const rounded = dashboardDecimal(value.toFixed());
    return compact ? (rounded.length > 12 ? value.toExponential(1).replace('.', ',') : rounded) : `${value.toSignificantDigits(4).toString()}${i === 4 ? ' kWh' : ''}`;
  });
  const left = compact ? Math.max(width < 500 ? 52 : 64, Math.max(...ticks.map(label => label.length)) * 8 + 18) : width < 500 ? 52 : 64, right = width - 18, plot = right - left, top = 26, baseline = 226;
  const color = categoryColors[categoryId];
  // Grouped values name their own days or months; the labels thin out until they fit.
  const groups = blocks && granularity ? blockTicks(blocks, granularity, timezone) : [];
  const spacing = Math.ceil(groups.length * Math.max(...groups.map(group => group.label.length * 8 + 12), 0) / plot) || 1;
  // Null readings and missing intervals split the curve; interpolation never bridges unavailable data.
  const segments: ChartPoint[][] = [];
  rows.forEach((row, index) => {
    if (row.energy_kwh === null) return;
    if (!index || rows[index - 1].energy_kwh === null || times[index - 1].end !== times[index].start) segments.push([]);
    segments[segments.length - 1].push({
      x: left + plot * projectRatio(((times[index].start + times[index].end) / 2n - lower).toString(), span),
      y: baseline - (baseline - top) * projectRatio(row.energy_kwh, maximum),
    });
  });
  return <figure ref={container} className="energy-chart">
    <div className="chart-plot">
    <svg role="img" aria-label={blocks ? 'Energía eléctrica por bloque (kWh)' : 'Energía eléctrica por intervalo (kWh)'} aria-describedby={description} viewBox={`0 0 ${width} 288`} style={{ width: '100%', display: 'block' }}>
      <desc id={description}>{smooth ? 'Línea suavizada entre lecturas contiguas, sin unir huecos. Los puntos conservan las lecturas exactas; la curva es una interpolación visual.' : 'Barras independientes. Círculo: cero medido. Rombo: positivo inferior a un píxel. No se unen huecos.'} Cada dato admite foco y conserva su cifra exacta.</desc>
      {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1={left} x2={right} y1={baseline - i * 50} y2={baseline - i * 50} stroke="var(--rule)" /><text x={left - 10} y={baseline - i * 50 + 5} textAnchor="end" fill="var(--muted)">{ticks[i]}</text></g>)}
      <text x={left} y="14" fill="var(--muted)">kWh</text>
      <g key={categoryId} className={compact ? "dashboard-series" : undefined}>
      {smooth && segments.map((segment, index) => <path key={index} data-series="smooth" d={smoothLine(segment)} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" />)}
      {rows.map((row, index) => {
        /** Only dimensionless geometry is approximate; textual evidence stays exact. */
        const x = left + plot * projectRatio((times[index].start - lower).toString(), span);
        const end = left + plot * projectRatio((times[index].end - lower).toString(), span);
        const height = (baseline - top) * projectRatio(row.energy_kwh ?? '0', maximum);
        const zero = /^0(?:\.0+)?$/.test(row.energy_kwh ?? '');
        const kind = row.energy_kwh === null ? 'gap' : zero ? 'zero' : height < 1 ? 'subpixel-positive' : 'bar';
        const label = blocks ? blockLabel(blocks[index], timezone) : row.energy_kwh === null ? `${instantLabel(row.start, timezone)} a ${instantLabel(row.end, timezone)}: Sin datos` : intervalLabel(row.start, row.end, row.energy_kwh, timezone);
        const hint = { categoryId, label, text: blocks && granularity ? `${row.energy_kwh === null ? 'Sin datos' : `${dashboardDecimal(row.energy_kwh)} kWh`} · ${granularity === 'hour' ? `${blockTitle(row, 'day', timezone)}, ` : ''}${blockTitle(row, granularity, timezone)}` : compact ? dashboardPointLabel(row.energy_kwh, row.end, timezone) : label, x: (x + end) / 2, y: baseline - height };
        return <g key={row.record_id} role="graphics-symbol" tabIndex={0} aria-label={label} aria-describedby={active?.label === label ? tooltip : undefined} data-kind={kind} data-x={x} data-x-end={end} onFocus={() => setActive(hint)} onBlur={() => setActive(null)} onMouseEnter={() => setActive(hint)} onMouseLeave={() => setActive(null)}>
          {!compact && <title>{label}</title>}{smooth && kind !== 'gap' ? <circle cx={(x + end) / 2} cy={baseline - height} r="3" fill={zero ? 'var(--surface)' : color} stroke={color} strokeWidth="2" /> : kind === 'bar' ? <rect x={x + .5} y={baseline - height} width={Math.max(.5, end - x - 1)} height={height} fill={color} /> : kind === 'zero' ? <circle cx={(x + end) / 2} cy={baseline} r="4" fill="var(--surface)" stroke={color} strokeWidth="2" /> : kind === 'subpixel-positive' ? <polygon points={`${(x+end)/2},${baseline-7} ${(x+end)/2+4},${baseline-3} ${(x+end)/2},${baseline+1} ${(x+end)/2-4},${baseline-3}`} fill={color} /> : <line x1={x} x2={end} y1={baseline+7} y2={baseline+7} stroke="var(--muted)" strokeDasharray="2 3" />}
          {singleReading && row.energy_kwh !== null && <text x={(left + right) / 2} y={Math.max(16, baseline - height - 8)} textAnchor="middle" fill="currentColor">{dashboardDecimal(row.energy_kwh)} kWh</text>}
        </g>;
      })}
      </g>
      {groups.filter((_, i) => i % spacing === 0).map(group => <text key={String(group.at)} x={left + plot * projectRatio((group.at - lower).toString(), span)} y="253" textAnchor="middle" fill="var(--muted)">{group.label}</text>)}
      {!groups.length && [0, 1, 2, 3, 4].filter(i => width >= 500 || i % 2 === 0).map(i => {
        const instant = new Date(Number(lower / 1000n) + Number((upper - lower) / 1000n) * i / 4).toISOString();
        return <text key={i} x={left + plot * i / 4} y="253" textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'} fill="var(--muted)">{shortInstant(instant, timezone, upper - lower <= 86400000000n)}</text>;
      })}
    </svg>
    {compact && active && <div id={tooltip} role="tooltip" className="chart-tooltip chart-tooltip--floating" style={{ left: `${Math.max(25, Math.min(75, active.x / width * 100))}%`, top: `${(active.y < 55 ? active.y + 16 : active.y - 12) / 288 * 100}%`, transform: active.y < 55 ? 'translateX(-50%)' : 'translate(-50%, -100%)' }}>{active.text}</div>}
    </div>
    {!rows.length && <p className="chart-empty">Sin intervalos incorporados.</p>}
    <figcaption className="chart-legend"><span><i className="zero-key" style={{ borderColor: color }} /> Cero medido</span><span>— Sin datos: intervalo vacío</span>{footerNote}</figcaption>
    {!compact && active && <p id={tooltip} role="tooltip" className="chart-tooltip">{active.text}</p>}
  </figure>;
}
