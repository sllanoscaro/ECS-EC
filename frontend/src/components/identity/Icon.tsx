/** Small consistent stroke icons; decorative by default because controls carry text labels. */
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const paths: Record<string, string> = {
    mail: 'M3 5h18v14H3V5Zm0 0 9 7 9-7',
    dashboard: 'M4 20V12h3v8M11 20V7h3v13M18 20V3h3v17',
    consumption: 'M13 2 4 14h7l-1 8 10-13h-7l1-7Z',
    costs: 'M4 6c0-4 16-4 16 0s-16 4-16 0Zm0 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
    users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 4a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    history: 'M3 11a9 9 0 1 1 3 8M3 4v7h7M12 7v5l3 2',
    settings: 'M4 4h6v6H4zM14 14h6v6h-6zM14 4h6v6h-6zM4 14h6v6H4z',
    report: 'M5 3h9l5 5v13H5V3Zm9 0v6h5M8 13h8M8 17h6',
    sliders: 'M4 6h9m5 0h2M4 12h2m5 0h9M4 18h9m5 0h2M13 4v4h5V4zM6 10v4h5v-4zM13 16v4h5v-4z',
    plug: 'M9 2v6m6-6v6M6 8h12v3a6 6 0 0 1-12 0V8Zm6 9v5',
    bell: 'M6 9a6 6 0 0 1 12 0c0 6 2 8 2 8H4s2-2 2-8m4 12h4',
    sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
    moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z',
    monitor: 'M3 4h18v12H3zM8 20h8m-4-4v4',
    check: 'm5 12 5 5 9-10',
    plus: 'M12 5v14M5 12h14',
    account: 'M20 21a8 8 0 0 0-16 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    logout: 'M9 3H3v18h6M9 12h13m-5-5 5 5-5 5',
    collapse: 'm14 5-7 7 7 7', menu: 'M3 6h18M3 12h18M3 18h18',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v5m0-8v.25',
    refresh: 'M20 7a9 9 0 0 0-15-2L2 8m0-6v6h6M4 17a9 9 0 0 0 15 2l3-3m0 6v-6h-6',
    warning: 'M12 3 1 21h22L12 3Zm0 6v5m0 3v1',
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] ?? paths.settings} /></svg>;
}
