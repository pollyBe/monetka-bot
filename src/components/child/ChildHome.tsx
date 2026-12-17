"use client";

import { useRef, useState } from "react";
import type { AppState, ChoreDTO, MarkResult } from "@/lib/types";
import { money } from "@/lib/format";
import { api } from "../api";
import { useApp } from "../App";
import { haptic } from "../telegram";
import { Empty } from "../ui";

/** Сколько секунд показываем кнопку «Отменить» после нажатия «Сделал!». */
const UNDO_MS = 6000;

type Coin = { id: number; x: number; y: number; dx: number; dy: number };

export default function ChildHome() {
  const { state, setState, run, toast } = useApp();
  const me = state.me!;
  const currency = state.family!.currency;
  const { balance, pending } = state.balances[me.id] ?? { balance: 0, pending: 0 };
  const [busy, setBusy] = useState<string | null>(null);
  const [coins, setCoins] = useState<Coin[]>([]);
  const [bump, setBump] = useState(0);
  const pigRef = useRef<HTMLSpanElement>(null);
  const coinSeq = useRef(0);

  const flyCoin = (from: HTMLElement) => {
    const a = from.getBoundingClientRect();
    const b = pigRef.current?.getBoundingClientRect();
    if (!b) return;
    const coin: Coin = {
      id: ++coinSeq.current,
      x: a.left + a.width / 2 - 14,
      y: a.top + a.height / 2 - 14,
      dx: b.left + b.width / 2 - (a.left + a.width / 2),
      dy: b.top + b.height / 2 - (a.top + a.height / 2),
    };
    setCoins((c) => [...c, coin]);
    setTimeout(() => {
      setCoins((c) => c.filter((x) => x.id !== coin.id));
      setBump((n) => n + 1);
    }, 750);
  };

  const undo = async (completionId: string) => {
    const s = await run(() => api<AppState>("completions/cancel", { body: { id: completionId } }));
    if (s) {
      haptic.tap();
      setState(s);
      toast({ text: "Отметка отменена" });
    }
  };

  const markDone = async (chore: ChoreDTO, button: HTMLElement) => {
    setBusy(chore.id);
    haptic.tap();
    flyCoin(button);
    const result = await run(() => api<MarkResult>("completions", { body: { choreId: chore.id } }));
    setBusy(null);
    if (!result) return;
    haptic.success();
    setState(result.state);
    toast({
      text:
        result.status === "pending"
          ? "Отправлено на проверку 👍"
          : `+${money(chore.reward, currency)} в копилке! 🎉`,
      action: { label: "Отменить", onClick: () => undo(result.completionId) },
      ms: UNDO_MS,
    });
  };

  return (
    <div className="screen">
      <div className="card piggy">
        <span key={bump} ref={pigRef} className={`pig ${bump ? "bump" : ""}`}>
          🐷
        </span>
        <div className="amount">💰 У тебя {money(balance, currency)}</div>
        {pending > 0 && <div className="pending">⏳ ещё {money(pending, currency)} ждут проверки</div>}
      </div>

      <h2>Дела</h2>
      {state.chores.length === 0 ? (
        <Empty icon="🧹">Пока дел нет — скоро появятся!</Empty>
      ) : (
        <div className="stack">
          {state.chores.map((c) => {
            const st = state.choreStatus[c.id] ?? { state: "available" };
            const canMark = st.state === "available" || st.state === "rejected";
            return (
              <div key={c.id} className={`chore ${st.state === "done" ? "muted" : ""}`}>
                <div className="emoji">{c.emoji}</div>
                <div className="grow">
                  <div className="title ellipsis">{c.title}</div>
                  <div className="meta">
                    <span className="reward">+{money(c.reward, currency)}</span>
                    {st.state === "done" && st.nextLabel && ` · ${st.nextLabel}`}
                    {!!st.pendingCount && ` · ⏳ ${st.pendingCount} на проверке`}
                  </div>
                  {st.state === "rejected" && (
                    <div className="status rejected">❌ не засчитано — переделай</div>
                  )}
                </div>
                {st.state === "pending" && <span className="status pending">⏳ на проверке</span>}
                {st.state === "done" && <span className="status done">✅ готово</span>}
                {canMark && (
                  <button
                    className="btn small"
                    disabled={busy === c.id}
                    onClick={(e) => markDone(c, e.currentTarget)}
                  >
                    {st.state === "rejected" ? "Сделал снова" : "Сделал!"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {coins.map((c) => (
        <span
          key={c.id}
          className="coin"
          style={{ left: c.x, top: c.y, ["--dx" as string]: `${c.dx}px`, ["--dy" as string]: `${c.dy}px` }}
        >
          🪙
        </span>
      ))}
    </div>
  );
}
