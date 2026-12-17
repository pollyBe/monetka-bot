"use client";

import { useEffect, useState } from "react";
import type { HistoryItem } from "@/lib/types";
import { money } from "@/lib/format";
import { api } from "./api";
import { useApp } from "./App";
import { Empty, Spinner } from "./ui";

function dayLabel(iso: string, timeZone: string): string {
  const fmt = (d: Date) =>
    d.toLocaleDateString("ru-RU", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const day = fmt(new Date(iso));
  const now = new Date();
  if (day === fmt(now)) return "Сегодня";
  if (day === fmt(new Date(now.getTime() - 86400000))) return "Вчера";
  return new Date(iso).toLocaleDateString("ru-RU", {
    timeZone,
    day: "numeric",
    month: "long",
    weekday: "short",
  });
}

export default function HistoryScreen() {
  const { state, run } = useApp();
  const isAdmin = state.me!.role === "admin";
  const children = state.members.filter((m) => m.role === "child");
  const { currency, timezone } = state.family!;
  const [childId, setChildId] = useState<string>("");
  const [items, setItems] = useState<HistoryItem[] | null>(null);

  useEffect(() => {
    let alive = true;
    run(() => api<{ items: HistoryItem[] }>(`history${childId ? `?childId=${childId}` : ""}`)).then((r) => {
      if (alive) setItems(r?.items ?? []);
    });
    return () => {
      alive = false;
    };
  }, [childId, run]);

  const selectChild = (id: string) => {
    if (id === childId) return;
    setItems(null);
    setChildId(id);
  };

  const groups: { label: string; items: HistoryItem[] }[] = [];
  for (const item of items ?? []) {
    const label = dayLabel(item.at, timezone);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }

  const amountView = (i: HistoryItem) => {
    if (i.kind === "payout") return <span className="amount-minus">−{money(i.amount, currency)}</span>;
    if (i.status === "pending") return <span className="amount-wait">⏳ {money(i.amount, currency)}</span>;
    if (i.status === "rejected") return <span className="amount-off">{money(i.amount, currency)}</span>;
    return <span className="amount-plus">+{money(i.amount, currency)}</span>;
  };

  return (
    <div className="screen">
      <h1>История</h1>

      {isAdmin && children.length > 1 && (
        <div className="chips" style={{ marginBottom: 12 }}>
          <button className={`chip ${childId === "" ? "active" : ""}`} onClick={() => selectChild("")}>
            Все дети
          </button>
          {children.map((c) => (
            <button
              key={c.id}
              className={`chip ${childId === c.id ? "active" : ""}`}
              onClick={() => selectChild(c.id)}
            >
              {c.displayName}
            </button>
          ))}
        </div>
      )}

      {items === null ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Empty icon="📜">Здесь появятся сделанные дела, бонусы и выплаты.</Empty>
      ) : (
        groups.map((g) => (
          <div key={g.label}>
            <h2>{g.label}</h2>
            <div className="card" style={{ padding: "4px 16px" }}>
              {g.items.map((i) => (
                <div key={`${i.kind}-${i.id}`} className="history-item">
                  <span style={{ fontSize: 24 }}>{i.emoji}</span>
                  <div className="grow">
                    <div className="ellipsis">{i.title}</div>
                    <div className="hint ellipsis">
                      {isAdmin && children.length > 1 && !childId && `${i.childName} · `}
                      {new Date(i.at).toLocaleTimeString("ru-RU", {
                        timeZone: timezone,
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {i.status === "rejected" && " · не засчитано"}
                      {i.status === "pending" && " · ждёт проверки"}
                      {i.comment && ` · ${i.comment}`}
                    </div>
                  </div>
                  {amountView(i)}
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
