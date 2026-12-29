/** Readable date and time that keeps the exact received instant in its title and machine value. */
import { fullInstant } from '../lib/visual';

/** Show an instant in the given zone, or in UTC and labelled as such when none applies. */
export function Instant({ value, timezone }: { value: string; timezone?: string }) {
  return <time dateTime={value} title={value}>{fullInstant(value, timezone)}{!timezone && ' UTC'}</time>;
}
