/** Building timezone shared by the shell, the clock and every view that shows or asks for a time. */
'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { consumptionApi } from '../lib/api/consumption';
import { useSession } from './identity/SessionProvider';

export const BuildingTime = createContext<{ timezone: string | null; publish: (timezone: string) => void }>({ timezone: null, publish: () => {} });

/** Publish the API-provided timezone to the shared clock without inventing an installation default. */
export function useBuildingTimezone(timezone?: string) {
  const { publish } = useContext(BuildingTime);
  useEffect(() => { if (timezone) publish(timezone); }, [timezone, publish]);
}

/** Read the building timezone on views whose own data does not include it; unknown until it loads. */
export function useInstallationTimezone(): string | undefined {
  const { timezone, publish } = useContext(BuildingTime);
  const { status } = useSession();
  const [loaded, setLoaded] = useState<string>();
  useEffect(() => {
    // The shell clears the shared timezone until the session is confirmed.
    if (timezone || status !== 'authenticated') return;
    const controller = new AbortController();
    void consumptionApi.catalog(controller.signal).then(value => {
      if (!controller.signal.aborted && value.timezone) { setLoaded(value.timezone); publish(value.timezone); }
    }).catch(() => undefined);
    return () => controller.abort();
  }, [timezone, status, publish]);
  return timezone ?? loaded;
}
