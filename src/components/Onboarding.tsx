"use client";

import { useState } from "react";
import type { AppState } from "@/lib/types";
import { api } from "./api";
import { useApp } from "./App";
import { haptic } from "./telegram";

export default function Onboarding() {
  const { setState, run } = useApp();
  const [name, setName] = useState("Наша семья");
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    const s = await run(() => api<AppState>("family", { body: { name } }));
    setBusy(false);
    if (s) {
      haptic.success();
      setState(s);
    }
  };

  return (
    <div className="center">
      <div style={{ fontSize: 72 }}>🐷</div>
      <h1 style={{ margin: 0 }}>Копилка дел</h1>
      <p className="hint" style={{ maxWidth: 320, margin: 0 }}>
        Взрослые назначают домашние дела и награду за них, дети отмечают сделанное — и копилка растёт.
      </p>

      <div className="card stack" style={{ width: "100%", maxWidth: 360, marginTop: 12, textAlign: "left" }}>
        <label className="field" style={{ marginBottom: 4 }}>
          <span>Название семьи</span>
          <input className="input" value={name} maxLength={64} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="btn block" disabled={busy || !name.trim()} onClick={create}>
          Создать семью — я взрослый
        </button>
      </div>

      <p className="hint" style={{ maxWidth: 320 }}>
        Ребёнку не нужно ничего создавать: попроси у родителей ссылку-приглашение и открой её.
      </p>
    </div>
  );
}
