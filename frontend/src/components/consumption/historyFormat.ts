/** Shared exact block descriptions: no energy summation and no percentage-based completeness inference. */
import type { AggregateBlock, SourceMode } from '../../lib/api/consumption';
import { energyLabel, instantLabel } from './format';

/** Return Spanish temporal state using the server's captured cutoff, never the browser clock. */
export function temporalLabel(block: AggregateBlock) {
  return { not_started: 'Aún no iniciado', ongoing: 'En curso', finished: 'Terminado' }[block.temporal_state];
}
/** Read an exact duration in hours, minutes and seconds. */
function durationLabel(microseconds: number | string | bigint): string {
  const total = BigInt(microseconds), seconds = total / 1000000n, rest = total % 1000000n;
  const [hours, minutes, last] = [seconds / 3600n, seconds / 60n % 60n, seconds % 60n];
  const fraction = rest ? ',' + String(rest).padStart(6, '0').replace(/0+$/, '') : '';
  return [hours && `${hours} h`, minutes && `${minutes} min`, (last || rest) && `${last}${fraction} s`].filter(Boolean).join(' ') || '0 min';
}
/** Incomplete exact coverage that rounded to100 remains visibly less than100 percent. */
export function coverageLabel(block: AggregateBlock) {
  const value = block.coverage_state === 'incomplete' && block.coverage_percent === '100' ? '<100' : block.coverage_percent;
  return `${value} % · ${durationLabel(block.covered_duration_us)} de ${durationLabel(block.duration_us)}`;
}
/** Use the same boundary/value/coverage text in accessible chart evidence and the semantic table. */
export function blockLabel(block: AggregateBlock, timezone: string) {
  return `${instantLabel(block.start, timezone)} → ${instantLabel(block.end, timezone)} · ${block.energy_kwh === null ? 'Sin datos · —' : energyLabel(block.energy_kwh)} · ${coverageLabel(block)} · ${temporalLabel(block)}`;
}

/** Translate wire provenance codes into readable source semantics without hiding historical mixtures. */
export function sourceModeLabel(mode: SourceMode) {
  return { measured: 'Medido', calculated: 'Calculado', mixed: 'Procedencia mixta', unavailable: 'Sin fuente disponible' }[mode];
}

/** Format provenance instants in the building's local calendar without a visible timezone suffix.
 * Original offsets and fractional precision remain in the enclosing time element's metadata.
 */
export function originInstant(value: string, timezone: string): string {
  return new Intl.DateTimeFormat('es-CL', {timeZone: timezone, day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'}).format(new Date(value));
}
