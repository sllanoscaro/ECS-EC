/** The scheme choice is explicit, remembered, reversible and safe when browser storage is blocked. */
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ThemeSelector } from "../../../src/components/identity/ThemeSelector";
import { themeKey, themeScript } from "../../../src/lib/theme";

const root = document.documentElement;
const option = (name: string) => screen.getByRole("radio", { name }) as HTMLInputElement;
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); delete root.dataset.theme; });

test("follows the system until a choice is made and forgets it when returning", () => {
  /** The system option must remove the stored value instead of pinning the current scheme. */
  render(<ThemeSelector />);
  expect(option("Sistema").checked).toBe(true);
  fireEvent.click(option("Oscuro"));
  expect([root.dataset.theme, localStorage.getItem(themeKey), option("Oscuro").checked]).toEqual(["dark", "dark", true]);
  fireEvent.click(option("Sistema"));
  expect([root.dataset.theme, localStorage.getItem(themeKey), option("Sistema").checked]).toEqual([undefined, null, true]);
});

test("the early script restores only a known stored choice", () => {
  /** Run the exact inline source, which executes before React in the exported document. */
  localStorage.setItem(themeKey, "unexpected"); new Function(themeScript)();
  expect(root.dataset.theme).toBeUndefined();
  localStorage.setItem(themeKey, "light"); new Function(themeScript)();
  expect(root.dataset.theme).toBe("light");
});

test("follows a choice from another tab and still works without storage", () => {
  /** Storage failures affect persistence only, never the visible choice. */
  render(<ThemeSelector />);
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: themeKey, newValue: "dark" })); });
  expect(option("Oscuro").checked).toBe(true);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  fireEvent.click(option("Claro"));
  expect(root.dataset.theme).toBe("light");
});
