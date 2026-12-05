/** Static004 administrative shell, sharing006 session/navigation and the same application. */
import { CostsView } from "../../../components/costs/CostsView";

/** Present explicit administrative operations only after the current session guard approves access. */
export default function CostsAdministrationPage() {
  return <main className="admin-page">
    <header className="admin-heading"><h1>Configuración de costos</h1>
      <p>Administra el suministro general, la tarifa BT4.3 y los ciclos de cálculo.</p>
    </header>
    <CostsView administrative />
  </main>;
}
