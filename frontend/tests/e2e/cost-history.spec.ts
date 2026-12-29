/** Historical contrasts, observed-only current periods and insufficient demand resolution on real001/002 evidence. */
import { expect, test } from "@playwright/test";
import { loginCosts, mutate } from "./costs.helpers";
import { wall } from "./fields";

test.skip(!process.env.COSTS_E2E, "Requires the separate renewed synthetic costs fixture.");
test("historical comparison stays historical after recalculation; demand and current periods remain explicit", async ({ page }) => {
  await loginCosts(page);
  const cycles = await (await page.request.get("/api/v1/costs/cycles")).json();
  // Retained comparisons provide stable calculation references even after a prior run changed the selected revision.
  const candidates=cycles.items.flatMap((item:{calculation:{id:string}|null;historical_comparisons:{calculation_id:string}[]})=>[item.calculation?.id,...item.historical_comparisons.map(value=>value.calculation_id)]).filter(Boolean);
  let original:{id:string;complete_total:string|null}|undefined;
  for(const id of new Set<string>(candidates)) {
    const value=await(await page.request.get(`/api/v1/costs/calculations/${id}`)).json();
    if(value.complete_total==='100000'){original=value;break;}
  }
  expect(original).toBeDefined();
  const history = page.getByRole("region", { name: "Historial de costos", exact: true });
  await page.locator("#edit-calculation").click();
  await page.getByLabel("Motivo del recálculo", { exact: true }).fill("synthetic invalidate current pair");
  const recalculatedResponse = page.waitForResponse(r => r.url().endsWith("/costs/calculations") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Confirmar cálculo", exact: true }).click();
  const recalculated = await (await recalculatedResponse).json();
  await expect(page.getByRole("heading", { name: /Cálculo · Revisión/ })).toContainText(`Revisión ${recalculated.revision}`);
  await expect(page.getByRole("region", { name: "Boleta y comparación", exact: true }).getByText("Contraste pendiente para estas revisiones", { exact: true })).toBeVisible();
  await page.locator("#nav-historial-costos").click();
  await history.getByRole("button", { name: /Ver contraste histórico/ }).first().click();
  await expect(history.getByRole("heading", { name: "Comparación histórica seleccionada", exact: true })).toBeVisible();
  await expect(history.getByRole("region", { name: "Contraste registrado", exact: true })).toBeVisible();
  const profiles = await (await page.request.get("/api/v1/costs/profiles")).json();
  const { id, revision, previous_version_id, created_at, retain_until, ...full } = profiles.latest_version;
  full.expected_previous_version_id = profiles.latest_version_id; full.publication_state = "published";
  full.required_kinds = ["energia", "potencia_suministrada"];
  full.segments = [structuredClone(full.segments[0])]; full.segments[0].valid_to = null;
  full.segments[0].charges=full.segments[0].charges.filter((charge:{code:string})=>charge.code!=="supply-demand");
  full.segments[0].charges.push({ code: "supply-demand", kind: "potencia_suministrada", quantity_unit: "kW", unit_price: "1", tax_basis: "neto", applicability: "always", vigency_strategy: "cycle_once", source_refs: ["synthetic:demand"], tax_codes: [] });
  const published = await mutate(page, "profiles", full);
  expect(published.status()).toBe(201);
  await page.locator("#nav-ciclos").click();
  await page.locator("#edit-calculation").click();
  await page.getByLabel("Mes de demanda documentado (opcional)", { exact: true }).fill("2025-12");
  await page.getByLabel("Documento que indica el mes", { exact: true }).fill("synthetic:month:2025-12");
  await page.getByLabel("Motivo del recálculo", { exact: true }).fill("synthetic hourly resolution");
  const limitedResponse = page.waitForResponse(r => r.url().endsWith("/costs/calculations") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Confirmar cálculo", exact: true }).click();
  const limited = await (await limitedResponse).json();
  // The retained hourly reading supplies energy but cannot prove any of the four quarter-hour maxima.
  expect(limited.snapshot.demand_maxima).toContainEqual(expect.objectContaining({
    month: "2025-12", kind: "supplied", expected_blocks: 4, observed_blocks: 0, maximum_kw: null,
  }));
  expect(limited.reason_codes).toContain("insufficient_demand_history");
  expect(limited.available_subtotal).toBe("100000"); expect(limited.complete_total).toBeNull();
  const result = page.getByRole("region", { name: "Resultado del cálculo", exact: true });
  await expect(result.getByText("Costo completo: no disponible", { exact: true })).toBeVisible();
  await expect(result.getByText(/Diferencia del punto de medición: synthetic:distinct-meter-point. Sin ajuste implícito./).first()).toBeVisible();
  await result.locator("#cost-demand-evidence").click();
  await expect(result.locator(".cost-capture dd").first()).toHaveText(limited.engine_version);
  const future = new Date(Date.now() + 86400000).toISOString();
  await page.getByRole("button", { name: "Calcular otro ciclo", exact: true }).click();
  await page.getByLabel("Inicio del ciclo", { exact: true }).fill(wall("2026-01-01T00:00:00Z"));
  await page.getByLabel("Fin del ciclo", { exact: true }).fill(wall(future));
  const currentResponse = page.waitForResponse(r => r.url().endsWith("/costs/calculations") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Confirmar cálculo", exact: true }).click();
  expect((await (await currentResponse).json()).temporal_state).toBe("en_curso");
  await expect(result.getByText(/Ciclo en curso/)).toBeVisible();
  await page.goto(`/costos/?calculation=${original!.id}`);
  await expect(page.locator('.cost-summary>div').first()).toContainText('$100.000');
  const currentProfiles = await (await page.request.get("/api/v1/costs/profiles")).json();
  full.expected_previous_version_id = currentProfiles.latest_version_id; full.required_kinds = ["energia"]; full.segments[0].charges.pop();
  expect((await mutate(page, "profiles", full)).status()).toBe(201);
});
