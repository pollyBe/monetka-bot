"use client";

import { useEffect, useEffectEvent, type ReactNode } from "react";
import { webApp } from "./telegram";
import { money } from "@/lib/format";

export function Money({ value, currency }: { value: number; currency: string }) {
  return <>{money(value, currency)}</>;
}

/** Нижняя шторка. Кнопка «Назад» Telegram тоже её закрывает. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const close = useEffectEvent(() => onClose());

  useEffect(() => {
    const back = webApp()?.BackButton;
    const handle = () => close();
    back?.onClick(handle);
    back?.show();
    return () => {
      back?.offClick(handle);
      back?.hide();
    };
  }, []);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="link" onClick={onClose}>
            Закрыть
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`switch ${on ? "on" : ""}`}
      onClick={() => onChange(!on)}
    />
  );
}

export function Spinner() {
  return (
    <div className="center">
      <div className="spinner" />
    </div>
  );
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="empty card">
      <div className="big">{icon}</div>
      {children}
    </div>
  );
}
