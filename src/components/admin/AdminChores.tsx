"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { AppState, ChoreDTO } from "@/lib/types";
import { FREQUENCY_LABELS, money } from "@/lib/format";
import { api } from "../api";
import { useApp } from "../App";
import { haptic } from "../telegram";
import { Empty, Switch } from "../ui";
import ChoreForm from "./ChoreForm";

export default function AdminChores() {
  const { state, setState, run } = useApp();
  const currency = state.family!.currency;
  const active = state.chores.filter((c) => !c.archived);
  const archived = state.chores.filter((c) => c.archived);
  const [editing, setEditing] = useState<ChoreDTO | "new" | null>(null);

  // Сортировка перетаскиванием за «≡»: порядок меняется вживую, сохраняется при отпускании.
  // dragOrder живёт только во время перетаскивания и сохранения, иначе порядок берётся с сервера.
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const itemRefs = useRef(new Map<string, HTMLDivElement>());
  const activeIds = active.map((c) => c.id);
  const order = dragOrder ?? activeIds;

  const onPointerDown = (e: ReactPointerEvent, id: string) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    haptic.tap();
    setDragOrder(activeIds);
    setDragId(id);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!dragId) return;
    const y = e.clientY;
    setDragOrder((current) => {
      const prev = current ?? activeIds;
      const without = prev.filter((id) => id !== dragId);
      let index = without.length;
      for (let i = 0; i < without.length; i++) {
        const rect = itemRefs.current.get(without[i])?.getBoundingClientRect();
        if (rect && y < rect.top + rect.height / 2) {
          index = i;
          break;
        }
      }
      const next = [...without.slice(0, index), dragId, ...without.slice(index)];
      if (next.join() !== prev.join()) haptic.select();
      return next;
    });
  };

  const onPointerUp = async () => {
    if (!dragId) return;
    const changed = order.join() !== activeIds.join();
    setDragId(null);
    if (changed) {
      const s = await run(() => api<AppState>("chores/reorder", { body: { ids: order } }));
      if (s) setState(s);
    }
    setDragOrder(null);
  };

  const setArchived = async (chore: ChoreDTO, value: boolean) => {
    haptic.tap();
    const s = await run(() =>
      api<AppState>("chores", { method: "PATCH", body: { id: chore.id, archived: value } }),
    );
    if (s) setState(s);
  };

  const byId = new Map(state.chores.map((c) => [c.id, c]));

  const card = (c: ChoreDTO, draggable: boolean) => (
    <div
      key={c.id}
      ref={(el) => {
        if (el) itemRefs.current.set(c.id, el);
        else itemRefs.current.delete(c.id);
      }}
      className={`chore ${c.archived ? "muted" : ""} ${dragId === c.id ? "dragging" : ""}`}
    >
      {draggable && (
        <span
          className="handle"
          aria-label="Перетащить"
          onPointerDown={(e) => onPointerDown(e, c.id)}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          ≡
        </span>
      )}
      <button className="row grow" style={{ textAlign: "left" }} onClick={() => setEditing(c)}>
        <div className="emoji">{c.emoji}</div>
        <div className="grow">
          <div className="title ellipsis">{c.title}</div>
          <div className="meta">
            <span className="reward">{money(c.reward, currency)}</span> · {FREQUENCY_LABELS[c.frequency]}
            {!c.requiresApproval && " · без проверки"}
          </div>
        </div>
      </button>
      <Switch on={!c.archived} onChange={(on) => setArchived(c, !on)} label="Активно" />
    </div>
  );

  return (
    <div className="screen">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Дела</h1>
        <button className="btn small" onClick={() => setEditing("new")}>
          + Добавить дело
        </button>
      </div>

      {active.length === 0 ? (
        <Empty icon="📋">Пока нет дел. Добавьте первое — например, «🐱 Лоток — 1 {currency}».</Empty>
      ) : (
        <div className="stack">
          {order
            .map((id) => byId.get(id))
            .filter(Boolean)
            .map((c) => card(c!, true))}
        </div>
      )}

      {archived.length > 0 && (
        <>
          <h2>В архиве</h2>
          <div className="stack">{archived.map((c) => card(c, false))}</div>
        </>
      )}

      {editing && (
        <ChoreForm chore={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}
