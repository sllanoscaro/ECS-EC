/** Session context preserves drafts only while the same authorization is verified. */
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { clearPrivateData, type SessionView } from "../../../src/lib/api/session";
import { SessionGuard, SessionProvider, useSession } from "../../../src/components/identity/SessionProvider";

afterEach(() => {
  cleanup();
  clearPrivateData();
  document.documentElement.removeAttribute("data-identity-pending");
  vi.unstubAllGlobals();
});

function Probe() {
  /** Expose only context status to verify pending/error distinction. */
  return <span>{useSession().status}</span>;
}

test("a network failure stays an error rather than an authenticated empty account", async () => {
  /** Reject session lookup and check no cached identity is displayed. */
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("synthetic network failure")));
  render(<SessionProvider><Probe /></SessionProvider>);
  expect(screen.getByText("loading")).toBeTruthy();
  await waitFor(() => expect(screen.getByText("error")).toBeTruthy());
});

test("a forbidden session lookup stops revalidation and reports the error", async () => {
  const request = vi.fn(() => Promise.resolve(Response.json({
    code: "origin_invalid", detail: "El origen de la solicitud no está permitido.",
  }, { status: 403 })));
  vi.stubGlobal("fetch", request);

  render(<SessionProvider><SessionGuard><span>Private content</span></SessionGuard></SessionProvider>);

  expect((await screen.findByRole("alert")).textContent).toBe("El origen de la solicitud no está permitido.");
  expect(request).toHaveBeenCalledTimes(1);
});

/** Return a currently valid session with a stable authorization and independently adjustable expiry. */
function sessionResponse(token: string, remaining: number): Response {
  const session: SessionView = {
    account: { id: "demo-account", email: "demo@example.test", role: "operador" },
    session_state: "normal", must_change_password: false,
    absolute_expires_at: new Date(Date.now() + 3600_000).toISOString(),
    idle_expires_at: new Date(Date.now() + remaining).toISOString(),
    csrf_token: token, permissions: ["reports.generate"],
  };
  return Response.json(session);
}

/** A private controlled form whose unsaved data exists only in its mounted component. */
function Draft() {
  const [value, setValue] = React.useState("");
  return <input aria-label="Borrador del período" value={value} onChange={event => setValue(event.target.value)} />;
}

test.each(["focus", "pageshow"])("keeps an unsaved draft after %s under the same verified session", async event => {
  /** Round-trip revalidation without replacing the controlled input, including a delayed lookup. */
  const next = Promise.withResolvers<Response>();
  const lookup = vi.fn().mockResolvedValueOnce(sessionResponse("same-session", 600_000)).mockReturnValueOnce(next.promise);
  vi.stubGlobal("fetch", lookup);
  render(<SessionProvider><SessionGuard permission="reports.generate"><Draft /></SessionGuard></SessionProvider>);
  const input = await screen.findByLabelText<HTMLInputElement>("Borrador del período");
  fireEvent.change(input, { target: { value: "2026-09" } });

  if (event === "pageshow") fireEvent(window, new Event("pagehide"));
  fireEvent(window, new Event(event));
  fireEvent(window, new Event("focus"));
  expect(lookup).toHaveBeenCalledTimes(2);
  expect(document.documentElement.hasAttribute("data-identity-pending")).toBe(true);
  expect(input.value).toBe("2026-09");

  await act(async () => next.resolve(sessionResponse("same-session", 900_000)));
  expect(document.documentElement.hasAttribute("data-identity-pending")).toBe(false);
  expect(screen.getByLabelText("Borrador del período")).toBe(input);
  expect(input.value).toBe("2026-09");
});

test("discards the draft when the browser cookie belongs to a different session", async () => {
  /** A fresh session must remount private views even when it uses the same account. */
  const lookup = vi.fn().mockResolvedValueOnce(sessionResponse("old-session", 600_000))
    .mockResolvedValueOnce(sessionResponse("new-session", 600_000));
  vi.stubGlobal("fetch", lookup);
  render(<SessionProvider><SessionGuard permission="reports.generate"><Draft /></SessionGuard></SessionProvider>);
  const input = await screen.findByLabelText("Borrador del período");
  fireEvent.change(input, { target: { value: "private old draft" } });
  fireEvent(window, new Event("focus"));

  await waitFor(() => {
    const newInput = screen.getByLabelText<HTMLInputElement>("Borrador del período");
    expect(newInput).not.toBe(input);
    expect(newInput.value).toBe("");
  });
});

test("discards the draft when reactivation finds an expired session", async () => {
  /** The guard clears the old form as soon as the server rejects the resumed session. */
  const lookup = vi.fn().mockResolvedValueOnce(sessionResponse("expiring-session", 600_000))
    .mockResolvedValueOnce(Response.json({ code: "session_required" }, { status: 401 }));
  vi.stubGlobal("fetch", lookup);
  render(<SessionProvider><SessionGuard permission="reports.generate"><Draft /></SessionGuard></SessionProvider>);
  fireEvent.change(await screen.findByLabelText("Borrador del período"), { target: { value: "private draft" } });
  fireEvent(window, new Event("focus"));

  expect(await screen.findByRole("link", { name: "iniciar sesión" })).toBeTruthy();
  expect(screen.queryByLabelText("Borrador del período")).toBeNull();
});
