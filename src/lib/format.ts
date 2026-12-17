/** 12 → "12", 12.5 → "12,50" */
export function formatAmount(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(".", ",");
}

export function money(value: number, currency: string): string {
  return `${formatAmount(value)} ${currency}`;
}

export const FREQUENCY_LABELS = {
  daily: "Раз в день",
  weekly: "Раз в неделю",
  unlimited: "Без ограничений",
  once: "Разово",
} as const;
