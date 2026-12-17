"use client";

import { useState } from "react";
import type { AppState, MemberDTO, Role } from "@/lib/types";
import { api } from "../api";
import { useApp } from "../App";
import { haptic, shareLink } from "../telegram";
import { Sheet } from "../ui";

export default function FamilyScreen() {
  const { state, setState, run, toast } = useApp();
  const [renaming, setRenaming] = useState<MemberDTO | "family" | null>(null);
  const [name, setName] = useState("");

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      haptic.success();
      toast({ text: "Ссылка скопирована" });
    } catch {
      toast({ text: url, ms: 8000 });
    }
  };

  const regenerate = async (role: Role) => {
    const s = await run(() => api<AppState>("invites", { body: { role } }));
    if (s) {
      setState(s);
      toast({ text: "Новая ссылка готова, старая больше не работает" });
    }
  };

  const saveName = async () => {
    if (!renaming) return;
    const s = await run(() =>
      renaming === "family"
        ? api<AppState>("family", { method: "PATCH", body: { name } })
        : api<AppState>("members", { method: "PATCH", body: { id: renaming.id, displayName: name } }),
    );
    if (s) {
      setState(s);
      setRenaming(null);
    }
  };

  const invite = (role: Role, title: string, text: string) => {
    const url = state.invites?.[role];
    if (!url) return null;
    return (
      <div className="card stack">
        <div style={{ fontWeight: 600 }}>{title}</div>
        <div className="hint" style={{ wordBreak: "break-all" }}>
          {url}
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <button className="btn small" onClick={() => shareLink(url, text)}>
            Отправить
          </button>
          <button className="btn small ghost" onClick={() => copy(url)}>
            Скопировать
          </button>
          <button className="link" style={{ fontSize: 14 }} onClick={() => regenerate(role)}>
            Новая ссылка
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="screen">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1 className="ellipsis">{state.family!.name}</h1>
        <button
          className="link"
          onClick={() => {
            setName(state.family!.name);
            setRenaming("family");
          }}
        >
          Изменить
        </button>
      </div>

      <h2>Участники</h2>
      <div className="card">
        {state.members.map((m) => (
          <button
            key={m.id}
            className="history-item"
            style={{ width: "100%", textAlign: "left" }}
            onClick={() => {
              setName(m.displayName);
              setRenaming(m);
            }}
          >
            <span style={{ fontSize: 24 }}>{m.role === "admin" ? "🧑" : "🧒"}</span>
            <span className="grow">
              {m.displayName}
              {m.isMe && <span className="hint"> · это вы</span>}
            </span>
            <span className="hint">{m.role === "admin" ? "взрослый" : "ребёнок"}</span>
          </button>
        ))}
      </div>
      <p className="hint" style={{ padding: "0 4px" }}>
        Имена видны в уведомлениях: например, «Мама» и «Петя». Нажмите на участника, чтобы переименовать.
      </p>

      <h2>Пригласить</h2>
      <div className="stack">
        {invite("child", "🧒 Ссылка для ребёнка", "Заходи в нашу копилку дел 🐷")}
        {invite("admin", "🧑 Ссылка для взрослого (например, папы)", "Присоединяйся к семейной копилке дел")}
      </div>
      <p className="hint" style={{ padding: "0 4px" }}>
        Ссылка многоразовая. Если отправили не тому — нажмите «Новая ссылка», старая перестанет работать.
      </p>

      {renaming && (
        <Sheet
          title={renaming === "family" ? "Название семьи" : "Имя участника"}
          onClose={() => setRenaming(null)}
        >
          <label className="field">
            <span>{renaming === "family" ? "Название" : "Как показывать в уведомлениях"}</span>
            <input
              className="input"
              value={name}
              maxLength={64}
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button className="btn block" disabled={!name.trim()} onClick={saveName}>
            Сохранить
          </button>
        </Sheet>
      )}
    </div>
  );
}
