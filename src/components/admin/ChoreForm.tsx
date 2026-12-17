"use client";

import { useState } from "react";
import type { AppState, ChoreDTO } from "@/lib/types";
import type { Frequency } from "@/lib/period";
import { FREQUENCY_LABELS, formatAmount } from "@/lib/format";
import { api } from "../api";
import { useApp } from "../App";
import { haptic } from "../telegram";
import { Sheet, Switch } from "../ui";

const TEMPLATES: { title: string; emoji: string; reward: number; frequency: Frequency }[] = [
  { title: "Лоток", emoji: "🐱", reward: 1, frequency: "daily" },
  { title: "Мусор", emoji: "🗑️", reward: 1, frequency: "daily" },
  { title: "Посуда", emoji: "🍽️", reward: 2, frequency: "daily" },
  { title: "Уроки", emoji: "📚", reward: 2, frequency: "daily" },
  { title: "Полить цветы", emoji: "🪴", reward: 2, frequency: "weekly" },
  { title: "Убрать комнату", emoji: "🧹", reward: 5, frequency: "weekly" },
];

const EMOJIS = [
  "🐱",
  "🐶",
  "🗑️",
  "🍽️",
  "📚",
  "🪴",
  "🧹",
  "🛏️",
  "🧺",
  "👕",
  "🦷",
  "🚿",
  "🛒",
  "🎹",
  "⚽",
  "✨",
];

const FREQUENCIES: Frequency[] = ["daily", "weekly", "unlimited", "once"];

/** Последний «символ» с учётом составных эмодзи (👨‍👩‍👦, 🏳️‍🌈). */
function lastGrapheme(text: string): string {
  const parts = [...new Intl.Segmenter("ru", { granularity: "grapheme" }).segment(text.trim())];
  return parts.at(-1)?.segment ?? "";
}

export default function ChoreForm({ chore, onClose }: { chore?: ChoreDTO; onClose: () => void }) {
  const { state, setState, run, toast } = useApp();
  const currency = state.family!.currency;
  const [title, setTitle] = useState(chore?.title ?? "");
  const [emoji, setEmoji] = useState(chore?.emoji ?? "✨");
  const [reward, setReward] = useState(chore ? formatAmount(chore.reward) : "");
  const [frequency, setFrequency] = useState<Frequency>(chore?.frequency ?? "daily");
  const [requiresApproval, setRequiresApproval] = useState(chore?.requiresApproval ?? true);
  const [busy, setBusy] = useState(false);

  const rewardNum = Number(reward.replace(",", "."));
  const valid = title.trim().length > 0 && reward !== "" && Number.isFinite(rewardNum) && rewardNum >= 0;

  const save = async () => {
    setBusy(true);
    const body = { title, emoji, reward, frequency, requiresApproval };
    const s = await run(() =>
      chore
        ? api<AppState>("chores", { method: "PATCH", body: { id: chore.id, ...body } })
        : api<AppState>("chores", { body }),
    );
    setBusy(false);
    if (s) {
      haptic.success();
      setState(s);
      if (chore && rewardNum !== chore.reward) toast({ text: "Новая цена — для новых отметок" });
      onClose();
    }
  };

  const toggleArchive = async () => {
    if (!chore) return;
    setBusy(true);
    const s = await run(() =>
      api<AppState>("chores", { method: "PATCH", body: { id: chore.id, archived: !chore.archived } }),
    );
    setBusy(false);
    if (s) {
      haptic.tap();
      setState(s);
      toast({ text: chore.archived ? "Дело снова активно" : "Дело в архиве — история сохранена" });
      onClose();
    }
  };

  return (
    <Sheet title={chore ? "Изменить дело" : "Новое дело"} onClose={onClose}>
      {!chore && (
        <div className="field">
          <span>Быстрые шаблоны</span>
          <div className="chips">
            {TEMPLATES.map((t) => (
              <button
                key={t.title}
                className="chip"
                onClick={() => {
                  haptic.select();
                  setTitle(t.title);
                  setEmoji(t.emoji);
                  setReward(String(t.reward));
                  setFrequency(t.frequency);
                }}
              >
                {t.emoji} {t.title}
              </button>
            ))}
          </div>
        </div>
      )}

      <label className="field">
        <span>Название</span>
        <input
          className="input"
          value={title}
          maxLength={80}
          placeholder="Убрать лоток"
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>

      <div className="field">
        <span>Иконка</span>
        <div className="chips">
          {EMOJIS.map((e) => (
            <button
              key={e}
              className={`emoji-chip ${emoji === e ? "active" : ""}`}
              onClick={() => setEmoji(e)}
            >
              {e}
            </button>
          ))}
          <input
            className="input"
            style={{ width: 64, textAlign: "center", fontSize: 20, padding: 8 }}
            value={EMOJIS.includes(emoji) ? "" : emoji}
            placeholder="свой"
            aria-label="Свой эмодзи"
            onChange={(e) => setEmoji(lastGrapheme(e.target.value) || "✨")}
          />
        </div>
      </div>

      <label className="field">
        <span>Вознаграждение, {currency}</span>
        <input
          className="input"
          inputMode="decimal"
          value={reward}
          placeholder="1"
          onChange={(e) => setReward(e.target.value.replace(/[^\d.,]/g, ""))}
        />
      </label>

      <div className="field">
        <span>Как часто можно отмечать</span>
        <div className="chips">
          {FREQUENCIES.map((f) => (
            <button
              key={f}
              className={`chip ${frequency === f ? "active" : ""}`}
              onClick={() => {
                haptic.select();
                setFrequency(f);
              }}
            >
              {FREQUENCY_LABELS[f]}
            </button>
          ))}
        </div>
      </div>

      <div className="card row" style={{ marginBottom: 16 }}>
        <div className="grow">
          <div>Нужно подтверждение</div>
          <div className="hint">
            {requiresApproval
              ? "Сумма попадёт в копилку после проверки"
              : "Засчитывается сразу после нажатия"}
          </div>
        </div>
        <Switch on={requiresApproval} onChange={setRequiresApproval} label="Нужно подтверждение" />
      </div>

      <div className="stack">
        <button className="btn block" disabled={!valid || busy} onClick={save}>
          {chore ? "Сохранить" : "Добавить дело"}
        </button>
        {chore && (
          <button className="btn block ghost" disabled={busy} onClick={toggleArchive}>
            {chore.archived ? "Вернуть из архива" : "Убрать в архив"}
          </button>
        )}
      </div>
    </Sheet>
  );
}
