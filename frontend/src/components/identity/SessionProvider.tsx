/** Runtime session context mounted before private pages; never embeds a user's data in static export. */
"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { bindSessionCsrf, clearPrivateData, Problem, safeReturn, sessionApi, subscribeSessionFailure, type SessionView } from "../../lib/api/session";

type Status = "loading" | "anonymous" | "authenticated" | "error";
type SessionState = { status: Status; session: SessionView | null; error: string | null; viewVersion: number };
type SessionContext = SessionState & {
  revalidate: () => Promise<void>; accept: (session: SessionView) => void;
  invalidate: () => void; logout: () => Promise<void>;
};
const Context = createContext<SessionContext | null>(null);

/** A stable cookie-bound token and unchanged authorization allow the same private view to resume. */
function sameSession(previous: SessionView, next: SessionView): boolean {
  return previous.csrf_token === next.csrf_token
    && previous.account.id === next.account.id
    && previous.account.email === next.account.email
    && previous.account.role === next.account.role
    && previous.session_state === next.session_state
    && previous.must_change_password === next.must_change_password
    && previous.permissions.length === next.permissions.length
    && previous.permissions.every((permission, index) => permission === next.permissions[index]);
}

/** Revalidate hidden private views in place and discard them when their session or authorization changes. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: "loading", session: null, error: null, viewVersion: 0 });
  const verified = useRef<SessionView | null>(null);
  const sequence = useRef(0);
  const pending = useRef<number | null>(null);
  const pageHidden = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);

  const reset = useCallback(() => {
    /** Cancel outstanding verification and erase module data before any new view can be displayed. */
    sequence.current += 1;
    pending.current = null;
    verified.current = null;
    document.documentElement.setAttribute("data-identity-pending", "");
    clearPrivateData();
  }, []);
  const clear = useCallback(() => {
    /** Remove access and discard all guarded views on revocation or explicit logout. */
    reset();
    setState(old => ({ status: "anonymous", session: null, error: null, viewVersion: old.viewVersion + 1 }));
  }, [reset]);
  const install = useCallback((session: SessionView) => {
    /** Keep mounted drafts only under the same verified session and permissions. */
    const previous = verified.current;
    const changed = previous !== null && !sameSession(previous, session);
    if (changed) clearPrivateData();
    bindSessionCsrf(session.csrf_token);
    verified.current = session;
    setState(old => ({ status: "authenticated", session, error: null, viewVersion: old.viewVersion + Number(changed) }));
  }, []);
  const revalidate = useCallback(async () => {
    /** Hold private content out of view while checking; a successful unchanged session keeps its component tree. */
    if (pageHidden.current || pending.current !== null) return;
    const request = ++sequence.current;
    pending.current = request;
    document.documentElement.setAttribute("data-identity-pending", "");
    if (!verified.current) setState(old => ({ ...old, status: "loading", error: null }));
    try {
      const session = await sessionApi.read();
      if (request === sequence.current) install(session);
    } catch (error) {
      if (request === sequence.current) {
        if (error instanceof Problem && error.status === 401) clear();
        else {
          reset();
          setState(old => ({ status: "error", session: null, viewVersion: old.viewVersion + 1,
            error: error instanceof Problem ? error.message : "No se pudo comprobar la sesión." }));
        }
      }
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }, [clear, install, reset]);
  const invalidate = useCallback(() => {
    /** Notify other tabs using a fixed signal with no account, bearer or CSRF value. */
    clear();
    channel.current?.postMessage("changed");
  }, [clear]);
  const accept = useCallback((session: SessionView) => {
    /** Accept a completed login and invalidate any older session lookup. */
    sequence.current += 1;
    pending.current = null;
    install(session);
  }, [install]);
  const logout = useCallback(async () => {
    /** Always clear local private data; a failed durable logout remains an explicit error. */
    try { await sessionApi.logout(); } finally { invalidate(); }
  }, [invalidate]);

  useEffect(() => {
    /** Subscribe to browser activation and fixed cross-tab signals; remove all listeners on unmount. */
    void revalidate();
    const activate = () => { void revalidate(); };
    const show = () => { pageHidden.current = false; activate(); };
    const hide = () => {
      /** Discard a lookup that may have started before the page entered the back/forward cache. */
      pageHidden.current = true;
      sequence.current += 1;
      pending.current = null;
      document.documentElement.setAttribute("data-identity-pending", "");
    };
    window.addEventListener("pageshow", show);
    window.addEventListener("focus", activate);
    window.addEventListener("pagehide", hide);
    const failure = subscribeSessionFailure((problem) => { if (problem.status === 401) clear(); else void revalidate(); });
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("ecs-ec-session");
      channel.current.onmessage = (message) => { if (message.data === "changed") { clear(); void revalidate(); } };
    }
    return () => {
      sequence.current += 1;
      pending.current = null;
      window.removeEventListener("pageshow", show);
      window.removeEventListener("focus", activate);
      window.removeEventListener("pagehide", hide);
      failure();
      channel.current?.close();
      channel.current = null;
    };
  }, [clear, revalidate]);

  useLayoutEffect(() => {
    /** Reveal private DOM only after the verified identity and guarded children have committed. */
    if (state.status === "authenticated" && !pageHidden.current) document.documentElement.removeAttribute("data-identity-pending");
  }, [state]);

  useEffect(() => {
    /** Revalidate at the earliest known expiry; server time and limits remain authoritative. */
    if (!state.session) return;
    const expiry = Math.min(Date.parse(state.session.idle_expires_at), Date.parse(state.session.absolute_expires_at));
    const timer = setTimeout(() => { void revalidate(); }, Math.max(0, expiry - Date.now()));
    return () => { clearTimeout(timer); };
  }, [state.session, revalidate]);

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
  const { status, session, error, viewVersion } = useSession();
  if (status === "loading") return <p role="status">Comprobando sesión…</p>;
  if (status === "error") return <p role="alert">{error}</p>;
  if (!session) return <p>Debe <a href={returnTo ? `/ingreso/?retorno=${encodeURIComponent(safeReturn(typeof window==='undefined'?returnTo:window.location.pathname+window.location.search))}` : "/ingreso/"}>iniciar sesión</a>.</p>;
  if (session.must_change_password && permission) return <p>Debe <a href="/cuenta/">renovar su contraseña</a>.</p>;
  if (permission && !session.permissions.includes(permission)) return <p role="alert">Acceso denegado.</p>;
  return <section key={viewVersion} data-private-content>{children}</section>;
}
