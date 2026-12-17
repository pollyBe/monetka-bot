"use client";

import { useState } from "react";
import type { AppState } from "@/lib/types";
import { formatAmount, money } from "@/lib/format";
import { api } from "../api";
import { useApp } from "../App";
import { haptic } from "../telegram";
import { Sheet } from "../ui";

/** Выплата (по умолчанию — весь баланс) или разовый бонус. */
export default function MoneySheet({
  childId,
  kind,
  onClose,
}: {
  childId: string;
  kind: "payout" | "bonus";
  onClose: () => void;
}) {
  const { state, setState, run, toast } = useApp();
  const currency = state.family!.currency;
  const child = state.members.find((m) => m.id === childId);
  const balance = state.balances[childId]?.balance ?? 0;
  const [amount, setAmount] = useState(kind === "payout" ? formatAmount(balance) : "");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const value = Number(amount.replace(",", "."));
  const tooMuch = kind === "payout" && value > balance;
  const valid = Number.isFinite(value) && value > 0 && !tooMuch;

  const submit = async () => {
    setBusy(true);
    const s = await run(() =>
      api<AppState>(kind === "payout" ? "payouts" : "bonuses", { body: { childId, amount, comment } }),
    );
    setBusy(false);
    if (s) {
      haptic.success();
      setState(s);
      toast({ text: kind === "payout" ? `Выплата ${money(value, currency)} записана` : "Бонус начислен 🎁" });
      onClose();
    }
  };

  return (
    <Sheet
      title={`${kind === "payout" ? "💸 Выплата" : "🎁 Бонус"} — ${child?.displayName ?? ""}`}
      onClose={onClose}
    >
      {kind === "payout" && <p className="hint">В копилке: {money(balance, currency)}</p>}
      <label className="field">
        <span>Сумма, {currency}</span>
        <input
          className="input"
          inputMode="decimal"
          value={amount}
          autoFocus
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
        />
        {tooMuch && <span style={{ color: "var(--danger)" }}>Больше, чем есть в копилке</span>}
      </label>
      <label className="field">
        <span>Комментарий</span>
        <input
          className="input"
          value={comment}
          maxLength={200}
          placeholder={kind === "bonus" ? "за пятёрку" : "наличными"}
          onChange={(e) => setComment(e.target.value)}
        />
      </label>
      <button className="btn block" disabled={!valid || busy} onClick={submit}>
        {kind === "payout" ? "Выплатил" : "Начислить бонус"}
      </button>
    </Sheet>
  );
}
