/** Regression coverage for editing and submitting comma-separated VAT dependencies. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProfileEditor } from "../../src/components/costs/ProfileEditor";
import { financialApi, type SupplyDetail } from "../../src/lib/api/costs";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("keeps a comma during typing and submits only trimmed charge codes", async () => {
  /** Exercise the controlled input, then inspect the payload at the administrative API boundary. */
  const timestamp = "2026-12-02T03:00:00Z";
  const supply: SupplyDetail = {
    id: "demo-supply", revision: 1, created_at: timestamp, retain_until: timestamp,
    general_board_ref: "Medidor simulado", category_id: "CAT-01", general_source_id: "demo-meter",
    distributor: null, location: null, connection_conditions: null, document_refs: [],
    measurement_point_differences: [],
  };
  vi.spyOn(financialApi, "profiles").mockResolvedValue({
    items: [], next_cursor: null, cutoff_at: timestamp, latest_version_id: null,
    selected_published_version_id: null, latest_version: null, selected_published_version: null,
  });
  const save = vi.spyOn(financialApi, "saveProfile").mockImplementation(async body => ({
    ...body, id: "demo-profile", revision: 1, created_at: timestamp, retain_until: timestamp, previous_version_id: null,
  }));
  const { container } = render(<ProfileEditor supply={supply} />);
  fireEvent.click(await screen.findByRole("button", { name: "Añadir segmento" }));
  fireEvent.click(screen.getByRole("button", { name: "Añadir cargo al segmento 1" }));
  fireEvent.change(screen.getByLabelText("Tipo cargo 1.1"), { target: { value: "impuesto" } });

  const codes = container.querySelector<HTMLInputElement>("#tax-codes-0-0")!;
  fireEvent.change(codes, { target: { value: "energia," } });
  expect(codes.value).toBe("energia,");
  fireEvent.change(codes, { target: { value: "energia, transmision, " } });
  expect(codes.value).toBe("energia, transmision, ");

  fireEvent.submit(codes.form!);
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0].segments[0].charges[0].tax_codes).toEqual(["energia", "transmision"]);
});
