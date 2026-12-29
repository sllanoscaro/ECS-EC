/** Usual answers for cost forms; every list still accepts another value where the documents may differ. */
import type { ComponentDetail } from '../../lib/api/costs';
import { chargeNames } from './presentation';

const same = (value: string) => ({ value, label: value });

export const distributorOptions = ['CGE', 'Chilquinta', 'Coelcha', 'Compañía Eléctrica del Litoral', 'Coopelan', 'Copelec', 'Edecsa', 'Edelaysén', 'Edelmag',
  'EEPA (Puente Alto)', 'Empresa Eléctrica de Colina', 'Enel Distribución', 'Frontel', 'Luz Linares', 'Luz Osorno', 'Luz Parral', 'Saesa'].map(same);
export const boundaryOptions = ['Fechas de lectura de la boleta', 'Límites efectivos documentados', 'Límites efectivos declarados en boleta'].map(same);
export const roundingOptions = [{ value: '1', label: 'Pesos enteros' }, { value: '10', label: 'Decenas de pesos' }, { value: '0.01', label: 'Centésimas de peso' }];

/** Name the calculated charges that a bill concept can be compared with. */
export function conceptOptions(components: readonly ComponentDetail[]) {
  return components.map(item => ({ value: item.code, label: components.filter(other => other.kind === item.kind).length > 1 ? `${chargeNames[item.kind]} (${item.code})` : chargeNames[item.kind] }));
}

/** Constraints shared by the complete editors, which save numbers exactly as typed. */
export const decimalInput = { inputMode: 'decimal', pattern: '\\d+(\\.\\d+)?', title: 'Use punto decimal y no separe los miles. Por ejemplo, 1250.5.' } as const;
export const signedDecimalInput = { ...decimalInput, pattern: '-?\\d+(\\.\\d+)?' } as const;
export const codeInput = { pattern: '[a-z][a-z0-9_.:\\-]{0,99}', title: 'Empiece con una letra minúscula. Puede usar números, puntos y guiones, sin espacios ni tildes.' } as const;
