/** Runtime session context mounted before private pages; never embeds a user's data in static export. */
"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { clearPrivateData, Problem, safeReturn, sessionApi, subscribeSessionFailure, type SessionView } from "../../lib/api/session";

type Status = "loading" | "anonymous" | "authenticated" | "error";
type SessionContext = {
  status: Status; session: SessionView | null; error: string | null;
  revalidate: () => Promise<void>; accept: (session: SessionView) => void;
  invalidate: () => void; logout: () => Promise<void>;
};
const Context = createContext<SessionContext | null>(null);

/** Compare what decides which private content may be shown; expiries and CSRF may change freely. */
function sameAccess(a: SessionView, b: SessionView) {
  const access = (view: SessionView) => JSON.stringify([view.account, view.session_state, view.must_change_password, [...view.permissions].sort()]);
  return access(a) === access(b);
}

/** Erase old views before pageshow or cross-tab invalidation; window focus rechecks without unmounting them. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ status: Status; session: SessionView | null; error: string | null }>({ status: "loading", session: null, error: null });
  const sequence = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);
  const current = useRef<SessionView | null>(null);

  const clear = useCallback(() => {
    /** Cancel stale responses and clear all registered private contexts. */
    sequence.current += 1;
    document.documentElement.setAttribute("data-identity-pending", "");
    clearPrivateData();
    setState({ status: "anonymous", session: null, error: null });
  }, []);
  const revalidate = useCallback(async () => {
    /** Hide previous identity before network validation; a network error grants no access. */
    const request = ++sequence.current;
    document.documentElement.setAttribute("data-identity-pending", "");
    clearPrivateData();
    setState({ status: "loading", session: null, error: null });
    try {
      const session = await sessionApi.read();
      if (request === sequence.current) setState({ status: "authenticated", session, error: null });
    } catch (error) {
      if (request === sequence.current) setState({ status: error instanceof Problem && error.status === 401 ? "anonymous" : "error", session: null, error: error instanceof Problem ? error.message : "No se pudo comprobar la sesión." });
    }
  }, []);
  const recheck = useCallback(async () => {
    /** Verify in the background and keep the mounted view only while the same access is confirmed. */
    const request = ++sequence.current;
    try {
      const session = await sessionApi.read();
      if (request !== sequence.current) return;
      if (current.current && !sameAccess(current.current, session)) void revalidate();
      else setState({ status: "authenticated", session, error: null });
    } catch (error) {
      if (request !== sequence.current) return;
      clear();
      if (!(error instanceof Problem && error.status === 401)) setState({ status: "error", session: null, error: error instanceof Problem ? error.message : "No se pudo comprobar la sesión." });
    }
  }, [clear, revalidate]);
  const invalidate = useCallback(() => {
    /** Notify other tabs using a fixed signal with no account, bearer or CSRF value. */
    clear();
    channel.current?.postMessage("changed");
  }, [clear]);
  const accept = useCallback((session: SessionView) => {
    /** Apply a fresh successful login response after discarding all previous view data. */
    sequence.current += 1;
    setState({ status: "authenticated", session, error: null });
  }, []);
  const logout = useCallback(async () => {
    /** Always clear local private data; a failed durable logout remains an explicit error. */
    try { await sessionApi.logout(); } finally { invalidate(); }
  }, [invalidate]);

  useEffect(() => {
    /** Subscribe to browser activation and fixed cross-tab signals; remove all listeners on unmount. */
    void revalidate();
    const activate = () => { void revalidate(); };
    const focus = () => { void recheck(); };
    const hide = () => { document.documentElement.setAttribute("data-identity-pending", ""); };
    window.addEventListener("pageshow", activate);
    window.addEventListener("focus", focus);
    window.addEventListener("pagehide", hide);
    const failure = subscribeSessionFailure((problem) => { if (problem.status === 401) clear(); else void revalidate(); });
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("ecs-ec-session");
      channel.current.onmessage = (message) => { if (message.data === "changed") { clear(); void revalidate(); } };
    }
    return () => { sequence.current += 1; window.removeEventListener("pageshow", activate); window.removeEventListener("focus", focus); window.removeEventListener("pagehide", hide); failure(); channel.current?.close(); channel.current = null; };
  }, [clear, recheck, revalidate]);

  useLayoutEffect(() => {
    /** Reveal private DOM only after the verified identity and cleaned children have committed. */
    current.current = state.session;
    if (state.status === "authenticated") document.documentElement.removeAttribute("data-identity-pending");
  }, [state]);

  useEffect(() => {
    /** Recheck at the earliest known expiry, which activity may have extended; server time and limits remain authoritative. */
    if (!state.session) return;
    const expiry = Math.min(Date.parse(state.session.idle_expires_at), Date.parse(state.session.absolute_expires_at));
    const timer = setTimeout(() => { void recheck(); }, Math.max(0, expiry - Date.now()));
    return () => { clearTimeout(timer); };
  }, [state.session, recheck]);

  return <Context.Provider value={{ ...state, revalidate, accept, invalidate, logout }}>{children}</Context.Provider>;
}

/** Read the mounted runtime context; fail explicitly when a page is outside the provider. */
export function useSession() {
  const context = useContext(Context);
  if (!context) throw new Error("SessionProvider is required");
  return context;
}

/** Render private content only after a current session and optional current permission are known. */
export function SessionGuard({ permission, children, returnTo }: { permission?: string; children: ReactNode; returnTo?: string }) {
  const { status, session, error } = useSession();
  if (status === "loading") return <p role="status">Comprobando sesión…</p>;
  if (status === "error") return <p role="alert">{error}</p>;
  if (!session) return <p>Debe <a href={returnTo ? `/ingreso/?retorno=${encodeURIComponent(safeReturn(typeof window==='undefined'?returnTo:window.location.pathname+window.location.search))}` : "/ingreso/"}>iniciar sesión</a>.</p>;
  if (session.must_change_password && permission) return <p>Debe <a href="/cuenta/">renovar su contraseña</a>.</p>;
  if (permission && !session.permissions.includes(permission)) return <p role="alert">Acceso denegado.</p>;
  return <section key={session.account.id} data-private-content>{children}</section>;
}
