/** Runtime-only account administration, with cleanup and stale-response protection on session changes. */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { identityApi, type AccountDraft, type AccountMode, type AccountView } from "../../lib/api/identity";
import { subscribePrivateCleanup, type Activity } from "../../lib/api/session";
import { AccountForm } from "./AccountForm";
import { AccountTable } from "./AccountTable";
import { Icon } from "./Icon";
import { SessionGuard, useSession } from "./SessionProvider";

/** Fetch/list/edit only while current normal permissions permit it; never populate static HTML. */
export function AccountAdministration() {
  const { status: sessionStatus, session, viewVersion, invalidate } = useSession();
  const [items, setItems] = useState<AccountView[]>([]);
  const [selected, setSelected] = useState<AccountView>();
  const [mode, setMode] = useState<AccountMode>("create");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const sequence = useRef(0);
  const previousFilters = useRef<string | null>(null);
  const editor = useRef<HTMLElement>(null);
  const authorized = sessionStatus === "authenticated" && !!session?.permissions.includes("identity.accounts.read");

  const load = useCallback(async (cursor?: string, activity: Activity = "interactive") => {
    /** Preserve the user's chosen filters while rejecting responses from earlier filters or sessions. */
    const request = ++sequence.current;
    setBusy(true); setError("");
    try {
      const result = await identityApi.list({ role, status, cursor }, activity);
      if (request === sequence.current) { setItems(result.items); setNext(result.next_cursor); }
    } catch (failure) { if (request === sequence.current) setError(failure instanceof Error ? failure.message : "No se pudieron cargar las cuentas."); }
    finally { if (request === sequence.current) setBusy(false); }
  }, [role, status]);

  useEffect(() => {
    /** Clear private rows/selection synchronously when the session provider invalidates a view. */
    return subscribePrivateCleanup(() => { sequence.current += 1; setItems([]); setSelected(undefined); setNext(null); setConfirmation(""); });
  }, []);
  useEffect(() => {
    /** Navigation/filter changes are interactive; reloading rows after an identity change is background. */
    if (authorized) {
      const signature = `${role}:${status}`;
      const activity = previousFilters.current === null || previousFilters.current !== signature ? "interactive" : "background";
      previousFilters.current = signature;
      void load(undefined, activity);
    }
    return () => { sequence.current += 1; };
  }, [authorized, load, role, status, viewVersion]);

  async function save(draft: AccountDraft) {
    /** Use the current received revision; own effective changes clear context and require reentry. */
    setConfirmation("");
    const row = mode === "create" ? await identityApi.create(draft) : mode === "edit" ? await identityApi.update(selected!, draft) : await identityApi.reset(selected!, draft);
    if (row.id === session?.account.id && row.revision !== selected?.revision) { invalidate(); window.location.assign("/ingreso/"); return; }
    setSelected(row); setMode("edit"); setConfirmation("Cambio confirmado."); await load();
  }
  async function reloadSelected() {
    /** Explicitly reload a conflicted revision before another edit; never retry an ambiguous write automatically. */
    if (selected) { try { setSelected(await identityApi.get(selected.id)); } catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo recargar."); } }
  }
  return <SessionGuard permission="identity.accounts.read">
    <section className="panel" aria-labelledby="accounts-title">
      <div className="admin-toolbar">
        <h2 id="accounts-title">Cuentas registradas</h2>
        <button id="new-account" className="primary-button" onClick={() => {
          setSelected(undefined); setMode("create"); setConfirmation(""); editor.current?.focus();
        }}>Nueva cuenta</button>
      </div>
      <div className="admin-fields admin-account-filters">
        <label>Filtrar perfil<select id="accounts-role" value={role} onChange={(event) => setRole(event.target.value)}><option value="">Todos</option><option value="operador">Operador</option><option value="administrador_tecnico">Administrador técnico</option></select></label>
        <label>Filtrar estado<select id="accounts-status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Todos</option><option value="active">Activo</option><option value="inactive">Inactivo</option></select></label>
      </div>
      <AccountTable items={items} busy={busy} error={error} selfId={session?.account.id ?? ""} select={(account, reset) => {
        setSelected(account); setMode(reset ? "reset" : "edit"); setConfirmation(""); editor.current?.focus();
      }} />
      {next && <div className="admin-actions"><button onClick={() => void load(next)}>Página siguiente</button></div>}
    </section>
    <section className="panel admin-account-editor" ref={editor} tabIndex={-1} aria-labelledby="account-editor-title">
      {confirmation && <p className="notice admin-success" role="status">{confirmation}</p>}
      <AccountForm key={`${selected?.id ?? "new"}:${selected?.revision ?? 0}:${mode}`} account={selected} mode={mode} save={save} />
      {selected && <div className="admin-actions"><button onClick={reloadSelected}><Icon name="refresh" size={16} />Recargar cuenta</button></div>}
    </section>
  </SessionGuard>;
}
