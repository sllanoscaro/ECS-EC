/** Full-calendar004 profile editor: immutable revisions, explicit documentary rules and saved/publication distinction. */
"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { financialApi, type SupplyDetail, type ProfileInput, type ProfileSegment, type Charge, type ProfilePage, type ProfileDetail } from "../../lib/api/costs";
import { readableDecimal } from "../../lib/visual";
import { chargeNames, cycleDate } from "./presentation";
import { useFinancialOperation } from "./useFinancialOperation";

const kinds: Charge['kind'][] = ["energia", "transmision", "servicio_publico", "fijo", "potencia_suministrada", "demanda_punta", "impuesto", "otro_documentado"];

const taxBases = { neto: "Neto", impuesto_incluido: "Impuesto incluido", impuesto_separado: "Impuesto separado" } as const;
const roundingModes = { ROUND_HALF_UP: "Al más cercano, con empates lejos de cero", ROUND_HALF_EVEN: "Al más cercano, con empates al par",
  ROUND_DOWN: "Hacia cero", ROUND_UP: "Alejándose de cero" } as const;

/** Display the published unit price or tax factor without rounding the stored decimal. */
function publishedRate(charge: Charge): string {
  if (charge.unit_price === null) return "Sin precio";
  const value = readableDecimal(charge.unit_price);
  if (charge.kind === "impuesto") return `${value} por peso gravado`;
  return `${value} CLP/${charge.quantity_unit === "cycle" ? "ciclo" : charge.quantity_unit}`;
}

/** Keep each group of draft fields mounted and open new, unfinished groups for entry. */
function ProfileFields({ id, title, initiallyOpen, children }: { id: string; title: string; initiallyOpen: boolean; children: ReactNode }) {
  const [expanded, setExpanded] = useState(initiallyOpen);
  return <details className="admin-profile-group" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary id={id}>{title}</summary><fieldset aria-labelledby={id}>{children}</fieldset>
  </details>;
}

/** Start an explicitly incomplete draft, with no fictional source, price, initial date or normative calendar. */
function emptyProfile(supply: SupplyDetail): ProfileInput {
  return { supply_id: supply.id, expected_previous_version_id: null, tariff: "BT4.3", currency: "CLP", publication_state: "draft",
    timezone: "America/Santiago", source_refs: [], territory_conditions: "", required_kinds: ["energia", "transmision", "servicio_publico", "fijo", "demanda_punta", "potencia_suministrada"], segments: [] };
}

/** Return a blank structured segment; a user must confirm actual validity, sources, prices and policies. */
function emptySegment(): ProfileSegment {
  return { valid_from: "", valid_to: null, source_refs: [], historical_rule: "two_monthly_maxima_12_months_v1",
    peak_calendar: { version: "", months: [], weekdays: [], start_time: "18:00", end_time: "22:00", excluded_dates: [] },
    billing_month_policy: { version: "", mode: "documented_rule", source_refs: [], rule_id: "cycle_majority_days_v2" },
    rounding_policy: { precision: 50, quantum: "1", mode: "ROUND_HALF_UP", stage: "component" }, charges: [] };
}

/** Edit a complete copied calendar and append it against the latest saved revision, including drafts. */
export function ProfileEditor({ supply }: { supply: SupplyDetail }) {
  const [page, setPage] = useState<ProfilePage | null>(null);
  const [body, setBody] = useState<ProfileInput>(emptyProfile(supply));
  const [error, setError] = useState(false);
  const operation = useFinancialOperation();
  async function reload() {
    /** Explicit review replaces the draft only after a successful administrative read of current metadata. */
    try {
      const value = await financialApi.profiles(); setPage(value); setError(false);
      const latest = value.latest_version ?? value.items.find(item => item.id === value.latest_version_id);
      if (latest) {
        const { supply_id, tariff, currency, publication_state, timezone, source_refs, territory_conditions, required_kinds, segments } = latest;
        setBody({ supply_id, tariff, currency, publication_state, timezone, source_refs, territory_conditions, required_kinds, segments,
          expected_previous_version_id: value.latest_version_id });
      } else setBody(emptyProfile(supply));
    } catch { setError(true); }
  }
  useEffect(() => {
    /** Initial private load is scoped to this supply; no read publishes or recalculates a profile. */
    let active = true; const controller = new AbortController();
    void financialApi.profiles(controller.signal).then(value => {
      if (!active) return;
      setPage(value);
      const latest = value.latest_version ?? value.items.find(item => item.id === value.latest_version_id);
      if (latest) {
        const { supply_id, tariff, currency, publication_state, timezone, source_refs, territory_conditions, required_kinds, segments } = latest;
        setBody({ supply_id, tariff, currency, publication_state, timezone, source_refs, territory_conditions, required_kinds, segments,
          expected_previous_version_id: value.latest_version_id });
      }
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; controller.abort(); };
  }, [supply.id]);
  function copy(value: ProfileDetail) {
    /** Copy the complete historical calendar while keeping the latest saved predecessor for optimistic publication. */
    const { supply_id, tariff, currency, publication_state, timezone, source_refs, territory_conditions, required_kinds, segments } = value;
    setBody({ supply_id, tariff, currency, publication_state, timezone, source_refs, territory_conditions, required_kinds, segments,
      expected_previous_version_id: page?.latest_version_id ?? null });
  }
  async function moreProfiles() {
    /** Read the next signed historical page without changing the currently edited calendar or reviewed predecessor. */
    if (!page?.next_cursor) return;
    try { const next = await financialApi.profiles(undefined, page.next_cursor); setPage(old => old ? { ...old, items: [...old.items, ...next.items], next_cursor: next.next_cursor } : old); }
    catch { setError(true); }
  }
  function patch(value: Partial<ProfileInput>) { /** Retain the rest of the copied full-calendar draft. */ setBody(old => ({ ...old, ...value })); }
  function segment(index: number, value: Partial<ProfileSegment>) { /** Modify only the draft segment; published revisions stay immutable. */ patch({ segments: body.segments.map((item, i) => i === index ? { ...item, ...value } : item) }); }
  function charge(si: number, ci: number, value: Partial<Charge>) { /** Replace one draft charge without applying any financial calculation. */ segment(si, { charges: body.segments[si].charges.map((item, i) => i === ci ? { ...item, ...value } : item) }); }
  function references(value: string) { /** Parse documentary reference lines, preserving values rather than interpreting source text. */ return value.split("\n").filter(Boolean); }
  function submit(event: FormEvent) {
    /** Saving a draft or publication always appends a new complete revision with the reviewed predecessor. */
    event.preventDefault();
    const input: ProfileInput = { ...body, expected_previous_version_id: page?.latest_version_id ?? null,
      segments: body.segments.map(item => ({ ...item, charges: item.charges.map(fee => ({ ...fee,
        tax_codes: fee.tax_codes.map(code => code.trim()).filter(Boolean),
      })) })),
    };
    void operation.run(input, key => financialApi.saveProfile(input, key), () => { void reload(); });
  }
  if (!page) return <><h2 id="profile-title">Perfil BT4.3</h2>{error ? <p className="notice notice--error" role="alert">No se pudo cargar el perfil.<button onClick={() => { void reload(); }}>Reintentar perfiles</button></p> : <p className="loading-state" role="status">Cargando perfiles…</p>}</>;
  const latest = page.latest_version ?? page.items.find(item => item.id === page.latest_version_id);
  const published = page.selected_published_version ?? page.items.find(item => item.id === page.selected_published_version_id);
  return <><h2 id="profile-title">Perfil tarifario BT4.3</h2>
    <dl className="admin-supply-facts">
      <div><dt>Tarifa publicada</dt><dd id="published-profile" title={page.selected_published_version_id ?? undefined}>{published ? `Revisión ${published.revision}` : "Sin publicar"}</dd></div>
      <div><dt>Última revisión guardada</dt><dd id="latest-profile" title={page.latest_version_id ?? undefined}>{latest ? `${latest.revision} · ${latest.publication_state === "draft" ? "Borrador" : "Publicada"}` : "Sin revisiones"}</dd></div>
      {published && <div><dt>Condiciones territoriales</dt><dd>{published.territory_conditions}</dd></div>}
    </dl>
    {published && <details className="admin-version-history"><summary id="published-rates">Ver cargos y precios publicados</summary>
      {published.segments.map(item => <table key={item.valid_from} className="admin-rate-table">
        <caption>Desde {cycleDate(item.valid_from, published.timezone, true)}{item.valid_to && ` hasta ${cycleDate(item.valid_to, published.timezone, true)}`} · {published.timezone}</caption>
        <thead><tr><th>Cargo</th><th className="numeric">Precio o tasa</th></tr></thead>
        <tbody>{item.charges.map(fee => <tr key={fee.code}><th scope="row">{chargeNames[fee.kind]}<small className="admin-cell-detail">{fee.code}</small></th><td className="numeric">{publishedRate(fee)}</td></tr>)}</tbody>
      </table>)}
    </details>}
    <details className="admin-edit-disclosure" open={!latest}><summary id="edit-profile">Preparar nueva revisión</summary>
    <form onSubmit={submit}>
    <p className="section-description">La nueva revisión parte del último calendario guardado. También puede copiar una revisión anterior.</p>
    {page.items.length > 0 && <details className="admin-version-history"><summary id="saved-calendars">Calendarios guardados</summary><ul className="admin-records" aria-label="Calendarios guardados">{page.items.map(value => <li key={value.id}>
      <span>Revisión {value.revision} · {value.publication_state === "published" ? "Publicada" : "Borrador"}</span>
      <button type="button" onClick={() => { copy(value); }}>Copiar calendario revisión {value.revision}</button>
    </li>)}</ul>
    {page.next_cursor && <button type="button" onClick={() => { void moreProfiles(); }}>Más calendarios</button>}</details>}
    <fieldset disabled={operation.busy}>
      <label>Estado de la nueva revisión<select value={body.publication_state} onChange={e => { patch({ publication_state: e.target.value as ProfileInput['publication_state'] }); }}><option value="draft">Borrador</option><option value="published">Publicada</option></select></label>
      <label>Zona IANA del perfil<input required value={body.timezone} onChange={e => { patch({ timezone: e.target.value }); }} /></label>
      <label>Condiciones territoriales<input required value={body.territory_conditions} onChange={e => { patch({ territory_conditions: e.target.value }); }} /></label>
      <label>Fuentes del perfil<textarea value={body.source_refs.join("\n")} onChange={e => { patch({ source_refs: references(e.target.value) }); }} /></label>
      <fieldset><legend>Cargos aplicables según el pliego documentado</legend>{kinds.map(kind => <label key={kind}><input id={`required-charge-${kind}`} type="checkbox" checked={body.required_kinds.includes(kind)} onChange={e => { patch({ required_kinds: e.target.checked ? [...body.required_kinds, kind] : body.required_kinds.filter(value => value !== kind) }); }} />{chargeNames[kind]}</label>)}</fieldset>
      {body.segments.map((item, si) => <fieldset key={si}><legend>Segmento {si + 1}</legend>
        <label>Inicio de vigencia {si + 1}<input required value={item.valid_from} onChange={e => { segment(si, { valid_from: e.target.value }); }} /></label>
        <label>Fin de vigencia {si + 1} (vacío significa abierto)<input value={item.valid_to ?? ""} onChange={e => { segment(si, { valid_to: e.target.value || null }); }} /></label>
        <label>Fuentes del segmento {si + 1}<textarea value={item.source_refs.join("\n")} onChange={e => { segment(si, { source_refs: references(e.target.value) }); }} /></label>
        <ProfileFields id={`peak-calendar-${si}`} title="Calendario de horas punta" initiallyOpen={!item.valid_from}>
        <label>Versión del calendario de punta {si + 1}<input required value={item.peak_calendar.version} onChange={e => { segment(si, { peak_calendar: { ...item.peak_calendar, version: e.target.value } }); }} /></label>
        <label>Meses de punta {si + 1} (1–12 separados por coma)<input value={item.peak_calendar.months.join(",")} onChange={e => { segment(si, { peak_calendar: { ...item.peak_calendar, months: e.target.value ? e.target.value.split(",").map(Number) : [] } }); }} /></label>
        <label>Días de punta {si + 1} (lunes=0, domingo=6)<input value={item.peak_calendar.weekdays.join(",")} onChange={e => { segment(si, { peak_calendar: { ...item.peak_calendar, weekdays: e.target.value ? e.target.value.split(",").map(Number) : [] } }); }} /></label>
        <label>Inicio de punta {si + 1}<input required type="time" value={item.peak_calendar.start_time} onChange={e => { segment(si, { peak_calendar: { ...item.peak_calendar, start_time: e.target.value } }); }} /></label>
        <label>Fin de punta {si + 1}<input required type="time" value={item.peak_calendar.end_time} onChange={e => { segment(si, { peak_calendar: { ...item.peak_calendar, end_time: e.target.value } }); }} /></label>
        <label>Fechas excluidas {si + 1} (YYYY-MM-DD, una por línea)<textarea value={item.peak_calendar.excluded_dates.join("\n")} onChange={e => { segment(si, { peak_calendar: { ...item.peak_calendar, excluded_dates: references(e.target.value) } }); }} /></label>
        </ProfileFields>
        <ProfileFields id={`monthly-policy-${si}`} title="Política mensual y redondeo" initiallyOpen={!item.valid_from}>
        <label>Versión de política mensual {si + 1}<input required value={item.billing_month_policy.version} onChange={e => { segment(si, { billing_month_policy: { ...item.billing_month_policy, version: e.target.value } }); }} /></label>
        <label>Modo mensual {si + 1}<select value={item.billing_month_policy.mode} onChange={e => { segment(si, { billing_month_policy: { ...item.billing_month_policy, mode: e.target.value as "explicit_evidence" | "documented_rule", rule_id: null } }); }}><option value="explicit_evidence">Evidencia explícita</option><option value="documented_rule">Regla documentada</option></select></label>
        {item.billing_month_policy.mode === "documented_rule" && <label>Regla documentada {si + 1}<select value={item.billing_month_policy.rule_id ?? ""} onChange={e => { segment(si, { billing_month_policy: { ...item.billing_month_policy, rule_id: e.target.value || null } }); }}><option value="">Sin resolver</option><option value="cycle_majority_days_v2">Mes con más días del ciclo</option><option value="cycle_start_month_v1">Política anterior basada en el inicio</option><option value="cycle_end_month_v1">Política anterior basada en el cierre</option></select></label>}
        <label>Fuentes de política mensual {si + 1}<textarea value={item.billing_month_policy.source_refs.join("\n")} onChange={e => { segment(si, { billing_month_policy: { ...item.billing_month_policy, source_refs: references(e.target.value) } }); }} /></label>
        <label>Unidad de redondeo en CLP {si + 1}<input required value={item.rounding_policy.quantum} onChange={e => { segment(si, { rounding_policy: { ...item.rounding_policy, quantum: e.target.value } }); }} /></label>
        <label>Precisión {si + 1}<input required type="number" min="50" max="128" value={item.rounding_policy.precision} onChange={e => { segment(si, { rounding_policy: { ...item.rounding_policy, precision: Number(e.target.value) } }); }} /></label>
        <label>Modo de redondeo {si + 1}<select value={item.rounding_policy.mode} onChange={e => { segment(si, { rounding_policy: { ...item.rounding_policy, mode: e.target.value as ProfileSegment['rounding_policy']['mode'] } }); }}>{Object.entries(roundingModes).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}</select></label>
        <label>Etapa de redondeo {si + 1}<select value={item.rounding_policy.stage} onChange={e => { segment(si, { rounding_policy: { ...item.rounding_policy, stage: e.target.value as "component" | "total" } }); }}><option value="component">Por componente</option><option value="total">Al total, con ajuste visible</option></select></label>
        </ProfileFields>
        {item.charges.map((fee, ci) => <ProfileFields key={ci} id={`profile-charge-${si}-${ci}`}
          title={`Cargo ${si + 1}.${ci + 1} · ${chargeNames[fee.kind]}${fee.code ? ` · ${fee.code}` : ""}`} initiallyOpen={!fee.code}>
          <label>Código cargo {si + 1}.{ci + 1}<input required value={fee.code} onChange={e => { charge(si, ci, { code: e.target.value }); }} /></label>
          <label>Tipo cargo {si + 1}.{ci + 1}<select value={fee.kind} onChange={e => { charge(si, ci, { kind: e.target.value as Charge['kind'] }); }}>{kinds.map(kind => <option key={kind} value={kind}>{chargeNames[kind]}</option>)}</select></label>
          <label>Unidad cargo {si + 1}.{ci + 1}<select value={fee.quantity_unit} onChange={e => { charge(si, ci, { quantity_unit: e.target.value as Charge['quantity_unit'] }); }}>{["kWh", "kW", "cycle", "CLP"].map(unit => <option key={unit}>{unit}</option>)}</select></label>
          <label>Precio cargo {si + 1}.{ci + 1}<input value={fee.unit_price ?? ""} onChange={e => { charge(si, ci, { unit_price: e.target.value || null }); }} /></label>
          <label>Tributación cargo {si + 1}.{ci + 1}<select value={fee.tax_basis} onChange={e => { charge(si, ci, { tax_basis: e.target.value as Charge['tax_basis'] }); }}>{Object.entries(taxBases).map(([basis, label]) => <option key={basis} value={basis}>{label}</option>)}</select></label>
          <label>Vigencia cargo {si + 1}.{ci + 1}<select value={fee.vigency_strategy} onChange={e => { charge(si, ci, { vigency_strategy: e.target.value }); }}><option value="exact_intervals">Intervalos exactos</option><option value="cycle_once">Una vez por ciclo documentado</option></select></label>
          <label>Fuentes cargo {si + 1}.{ci + 1}<textarea value={fee.source_refs.join("\n")} onChange={e => { charge(si, ci, { source_refs: references(e.target.value) }); }} /></label>
          {fee.kind === "impuesto" && <label>Códigos netos gravados {si + 1}.{ci + 1}<input id={`tax-codes-${si}-${ci}`} value={fee.tax_codes.join(",")}
            onChange={e => { charge(si, ci, { tax_codes: e.target.value.split(",") }); }} /></label>}
          <button className="admin-remove" type="button" onClick={() => { segment(si, { charges: item.charges.filter((_, i) => i !== ci) }); }}>Quitar cargo {si + 1}.{ci + 1}</button>
        </ProfileFields>)}
        <button type="button" onClick={() => { segment(si, { charges: [...item.charges, { code: "", kind: "energia", quantity_unit: "kWh", unit_price: null, tax_basis: "neto", applicability: "always", vigency_strategy: "exact_intervals", source_refs: [], tax_codes: [] }] }); }}>Añadir cargo al segmento {si + 1}</button>
        <button type="button" onClick={() => { patch({ segments: [...body.segments, structuredClone(item)] }); }}>Copiar segmento {si + 1}</button>
        <button className="admin-remove" type="button" onClick={() => { patch({ segments: body.segments.filter((_, i) => i !== si) }); }}>Quitar segmento {si + 1}</button>
      </fieldset>)}
      <button type="button" onClick={() => { patch({ segments: [...body.segments, emptySegment()] }); }}>Añadir segmento</button>
      <button className="primary-button" type="submit">Confirmar nueva revisión de perfil</button>
    </fieldset>
    {operation.error && <p className="notice notice--error" role="alert">{operation.error}</p>}
    {operation.conflict && <button type="button" onClick={() => { void reload(); }}>Revisar último calendario</button>}
    {error && <p className="notice notice--error" role="alert">No se pudo revisar el perfil; se conserva el borrador.</p>}
  </form></details></>;
}
