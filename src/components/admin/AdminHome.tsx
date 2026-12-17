"use client";

import { useState } from "react";
import type { AppState } from "@/lib/types";
import { money } from "@/lib/format";
import { api } from "../api";
import { useApp } from "../App";
import { haptic } from "../telegram";
import { Empty } from "../ui";
import MoneySheet from "./MoneySheet";

export default function AdminHome({ goTo }: { goTo: (tab: "chores" | "family") => void }) {
  const { state, setState, run } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [money_, setMoney] = useState<{ childId: string; kind: "payout" | "bonus" } | null>(null);
  const currency = state.family!.currency;
  const children = state.members.filter((m) => m.role === "child");

  const decide = async (id: string, approve: boolean) => {
    setBusy(id);
    const s = await run(() => api<AppState>("completions/decide", { body: { id, approve } }));
    setBusy(null);
    if (s) {
      if (approve) haptic.success();
      else haptic.tap();
      setState(s);
    }
  };

  return (
    <div className="screen">
      <h1>{state.family!.name}</h1>

      {children.length === 0 ? (
        <Empty icon="👋">
          В семье пока нет детей.
          <div style={{ marginTop: 12 }}>
            <button className="btn small" onClick={() => goTo("family")}>
              Пригласить ребёнка
            </button>
          </div>
        </Empty>
      ) : (
        <div className="stack">
          {children.map((c) => {
            const b = state.balances[c.id] ?? { balance: 0, pending: 0 };
            return (
              <div key={c.id} className="card">
                <div className="row">
                  <div className="grow">
                    <div className="hint">{c.displayName}</div>
                    <div style={{ fontSize: 28, fontWeight: 800 }}>💰 {money(b.balance, currency)}</div>
                    {b.pending > 0 && (
                      <div className="status pending">⏳ ещё {money(b.pending, currency)} ждут проверки</div>
                    )}
                  </div>
                </div>
                <div className="row" style={{ marginTop: 12 }}>
                  <button
                    className="btn small"
                    disabled={b.balance <= 0}
                    onClick={() => setMoney({ childId: c.id, kind: "payout" })}
                  >
                    💸 Выплатил
                  </button>
                  <button
                    className="btn small ghost"
                    onClick={() => setMoney({ childId: c.id, kind: "bonus" })}
                  >
                    🎁 Бонус
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <h2>Ждут проверки{state.pending.length ? ` · ${state.pending.length}` : ""}</h2>
      {state.pending.length === 0 ? (
        <Empty icon="✨">
          Всё проверено.
          {state.chores.filter((c) => !c.archived).length === 0 && (
            <div style={{ marginTop: 12 }}>
              <button className="btn small" onClick={() => goTo("chores")}>
                Добавить первое дело
              </button>
            </div>
          )}
        </Empty>
      ) : (
        <div className="stack">
          {state.pending.map((p) => (
            <div key={p.id} className="chore">
              <div className="emoji">{p.choreEmoji}</div>
              <div className="grow">
                <div className="title ellipsis">{p.choreTitle}</div>
                <div className="meta">
                  {children.length > 1 && `${p.childName} · `}
                  {new Date(p.createdAt).toLocaleString("ru-RU", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · <span className="reward">+{money(p.amount, currency)}</span>
                </div>
              </div>
              <button
                className="btn small danger"
                aria-label="Не засчитать"
                disabled={busy === p.id}
                onClick={() => decide(p.id, false)}
              >
                ❌
              </button>
              <button
                className="btn small success"
                aria-label="Подтвердить"
                disabled={busy === p.id}
                onClick={() => decide(p.id, true)}
              >
                ✅
              </button>
            </div>
          ))}
        </div>
      )}

      {money_ && <MoneySheet {...money_} onClose={() => setMoney(null)} />}
    </div>
  );
}
