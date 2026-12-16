"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError, Reference, User } from "./api";

// ---- data fetching --------------------------------------------------------------

export function useApi<T>(path: string | null, opts: { refreshMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path);
  const pathRef = useRef(path);
  pathRef.current = path;

  const load = useCallback(async (silent = false) => {
    if (!pathRef.current) return;
    if (!silent) setLoading(true);
    try {
      const d = await api<T>(pathRef.current);
      setData(d);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (path) load();
  }, [path, load]);

  useEffect(() => {
    if (!opts.refreshMs || !path) return;
    const id = setInterval(() => load(true), opts.refreshMs);
    return () => clearInterval(id);
  }, [opts.refreshMs, path, load]);

  return { data, error, loading, reload: load, setData };
}

// ---- auth ----------------------------------------------------------------------

const AuthCtx = createContext<{ user: User | null; loading: boolean; refresh: () => Promise<void>; logout: () => Promise<void> }>(
  { user: null, loading: true, refresh: async () => {}, logout: async () => {} },
);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      setUser(await api<User>("/auth/me"));
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);
  const logout = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    window.location.href = "/login";
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  return <AuthCtx.Provider value={{ user, loading, refresh, logout }}>{children}</AuthCtx.Provider>;
}
export const useAuth = () => useContext(AuthCtx);

// ---- reference data (crops, soils...) -----------------------------------------------

let refCache: Reference | null = null;
export function useReference() {
  const [ref, setRef] = useState<Reference | null>(refCache);
  useEffect(() => {
    if (refCache) return;
    api<Reference>("/reference").then((r) => {
      refCache = r;
      setRef(r);
    }).catch(() => {});
  }, []);
  const cropName = (k: string) => ref?.crops.find((c) => c.key === k)?.name_ru ?? k;
  const soilName = (k: string) => ref?.soils.find((s) => s.key === k)?.name_ru ?? k;
  const methodName = (k: string) => ref?.irrigation_methods.find((m) => m.key === k)?.name_ru ?? k;
  return { ref, cropName, soilName, methodName };
}

// ---- toasts ---------------------------------------------------------------------

type Toast = { id: number; text: string; kind: "ok" | "err" };
const ToastCtx = createContext<(text: string, kind?: "ok" | "err") => void>(() => {});
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[2000] flex max-w-sm flex-col gap-2" role="status" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl px-4 py-3 text-sm shadow-lg ${t.kind === "ok" ? "bg-brand-900 text-white" : "bg-red-600 text-white"}`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
