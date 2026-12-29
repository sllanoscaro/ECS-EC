/** Presentation only; authoritative amounts and estimates are both supplied by the server. */
import { readableDecimal } from '../../lib/visual';
import type { ComponentDetail } from '../../lib/api/costs';

export function money(value: string | null | undefined): string {
  return value === null || value === undefined ? 'No disponible' : value.startsWith('-') ? `−$${readableDecimal(value.slice(1))}` : `$${readableDecimal(value)}`;
}

export function signedMoney(value: string | null): string {
  return value !== null && !value.startsWith('-') && !/^0(?:\.0+)?$/.test(value) ? `+${money(value)}` : money(value);
}

export const chargeNames: Record<ComponentDetail['kind'], string> = {
  energia: 'Energía', transmision: 'Transmisión', servicio_publico: 'Servicio público', fijo: 'Cargo fijo',
  demanda_punta: 'Demanda en punta', potencia_suministrada: 'Potencia suministrada', impuesto: 'Impuesto', otro_documentado: 'Otro cargo documentado',
};

export const taxNames: Record<ComponentDetail['tax_basis'], string> = { neto: 'Neto', impuesto_incluido: 'Impuesto incluido', impuesto_separado: 'Impuesto separado' };
export const unitNames: Record<ComponentDetail['unit'], string> = { kWh: 'kWh', kW: 'kW', cycle: 'Ciclo', CLP: 'CLP' };
export const roundingNames: Record<string, string> = { ROUND_HALF_UP: 'Al más cercano, con empates lejos de cero', ROUND_HALF_EVEN: 'Al más cercano, con empates al par', ROUND_DOWN: 'Hacia cero', ROUND_UP: 'Alejándose de cero' };
export const relationNames: Record<string, string> = { current_cycle: 'Del ciclo', outside_cycle: 'Fuera del ciclo', unknown: 'Sin determinar' };
export const executionNames = { completado: 'Ejecución completada', fallido: 'Ejecución fallida' };
export const temporalNames = { en_curso: 'Ciclo en curso', cerrado: 'Ciclo cerrado' };
export const sufficiencyNames = { completo: 'Evidencia completa', parcial: 'Evidencia parcial', no_calculable: 'No calculable' };

export function cycleDate(value: string, timezone: string, includeTime = false): string {
  return new Intl.DateTimeFormat('es-CL', { timeZone: timezone, day: '2-digit', month: 'short', year: 'numeric',
    ...(includeTime ? {hour:'2-digit',minute:'2-digit',hourCycle:'h23' as const} : {}) }).format(new Date(value));
}

export function cycleBoundary(value:string, other:string, timezone:string):string {
  return cycleDate(value,timezone,cycleDate(value,timezone)===cycleDate(other,timezone));
}

export const weekdayNames = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Name a calendar month (1 to 12), capitalized for lists. */
export function monthName(month: number): string {
  const name = new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', month: 'long' }).format(new Date(Date.UTC(2000, month - 1, 1)));
  return name[0].toUpperCase() + name.slice(1);
}

/** Read a YYYY-MM reference as month and year. */
export function monthText(month: string): string {
  return `${monthName(Number(month.slice(5)))} de ${month.slice(0, 4)}`;
}

/** Read a civil date without moving it to another timezone. */
export function dateText(date: string): string {
  return new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T00:00:00Z`));
}
