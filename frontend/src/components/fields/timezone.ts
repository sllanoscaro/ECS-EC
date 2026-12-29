/** Everyday names for the timezones the server stores by identifier. */
const names: Record<string, string> = {
  'America/Santiago': 'Chile continental', 'America/Punta_Arenas': 'Magallanes', 'America/Coyhaique': 'Aysén',
  'Pacific/Easter': 'Isla de Pascua', 'Etc/UTC': 'Hora universal', UTC: 'Hora universal',
};
const regions: Record<string, string> = {
  Africa: 'África', America: 'América', Antarctica: 'Antártica', Arctic: 'Ártico', Asia: 'Asia', Atlantic: 'Atlántico',
  Australia: 'Australia', Europe: 'Europa', Indian: 'Índico', Pacific: 'Pacífico',
};

/** Name a timezone by its place instead of its identifier. */
export function timezoneLabel(zone: string): string {
  if (names[zone]) return names[zone];
  const [region, ...place] = zone.split('/');
  return place.length ? `${place.at(-1)!.replaceAll('_', ' ')} (${regions[region] ?? region})` : zone;
}

function known(zone: string): boolean {
  try { new Intl.DateTimeFormat('es', { timeZone: zone }); return true; } catch { return false; }
}

let options: { chile: string[]; others: string[] } | null = null;
/** Offer the zones used in Chile first; the rest follow in alphabetical order. */
export function timezoneOptions() {
  if (!options) {
    const chile = ['America/Santiago', 'America/Coyhaique', 'America/Punta_Arenas', 'Pacific/Easter'].filter(known);
    options = { chile, others: Intl.supportedValuesOf('timeZone').filter(zone => !chile.includes(zone))
      .sort((a, b) => timezoneLabel(a).localeCompare(timezoneLabel(b), 'es')) };
  }
  return options;
}
