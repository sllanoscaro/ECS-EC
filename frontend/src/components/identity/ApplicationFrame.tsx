/** Responsive application shell and actual building-time context, populated after hydration. */
"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Navigation, type NavigationLink } from './Navigation';
import { Icon } from './Icon';
import { useSession } from './SessionProvider';
import { BuildingTime } from '../buildingTime';
import { timezoneLabel } from '../fields/timezone';
export { useBuildingTimezone } from '../buildingTime';
/** Show one grey clock with the building's time and the name of its zone. */
function FooterClock({ timezone }: { timezone: string | null }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const timer = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(timer); }, []);
  if (!timezone || !now) return null;
  const time = new Intl.DateTimeFormat('es-CL', { timeZone: timezone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now);
  return <span>Hora actual <time dateTime={now.toISOString()}>{time}</time><span className="clock-zone"> · {timezoneLabel(timezone)}</span></span>;
}
/** Keep desktop collapse and keyboard-dismissable mobile navigation distinct, with one shared footer. */
export function ApplicationFrame({ children, links }: { children: ReactNode; links: NavigationLink[] }) {
  const { status } = useSession();
  const pathname = usePathname();
  const isLogin = pathname?.replace(/\/$/, '') === '/ingreso';
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileViewport, setMobileViewport] = useState(false);
  const [timezone, setTimezone] = useState<string | null>(null);
  const buildingTime = useMemo(() => ({ timezone, publish: setTimezone }), [timezone]);
  const menu = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const contentMotion = useRef<Animation | null>(null);
  const previousLeft = useRef<number | null>(null);
  /** Reflow to the final width once, then translate the content without resizing its charts each frame. */
  function toggleSidebar() {
    const animate = window.matchMedia('(min-width:901px) and (prefers-reduced-motion:no-preference)').matches;
    previousLeft.current = animate && content.current ? content.current.getBoundingClientRect().left : null;
    setCollapsed(value => !value);
  }
  useLayoutEffect(() => {
    const left = previousLeft.current;
    previousLeft.current = null;
    contentMotion.current?.cancel();
    if (left === null || !content.current || typeof content.current.animate !== 'function') return;
    const delta = left - content.current.getBoundingClientRect().left;
    contentMotion.current = content.current.animate([{ transform: `translateX(${delta}px)` }, { transform: 'translateX(0)' }],
      { duration:240, easing:'cubic-bezier(0.16,1,0.3,1)' });
  }, [collapsed]);
  useEffect(() => () => { contentMotion.current?.cancel(); }, []);
  useEffect(() => { if (status !== 'authenticated') { setTimezone(null); setMobileOpen(false); } }, [status]);
  useEffect(() => {
    const media = window.matchMedia('(max-width:900px)');
    /** Keep a closing mobile panel inert even while its exit transition remains visible. */
    function updateViewport() { contentMotion.current?.cancel(); previousLeft.current = null; setMobileViewport(media.matches); if (!media.matches) setMobileOpen(false); }
    updateViewport();
    media.addEventListener('change', updateViewport);
    return () => media.removeEventListener('change', updateViewport);
  }, []);
  /** Restore focus to the mobile disclosure after keyboard dismissal. */
  function closeMenu() { setMobileOpen(false); menu.current?.focus(); }
  // The public login owns a centered canvas at every session state, including hydration.
  if (isLogin) return <div className="login-frame"><a className="skip-link" href="#login-content">Ir al contenido</a>{children}<footer className="login-footer">ECS-EC · Electro Conforma</footer></div>;
  return <BuildingTime.Provider value={buildingTime}><div className={`app-frame ${collapsed ? 'shell--collapsed' : ''}`} data-mobile-open={mobileOpen} onKeyDown={event => { if (event.key === 'Escape' && mobileOpen) closeMenu(); }}>
    <a className="skip-link" href="#page-content">Ir al contenido</a>
    <header className="mobile-header"><button ref={menu} type="button" className="icon-button" aria-label={mobileOpen ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={mobileOpen} aria-controls="app-navigation" onClick={() => setMobileOpen(value => !value)}><Icon name="menu" /></button><span>Electro Conforma</span></header>
    <button className="menu-backdrop" aria-label="Cerrar menú" aria-hidden={!mobileOpen} disabled={!mobileOpen} onClick={closeMenu} tabIndex={-1} />
    <aside id="app-navigation" inert={mobileViewport && !mobileOpen}><Navigation links={links} collapsed={collapsed} toggle={toggleSidebar} close={() => setMobileOpen(false)} /></aside>
    <div ref={content} className="page-column"><div id="page-content" tabIndex={-1}>{children}</div><footer className="app-footer"><span>ECS-EC · Electro Conforma</span>{status === 'authenticated' && <FooterClock timezone={timezone} />}</footer></div>
  </div></BuildingTime.Provider>;
}
