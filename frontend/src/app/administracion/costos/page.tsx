/** Static004 administrative shell, sharing006 session/navigation and the same application. */
import { CostsView } from "../../../components/costs/CostsView";

/** Present explicit administrative operations only after the current session guard approves access. */
export default function CostsAdministrationPage() {
  return <main className="admin-page admin-costs">
    <header className="admin-heading"><h1>Configuración de costos</h1>
    </header>
    <CostsView administrative />
  </main>;
}
