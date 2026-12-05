/** Static administrative source editor shell, integrated with006's Spanish navigation. */
import { ConsumptionAdministration } from "../../../components/consumption/ConsumptionAdministration";

/** Render only the guarded runtime editor; the HTML contains no installation configuration. */
export default function ConsumptionConfigurationPage() {
  return <main className="admin-page">
    <header className="admin-heading"><h1>Fuentes de consumo</h1>
      <p>Configura los medidores por categoría y el origen de la energía total del edificio.</p>
    </header>
    <ConsumptionAdministration />
  </main>;
}
