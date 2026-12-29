/** Readable date and time that keeps the exact received instant in its title and machine value. */
'use client';
import { useContext } from 'react';
import { fullInstant } from '../lib/visual';
import { BuildingTime } from './buildingTime';

/** Show an instant in the given zone or in the building's; universal time is labelled when neither is known. */
export function Instant({ value, timezone }: { value: string; timezone?: string }) {
  const building = useContext(BuildingTime).timezone;
  const zone = timezone ?? building ?? undefined;
  return <time dateTime={value} title={value}>{fullInstant(value, zone)}{!zone && ' (hora universal)'}</time>;
}
