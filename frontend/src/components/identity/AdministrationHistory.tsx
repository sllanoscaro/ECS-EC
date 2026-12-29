/** Read-only audit009 projection in building time, with filters, cutoff and runtime permission checks. */
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { identityApi, type AdministrationEntry } from "../../lib/api/identity";
import { notificationsApi } from "../../lib/api/notifications";
import { subscribePrivateCleanup, type Activity } from "../../lib/api/session";
import { useInstallationTimezone } from "../buildingTime";
import { InstantField } from "../fields/InstantField";
import { SelectOrOther } from "../fields/SelectOrOther";
import { Instant } from "../Instant";
import { actionLabel, actionOptions, processLabel, reasonText, resultLabels, targetLabel } from "./auditLabels";
import { SessionGuard, useSession } from "./SessionProvider";

const resultTones: Record<string, string> = { denied: "status--error", rejected: "status--warning" };

const noFilters = { from: "", to: "", action: "", result: "", actor_id: "", target_id: "" };
const recordCode = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
type Named = { id: string; name: string };

/** Load the names that replace codes in filters and rows; without them the history still works. */
async function readNames(): Promise<{ accounts: Named[]; rules: Named[] }> {
  async function all<T>(read: (cursor?: string) => Promise<{ items: readonly T[]; next_cursor: string | null }>, name: (item: T) => Named) {
    const found: Named[] = [];
    let cursor: string | undefined;
    try {
      do { const page = await read(cursor); found.push(...page.items.map(name)); cursor = page.next_cursor ?? undefined; } while (cursor);
    } catch { /* Keep whatever was read. */ }
    return found;
  }
  const [accounts, rules] = await Promise.all([
    all(cursor => identityApi.list({ cursor }), account => ({ id: account.id, name: account.email })),
    all(cursor => notificationsApi.rules({ cursor }), rule => ({ id: rule.id, name: rule.config.name })),
  ]);
  return { accounts, rules };
}

/** Render stable trusted actors and safe target/result references; never original payloads or edit/delete controls. */
export function HistoryTable({ items, names = new Map() }: { items: AdministrationEntry[]; names?: ReadonlyMap<string, string> }) {
  if (!items.length) return <p className="empty-state">No hay registros en este período.</p>;
  return <>
    <p className="history-scroll-hint section-description">Desplaza la tabla para ver quién hizo la acción y sobre qué registro.</p>
    <div className="table-scroll" role="region" aria-labelledby="history-caption" tabIndex={0}><table className="record-table record-table--top history-table"><caption id="history-caption" className="sr-only">Historial administrativo</caption>
      <thead><tr><th scope="col">Fecha</th><th scope="col">Acción</th><th scope="col">Resultado</th><th scope="col">Realizada por</th><th scope="col">Registro afectado</th><th scope="col">Detalle</th></tr></thead>
      <tbody>{items.map((entry) => <tr key={entry.id}>
        <td><Instant value={entry.occurred_at} /></td>
        <td>{actionLabel(entry.action)}</td>
        <td><span className={`status ${resultTones[entry.result] ?? ""}`}>{resultLabels[entry.result] ?? entry.result}</span>{reasonText(entry.reason_code) && <span className="reference">{reasonText(entry.reason_code)}</span>}</td>
        <td>{entry.actor.kind === "process" ? processLabel(entry.actor.process_code) : entry.actor.kind === "account" ? names.get(entry.actor.account_id ?? "") ?? "Cuenta no disponible" : "Sin iniciar sesión"}</td>
        <td>{targetLabel(entry.target.entity_type)}{names.has(entry.target.id ?? "") && <span className="reference">{names.get(entry.target.id!)}</span>}{entry.target.revision !== null && <span className="reference">Revisión {entry.target.revision}</span>}</td>
        <td><details className="cost-inline-details"><summary>Ver códigos</summary><dl className="history-codes">
          <dt>Acción</dt><dd>{entry.action}</dd><dt>Motivo</dt><dd>{entry.reason_code}</dd>
          {entry.actor.account_id && <><dt>Cuenta</dt><dd>{entry.actor.account_id}</dd></>}{entry.actor.process_code && <><dt>Proceso</dt><dd>{entry.actor.process_code}</dd></>}
          {entry.target.id && <><dt>Registro</dt><dd>{entry.target.id}</dd></>}<dt>Operación</dt><dd>{entry.operation_ref}</dd></dl></details></td>
      </tr>)}</tbody>
    </table></div>
  </>;
}

/** Fetch only after current admin permission; stale or invalidated responses cannot refill private history. */
export function AdministrationHistory() {
  const { status, session } = useSession();
  const [items, setItems] = useState<AdministrationEntry[]>([]);
  const [filters, setFilters] = useState(noFilters);
  const [known, setKnown] = useState<{ accounts: Named[]; rules: Named[] }>({ accounts: [], rules: [] });
  const timezone = useInstallationTimezone() ?? "America/Santiago";
  const [applied, setApplied] = useState<Record<string, string>>({});
  const [cursor, setCursor] = useState<string | null>(null);
  const [cutoff, setCutoff] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState("");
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
    /** Erase all private rows before tab/session revalidation and invalidate pending responses. */
    return subscribePrivateCleanup(() => {
      sequence.current += 1; setItems([]); setCursor(null); setCutoff(""); setApplied({});
      setFilters(noFilters); setKnown({ accounts: [], rules: [] });
    });
  }, []);
  useEffect(() => {
    /** First navigation is interactive; automatic tab/session revalidation never renews idle time. */
    if (permitted) {
      const activity = initialNavigation.current ? "interactive" : "background";
      initialNavigation.current = false;
      void load({}, undefined, activity);
    }
    let active = true;
    if (permitted) void readNames().then(value => { if (active) setKnown(value); });
    return () => { active = false; sequence.current += 1; };
  }, [permitted]);

  function submit(event: FormEvent) {
    /** The server needs both ends of the period or neither, and dates in building time. */
    event.preventDefault();
    if (Boolean(filters.from) !== Boolean(filters.to)) { setInvalid("Complete las dos fechas o deje ambas vacías."); return; }
    if (filters.from && Date.parse(filters.from) >= Date.parse(filters.to)) { setInvalid("La fecha Desde debe ser anterior a Hasta."); return; }
    setInvalid(""); setApplied(filters); void load(filters);
  }
  const names = new Map([...known.accounts, ...known.rules].map(item => [item.id, item.name]));
  return <SessionGuard permission="administration.history.read">
    <form className="panel admin-form admin-form--filters" aria-labelledby="history-filters-title" onSubmit={submit}>
      <h2 id="history-filters-title">Filtros de consulta</h2>
      <fieldset>
        <p>Las fechas usan la hora del edificio. Sin fechas, se muestran las últimas 24 horas.</p>
        <InstantField label="Desde" timezone={timezone} value={filters.from} onChange={from => setFilters(old => ({ ...old, from }))} /><InstantField label="Hasta" timezone={timezone} value={filters.to} onChange={to => setFilters(old => ({ ...old, to }))} />
        <label>Acción<select id="history-action" value={filters.action} onChange={(event) => setFilters({ ...filters, action: event.target.value })}><option value="">Todas</option>{actionOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label>Resultado<select id="history-result" value={filters.result} onChange={(event) => setFilters({ ...filters, result: event.target.value })}><option value="">Todos</option>{Object.entries(resultLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Realizada por<select id="history-actor" value={filters.actor_id} onChange={(event) => setFilters({ ...filters, actor_id: event.target.value })}><option value="">Todas las cuentas</option>{known.accounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <SelectOrOther id="history-target" label="Registro afectado" value={filters.target_id} empty="Todos" otherOption="Otro registro, por código" otherLabel="Código del registro" pattern={recordCode} maxLength={36}
          options={[...known.accounts.map(item => ({ value: item.id, label: `Cuenta: ${item.name}` })), ...known.rules.map(item => ({ value: item.id, label: `Regla: ${item.name}` }))]}
          placeholder="Ej. 3f2b8c1e-7a4d-4c9b-9e21-5d6f7a8b9c0d" title="Copie el código del registro desde «Ver códigos» en la tabla." onChange={target_id => setFilters(old => ({ ...old, target_id }))} />
      </fieldset>
      {invalid && <p className="notice notice--error" role="alert">{invalid}</p>}
      <div className="actions"><button id="history-submit" className="primary-button" disabled={busy}>Consultar historial</button></div>
    </form>
    <section className="panel history-results" aria-labelledby="history-entries-title">
      <div className="admin-toolbar"><h2 id="history-entries-title">Registro de acciones</h2>
        {cutoff && <p className="admin-meta">Corte de consulta: <Instant value={cutoff} /></p>}
      </div>
      {busy ? <p className="loading-state" role="status">Cargando historial…</p> : error ? <p className="notice notice--error" role="alert">{error}</p> : <HistoryTable items={items} names={names} />}
      {cursor && <div className="pager"><button onClick={() => void load(applied, cursor)}>Página siguiente</button></div>}
    </section>
  </SessionGuard>;
}
