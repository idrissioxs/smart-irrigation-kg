"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { Bot, Send, Sparkles, Trash2, User as UserIcon } from "lucide-react";
import { Badge, Button, Card, PageHeader, Select } from "@/components/ui";
import { api, ApiError, Field } from "@/lib/api";
import { useApi, useToast } from "@/lib/hooks";

type Msg = { role: "user" | "assistant"; content: string; meta?: { mode?: string } };

const SUGGESTIONS = [
  "Какое состояние моих полей?",
  "Нужно ли сейчас поливать?",
  "Почему такая рекомендация?",
  "Какой план полива на неделю?",
  "Есть ли аномалии расхода воды?",
  "Будет ли дождь?",
];

// Minimal safe renderer: **bold**, _italic_, line breaks. No HTML injection.
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => (
        <p key={i} className={clsx(line.trim() === "" ? "h-2" : "", /^\s*(•|\d+\.)/.test(line) && "pl-2")}>
          {line.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).map((part, j) =>
            part.startsWith("**") ? <b key={j}>{part.slice(2, -2)}</b> : part.startsWith("_") && part.endsWith("_") && part.length > 2 ? <i key={j} className="text-stone-500">{part.slice(1, -1)}</i> : <span key={j}>{part}</span>,
          )}
        </p>
      ))}
    </>
  );
}

function AssistantInner() {
  const params = useSearchParams();
  const toast = useToast();
  const fields = useApi<Field[]>("/fields");
  const insights = useApi<{ insights: { text: string; severity: string }[]; llm_enabled: boolean }>("/assistant/insights");
  const [fieldId, setFieldId] = useState(params.get("field") ?? "");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<Msg[]>("/assistant/history").then(setMsgs).catch(() => {});
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);

  const send = async (q: string) => {
    if (!q.trim() || busy) return;
    setMsgs((m) => [...m, { role: "user", content: q }]);
    setText("");
    setBusy(true);
    try {
      const r = await api<{ answer: string; mode: string }>("/assistant/chat", { method: "POST", json: { message: q, field_id: fieldId ? Number(fieldId) : null } });
      setMsgs((m) => [...m, { role: "assistant", content: r.answer, meta: { mode: r.mode } }]);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Ошибка", "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="AI-ассистент"
        subtitle={insights.data?.llm_enabled ? "Языковая модель Claude + данные ваших полей. Ответы основаны только на ваших данных." : "Работает на встроенной логике по данным ваших полей (языковая модель не подключена)."}
        actions={
          <>
            <Select aria-label="Контекст поля" value={fieldId} onChange={(e) => setFieldId(e.target.value)} className="w-56">
              <option value="">Все поля / по названию в вопросе</option>
              {fields.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
            <Button variant="outline" onClick={async () => { await api("/assistant/history", { method: "DELETE" }); setMsgs([]); }}><Trash2 className="h-4 w-4" />Очистить</Button>
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
        <Card className="flex h-[calc(100vh-240px)] min-h-[480px] flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {!msgs.length && (
              <div className="mx-auto max-w-md pt-10 text-center">
                <span className="inline-grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Sparkles className="h-6 w-6" /></span>
                <h3 className="mt-3 font-semibold">Спросите о своих полях</h3>
                <p className="mt-1 text-sm text-stone-500">Я объясняю рекомендации, состояние полей и предупреждения. Не придумываю измерений — если данных нет, скажу об этом.</p>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={clsx("flex gap-3", m.role === "user" && "flex-row-reverse")}>
                <span className={clsx("grid h-8 w-8 shrink-0 place-items-center rounded-xl", m.role === "user" ? "bg-stone-200 text-stone-700" : "bg-brand-800 text-lime-accent")}>
                  {m.role === "user" ? <UserIcon className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </span>
                <div className={clsx("max-w-[85%] space-y-0.5 rounded-2xl px-4 py-3 text-sm leading-relaxed", m.role === "user" ? "bg-brand-800 text-white" : "bg-stone-100 text-stone-800")}>
                  <Rich text={m.content} />
                  {m.role === "assistant" && m.meta?.mode && <Badge className="mt-2 bg-white/70 text-stone-500">{m.meta.mode === "llm" ? "Claude + данные" : "встроенная логика"}</Badge>}
                </div>
              </div>
            ))}
            {busy && <p className="pl-11 text-sm text-stone-500">Анализирую данные…</p>}
            <div ref={endRef} />
          </div>
          <div className="border-t border-stone-100 p-3">
            <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="shrink-0 rounded-full border border-stone-200 px-3 py-1 text-xs text-stone-600 hover:border-brand-300 hover:bg-brand-50">{s}</button>
              ))}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
              <input aria-label="Вопрос" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Например: нужно ли поливать фасоль в Таласе?" className="h-11 flex-1 rounded-xl border border-stone-300 px-4 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
              <Button type="submit" size="lg" loading={busy} aria-label="Отправить"><Send className="h-4 w-4" /></Button>
            </form>
          </div>
        </Card>
        <div className="space-y-4">
          <Card className="p-4">
            <p className="text-sm font-semibold">Необычные показатели</p>
            <div className="mt-3 space-y-2">
              {insights.data?.insights.length ? insights.data.insights.map((i, k) => (
                <p key={k} className={clsx("rounded-xl px-3 py-2 text-xs", i.severity === "critical" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900")}>{i.text}</p>
              )) : <p className="text-xs text-stone-500">Ничего необычного за последние 24 ч.</p>}
            </div>
          </Card>
          <Card className="p-4 text-xs leading-relaxed text-stone-600">
            <p className="mb-1 text-sm font-semibold text-stone-900">Принципы</p>
            <ul className="list-disc space-y-1 pl-4">
              <li>Отвечает только по вашим данным: датчики, расчёт FAO-56, прогноз.</li>
              <li>Указывает происхождение: измерено, симуляция, прогноз или оценка.</li>
              <li>Не выдаёт неподтверждённых прогнозов урожая.</li>
              <li>Работает без языковой модели; с ключом ANTHROPIC_API_KEY ответы формулирует Claude.</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}

export default function AssistantPage() {
  return (
    <Suspense>
      <AssistantInner />
    </Suspense>
  );
}
