/** Fill the date and time controls, which show the building's local time instead of an exact instant. */
export function wall(instant: string | number, timeZone = 'America/Santiago'): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(new Date(instant)).replace(' ', 'T');
}
