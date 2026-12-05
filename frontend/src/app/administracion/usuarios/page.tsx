/** Static administrative shell; its guarded client loads current private data only at runtime. */
import { AccountAdministration } from "../../../components/identity/AccountAdministration";

/** Present account management without user data in the exported HTML. */
export default function AccountsPage() {
  return <main className="admin-page">
    <header className="admin-heading"><h1>Usuarios</h1>
      <p>Administra las cuentas, sus perfiles de acceso y el estado de cada usuario.</p>
    </header>
    <AccountAdministration />
  </main>;
}
