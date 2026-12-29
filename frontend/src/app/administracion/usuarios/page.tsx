/** Static administrative shell; its guarded client loads current private data only at runtime. */
import { AccountAdministration } from "../../../components/identity/AccountAdministration";

/** Present account management without user data in the exported HTML. */
export default function AccountsPage() { return <main><h1>Usuarios</h1><p className="page-lead">Administra las cuentas, sus perfiles de acceso y el estado de cada usuario.</p><AccountAdministration /></main>; }
