"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PlayCircle } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/lib/hooks";

// Public demo account (credentials are intentionally public; data is simulated).
export const DEMO = { email: "demo@smartirrigation.kg", password: "Demo12345!" };

export default function DemoLoginButton({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  return (
    <button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api("/auth/login", { method: "POST", json: DEMO });
          router.push("/dashboard");
        } catch (e) {
          toast(e instanceof ApiError ? e.message : "Не удалось войти", "err");
          setBusy(false);
        }
      }}
      className={
        className ??
        "inline-flex h-12 items-center gap-2 rounded-xl bg-lime-accent px-6 font-semibold text-brand-950 hover:brightness-95 disabled:opacity-60"
      }
    >
      <PlayCircle className="h-5 w-5" /> {busy ? "Входим…" : "Открыть демо"}
    </button>
  );
}
