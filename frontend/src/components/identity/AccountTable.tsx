/** Approved administrative table; no password, hash, digest or deletion action is ever rendered. */
"use client";

import type { AccountView } from "../../lib/api/identity";

/** Show distinct loading/empty/error states and route actions through the parent's current revision. */
export function AccountTable({ items, busy, error, selfId, selectedId, select }: { items: AccountView[]; busy: boolean; error: string; selfId: string; selectedId?: string; select: (account: AccountView, reset: boolean) => void }) {
  if (busy) return <p className="loading-state" role="status">Cargando cuentas…</p>;
  if (error) return <p className="notice notice--error" role="alert">{error}</p>;
  if (!items.length) return <p className="empty-state">No hay cuentas con estos filtros.</p>;
  return <div className="table-scroll accounts-registry"><table className="record-table accounts-table" role="table"><caption className="sr-only">Cuentas registradas</caption>
    <thead><tr><th scope="col">Correo</th><th scope="col">Perfil</th><th scope="col">Estado</th><th scope="col">Renovación pendiente</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>
    <tbody role="rowgroup">{items.map((account) => <tr key={account.id} role="row" data-selected={account.id === selectedId}>
      <th scope="row" role="rowheader">{account.email}</th>
      <td role="cell"><span className="accounts-label" aria-hidden="true">Perfil</span>{account.role === "operador" ? "Operador" : "Administrador técnico"}</td>
      <td role="cell"><span className="accounts-label" aria-hidden="true">Estado</span><span className={`status ${account.status === "active" ? "" : "status--off"}`}>{account.status === "active" ? "Activo" : "Inactivo"}</span></td>
      <td role="cell"><span className="accounts-label" aria-hidden="true">Renovación pendiente</span>{account.must_change_password ? <span className="status status--warning">Sí</span> : "No"}</td>
      <td role="cell"><div className="actions"><button onClick={() => select(account, false)}>Editar</button>{account.id === selfId ? <a href="/cuenta/">Mi contraseña</a> : <button onClick={() => select(account, true)}>Restablecer contraseña</button>}</div></td>
    </tr>)}</tbody>
  </table></div>;
}
