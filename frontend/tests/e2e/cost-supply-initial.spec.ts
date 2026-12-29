/** Initial004 configuration through ordinary web administration on a separate empty-costs PostgreSQL fixture. */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { wall } from "./fields";

test.skip(!process.env.COSTS_INITIAL_E2E, "Requires seed_costs_reference.py --without-costs on another empty synthetic database.");
test("create supply and initial published calendar, calculate and reload", async ({ page }) => {
  const password = readFileSync(process.env.IDENTITY_E2E_PASSWORD_FILE!, "utf8").replace(/\n$/, "");
  await page.goto("/ingreso/");
  await page.getByLabel("Correo electrónico", { exact: true }).fill("admin-active@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).toHaveURL(/\/cuenta\/$/);
  await page.getByLabel("Contraseña actual", { exact: true }).fill(password);
  await page.locator('input[aria-describedby="password-policy"]').fill(password + " renewed");
  await page.getByLabel("Confirmar nueva contraseña", { exact: true }).fill(password + " renewed");
  await page.getByRole("button", { name: "Cambiar contraseña", exact: true }).click();
  await expect(page).toHaveURL(/\/ingreso\/$/);
  await page.getByLabel("Correo electrónico", { exact: true }).fill("admin-active@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill(password + " renewed");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).toHaveURL(new URL("/", page.url()).href);
  await page.goto("/administracion/costos/#suministro");
  await expect(page.getByRole("heading", { name: "Suministro general · Alta inicial", exact: true })).toBeVisible();
  await page.getByLabel("Tablero general", { exact: true }).fill("synthetic:initial-board");
  await page.getByLabel("Medidor general", { exact: true }).selectOption("00000000-0000-0000-0000-000000000001");
  await page.getByLabel("Distribuidora", { exact: true }).selectOption("__other");
  await page.getByLabel("Nombre de la distribuidora", { exact: true }).fill("synthetic");
  await page.getByLabel("Ubicación del suministro", { exact: true }).fill("synthetic");
  await page.getByLabel("Condiciones de conexión", { exact: true }).fill("synthetic");
  await page.getByRole("textbox", { name: "Documentos de respaldo del suministro (uno por línea)", exact: true }).fill("synthetic:supply");
  await page.getByRole("button", { name: "Confirmar suministro", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Suministro general · Revisión 1", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Tablero general", { exact: true })).toHaveValue("synthetic:initial-board");
  await page.locator("#nav-perfil-tarifario").click();
  await page.getByLabel("Condiciones territoriales", { exact: true }).fill("Synthetic initial calendar");
  await page.getByRole("textbox", { name: "Fuentes del perfil (una por línea)", exact: true }).fill("synthetic:profile");
  await page.getByRole("combobox", { name: /^Estado de la nueva revisión/ }).selectOption("published");
  // Only energy has a documented price in this synthetic profile.
  for (const kind of ["transmision", "servicio_publico", "fijo", "demanda_punta", "potencia_suministrada"]) {
    await page.locator(`#required-charge-${kind}`).uncheck();
  }
  await page.getByRole("button", { name: "Añadir segmento", exact: true }).click();
  await page.getByLabel("Vigente desde 1", { exact: true }).fill(wall("2025-01-01T00:00:00Z"));
  await page.getByRole("textbox", { name: "Fuentes del segmento 1 (una por línea)", exact: true }).fill("synthetic:segment");
  await page.getByLabel("Nombre del horario de punta 1", { exact: true }).fill("synthetic-peak-v1");
  await page.getByRole("group", { name: "Meses de punta 1", exact: true }).getByLabel("Abril", { exact: true }).check();
  await page.getByRole("group", { name: "Días de punta 1", exact: true }).getByLabel("Lunes", { exact: true }).check();
  await page.getByLabel("Nombre de la regla mensual 1", { exact: true }).fill("synthetic-month-v1");
  await page.getByRole("textbox", { name: "Fuentes de la regla mensual 1 (una por línea)", exact: true }).fill("synthetic:month");
  await page.getByRole("button", { name: "Añadir cargo al segmento 1", exact: true }).click();
  await page.getByLabel("Nombre corto cargo 1.1", { exact: true }).fill("energy");
  await page.getByLabel("Precio cargo 1.1", { exact: true }).fill("100");
  await page.getByRole("textbox", { name: "Fuentes cargo 1.1 (una por línea)", exact: true }).fill("synthetic:energy");
  await page.getByRole("button", { name: "Confirmar nueva revisión de perfil", exact: true }).click();
  await expect(page.locator("#published-profile")).toHaveText("Revisión 1");
  await page.locator("#nav-ciclos").click();
  await page.getByLabel("Inicio del ciclo", { exact: true }).fill(wall("2026-01-01T00:00:00Z"));
  await page.getByLabel("Fin del ciclo", { exact: true }).fill(wall("2026-01-01T01:00:00Z"));
  await page.getByRole("button", { name: "Confirmar cálculo", exact: true }).click();
  await expect(page.getByText("Costo completo: 100000 CLP", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Costo completo: 100000 CLP", { exact: true })).toBeVisible();
});
