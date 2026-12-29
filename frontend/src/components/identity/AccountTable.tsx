/** Approved administrative table; no password, hash, digest or deletion action is ever rendered. */
"use client";

import type { AccountView } from "../../lib/api/identity";

/** Show distinct loading/empty/error states and route actions through the parent's current revision. */
export function AccountTable({ items, busy, error, selfId, selectedId, select }: { items: AccountView[]; busy: boolean; error: string; selfId: string; selectedId?: string; select: (account: AccountView, reset: boolean) => void }) {
  if (busy) return <p role="status">Cargando cuentas…</p>;
  if (error) return <p role="alert">{error}</p>;
  if (!items.length) return <p className="empty-state">No hay cuentas con estos filtros.</p>;
  return <div className="table-scroll"><table className="record-table"><caption>Cuentas registradas</caption><thead><tr><th>Correo</th><th>Perfil</th><th>Estado</th><th>Renovación pendiente</th><th><span className="sr-only">Acciones</span></th></tr></thead><tbody>{items.map((account) => <tr key={account.id} data-selected={account.id === selectedId}>
    <td>{account.email}</td><td>{account.role === "operador" ? "Operador" : "Administrador técnico"}</td><td><span className={`status ${account.status === "active" ? "" : "status--off"}`}>{account.status === "active" ? "Activo" : "Inactivo"}</span></td><td>{account.must_change_password ? "Sí" : "No"}</td>
    <td><div className="actions"><button onClick={() => select(account, false)}>Editar</button>{account.id === selfId ? <a href="/cuenta/">Mi contraseña</a> : <button onClick={() => select(account, true)}>Restablecer contraseña</button>}</div></td>
  </tr>)}</tbody></table></div>;
}
