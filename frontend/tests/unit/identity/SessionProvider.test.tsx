/** Session context starts empty and cannot retain private data during revalidation or failures. */
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { SessionGuard, SessionProvider, useSession } from "../../../src/components/identity/SessionProvider";
import { Problem, sessionApi, subscribePrivateCleanup, type SessionView } from "../../../src/lib/api/session";

vi.mock("../../../src/lib/api/session", async (original) => ({
  ...await original<object>(), sessionApi: { read: vi.fn(), logout: vi.fn() },
}));
afterEach(cleanup);

function Probe() {
  /** Expose only context status to verify pending/error distinction. */
  return <span>{useSession().status}</span>;
}

test("a network failure stays an error rather than an authenticated empty account", async () => {
  /** Reject session lookup and check no cached identity is displayed. */
  vi.mocked(sessionApi.read).mockRejectedValue(new Error("synthetic network failure"));
  render(<SessionProvider><Probe /></SessionProvider>);
  expect(screen.getByText("loading")).toBeTruthy();
  await waitFor(() => expect(screen.getByText("error")).toBeTruthy());
});

function view(id = "a", permissions = ["consumption.read"], idleMinutes = 30): SessionView {
  /** Build a synthetic current session; each response is a distinct object, like the real API. */
  return { account: { id, email: `${id}@example.test`, role: "operador" }, session_state: "normal", must_change_password: false,
    absolute_expires_at: new Date(Date.now() + 8 * 3600_000).toISOString(), idle_expires_at: new Date(Date.now() + idleMinutes * 60_000).toISOString(), csrf_token: "synthetic", permissions };
}
async function openForm() {
  /** Mount a private form holding unsaved input and count cleanups of private data. */
  vi.mocked(sessionApi.read).mockReset().mockResolvedValue(view());
  render(<SessionProvider><SessionGuard permission="consumption.read"><input aria-label="Filtro" /></SessionGuard></SessionProvider>);
  const input = await screen.findByLabelText<HTMLInputElement>("Filtro");
  fireEvent.change(input, { target: { value: "sin guardar" } });
  const cleared = vi.fn();
  return { input, cleared, unsubscribe: subscribePrivateCleanup(cleared) };
}
async function focusWindow() {
  /** Dispatch window activation and let the background response commit. */
  await act(async () => { window.dispatchEvent(new Event("focus")); });
}

test("returning to the window keeps the mounted view while verifying the same session", async () => {
  /** Check the view both while the request is pending and after the same access is confirmed. */
  const { input, cleared, unsubscribe } = await openForm();
  let respond!: (session: SessionView) => void;
  vi.mocked(sessionApi.read).mockReturnValue(new Promise((resolve) => { respond = resolve; }));
  await focusWindow();
  expect(sessionApi.read).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText("Filtro")).toBe(input);
  expect(document.documentElement.hasAttribute("data-identity-pending")).toBe(false);
  await act(async () => { respond(view("a", ["consumption.read"], 45)); });
  expect(screen.getByLabelText("Filtro")).toBe(input);
  expect(input.value).toBe("sin guardar");
  expect(cleared).not.toHaveBeenCalled();
  unsubscribe();
});

test.each([
  ["another account", () => Promise.resolve(view("b")), ""],
  ["revoked permission", () => Promise.resolve(view("a", [])), null],
  ["ended session", () => Promise.reject(new Problem(401, "session_required", "Debe iniciar sesión.")), null],
  ["network failure", () => Promise.reject(new Error("synthetic")), null],
])("returning to the window discards the previous view after %s", async (_name, response, expected) => {
  /** Never retain input or private data when the current access was not confirmed. */
  const { cleared, unsubscribe } = await openForm();
  vi.mocked(sessionApi.read).mockImplementation(response);
  await focusWindow();
  await waitFor(() => expect(cleared).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryByLabelText<HTMLInputElement>("Filtro")?.value ?? null).toBe(expected));
  unsubscribe();
});

test("a restored page still hides its view until the session is verified", async () => {
  /** Preserve the stricter back/forward cache contract. */
  const { unsubscribe } = await openForm();
  vi.mocked(sessionApi.read).mockReturnValue(new Promise(() => {}));
  await act(async () => { window.dispatchEvent(new Event("pageshow")); });
  expect(screen.queryByLabelText("Filtro")).toBeNull();
  unsubscribe();
});
