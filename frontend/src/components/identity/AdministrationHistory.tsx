/** Read-only audit009 projection with explicit UTC, filters, cutoff and runtime permission checks. */
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { identityApi, type AdministrationEntry } from "../../lib/api/identity";
import { subscribePrivateCleanup, type Activity } from "../../lib/api/session";
import { SessionGuard, useSession } from "./SessionProvider";

const results: Record<AdministrationEntry["result"], { label: string; tone: string }> = {
  allowed: { label: "Permitido", tone: "positive" },
  denied: { label: "Denegado", tone: "negative" },
  rejected: { label: "Rechazado", tone: "warning" },
};

/** Render stable trusted actors and safe target/result references; never original payloads or edit/delete controls. */
export function HistoryTable({ items }: { items: AdministrationEntry[] }) {
  if (!items.length) return <p className="empty-state">No hay registros en este período.</p>;
  return <>
    <p className="admin-scroll-hint section-description">Desplaza la tabla para ver el actor, el destino y la referencia.</p>
    <div className="table-scroll admin-table-scroll" role="region" aria-labelledby="history-caption" tabIndex={0}>
      <table className="admin-table admin-history-table"><caption id="history-caption" className="sr-only">Historial administrativo · UTC</caption>
        <thead><tr><th scope="col">Fecha (UTC)</th><th scope="col">Acción</th><th scope="col">Resultado</th><th scope="col">Actor</th><th scope="col">Destino</th><th scope="col">Referencia</th></tr></thead>
        <tbody>{items.map((entry) => {
          const [date, time] = new Date(entry.occurred_at).toISOString().split("T");
          const result = results[entry.result];
          return <tr key={entry.id}>
            <td><time dateTime={entry.occurred_at} title={entry.occurred_at}>{date}<span className="admin-cell-detail">{time.slice(0, -1)}</span></time></td>
            <td className="admin-audit-action">{entry.action}</td>
            <td><span className="admin-status" data-tone={result.tone} title={entry.result}>{result.label}</span><span className="admin-cell-detail">{entry.reason_code}</span></td>
            <td>{entry.actor.kind === "process" ? `Proceso: ${entry.actor.process_code}` : entry.actor.kind === "account" ? <>Cuenta<span className="admin-cell-detail">{entry.actor.account_id}</span></> : "No autenticado"}</td>
            <td>{entry.target.module} / {entry.target.entity_type}<span className="admin-cell-detail">{entry.target.id ?? "Sin objeto"}</span><span className="admin-cell-detail">Revisión {entry.target.revision ?? "No aplica"}</span></td>
            <td className="admin-reference">{entry.operation_ref}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </>;
}

/** Fetch only after current admin permission; stale or invalidated responses cannot refill private history. */
export function AdministrationHistory() {
  const { status, session, viewVersion } = useSession();
  const [items, setItems] = useState<AdministrationEntry[]>([]);
  const [filters, setFilters] = useState({ from: "", to: "", action: "", result: "", actor_id: "", target_id: "" });
  const [applied, setApplied] = useState<Record<string, string>>({});
  const [cursor, setCursor] = useState<string | null>(null);
  const [cutoff, setCutoff] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const initialNavigation = useRef(true);
  const permitted = status === "authenticated" && !!session?.permissions.includes("administration.history.read");

  async function load(values: Record<string, string>, next?: string, activity: Activity = "interactive") {
    /** Keep one filter/cutoff continuation and distinguish network failure from an empty audit result. */
    const request = ++sequence.current;
    setBusy(true); setError("");
    try {
      const page = await identityApi.history({ ...values, ...(next ? { cursor: next } : {}) }, activity);
      if (request === sequence.current) { setItems(page.items); setCursor(page.next_cursor); setCutoff(page.cutoff_at); }
    } catch (failure) { if (request === sequence.current) setError(failure instanceof Error ? failure.message : "No se pudo consultar el historial."); }
    finally { if (request === sequence.current) setBusy(false); }
  }

  useEffect(() => {
    /** Erase private rows and invalidate pending responses when the session changes. */
    return subscribePrivateCleanup(() => {
      sequence.current += 1; setItems([]); setCursor(null); setCutoff(""); setApplied({});
      setFilters({ from: "", to: "", action: "", result: "", actor_id: "", target_id: "" });
    });
  }, []);
  useEffect(() => {
    /** First navigation is interactive; automatic tab/session revalidation never renews idle time. */
    if (permitted) {
      const activity = initialNavigation.current ? "interactive" : "background";
      initialNavigation.current = false;
      void load({}, undefined, activity);
    }
    return () => { sequence.current += 1; };
  }, [permitted, viewVersion]);

  function submit(event: FormEvent) {
    /** Treat date inputs explicitly as UTC, rather than the browser's implicit local timezone. */
    event.preventDefault();
    const values: Record<string, string> = { ...filters };
    for (const name of ["from", "to"]) { if (values[name]) values[name] = new Date(values[name]+"Z").toISOString(); }
    setApplied(values); void load(values);
  }
  return <SessionGuard permission="administration.history.read">
    <form className="panel admin-editor" aria-labelledby="history-filters-title" onSubmit={submit}>
      <h2 id="history-filters-title">Filtros de consulta</h2>
      <div className="admin-fields admin-history-filters">
        <label>Desde (UTC)<input type="datetime-local" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></label>
        <label>Hasta (UTC)<input type="datetime-local" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></label>
        <label>Acción<input value={filters.action} onChange={(event) => setFilters({ ...filters, action: event.target.value })} /></label>
        <label>Resultado<select id="history-result" value={filters.result} onChange={(event) => setFilters({ ...filters, result: event.target.value })}><option value="">Todos</option>{Object.entries(results).map(([value, result]) => <option key={value} value={value}>{result.label}</option>)}</select></label>
        <label>UUID del actor<input value={filters.actor_id} onChange={(event) => setFilters({ ...filters, actor_id: event.target.value })} /></label>
        <label>UUID del destino<input value={filters.target_id} onChange={(event) => setFilters({ ...filters, target_id: event.target.value })} /></label>
      </div>
      <div className="admin-actions"><button id="history-submit" className="primary-button" disabled={busy}>Consultar historial</button></div>
    </form>
    <section className="panel admin-history-results" aria-labelledby="history-entries-title">
      <div className="admin-toolbar"><h2 id="history-entries-title">Registro de acciones</h2>
        {cutoff && <p className="admin-meta">Corte de consulta (UTC) <time dateTime={cutoff}>{new Date(cutoff).toISOString()}</time></p>}
      </div>
      {busy ? <p className="loading-state" role="status">Cargando historial…</p> : error ? <p className="notice notice--error" role="alert">{error}</p> : <HistoryTable items={items} />}
      {cursor && <div className="admin-actions"><button onClick={() => void load(applied, cursor)} disabled={busy}>Página siguiente</button></div>}
    </section>
  </SessionGuard>;
}
