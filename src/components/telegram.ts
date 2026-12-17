"use client";

type HapticStyle = "light" | "medium" | "heavy" | "rigid" | "soft";

type WebApp = {
  initData: string;
  initDataUnsafe: { user?: { first_name?: string }; start_param?: string };
  colorScheme: "light" | "dark";
  ready(): void;
  expand(): void;
  setHeaderColor?(color: string): void;
  disableVerticalSwipes?(): void;
  requestWriteAccess?(cb?: (granted: boolean) => void): void;
  openTelegramLink?(url: string): void;
  HapticFeedback?: {
    impactOccurred(style: HapticStyle): void;
    notificationOccurred(type: "error" | "success" | "warning"): void;
    selectionChanged(): void;
  };
  BackButton?: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  isVersionAtLeast?(version: string): boolean;
};

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

export function webApp(): WebApp | undefined {
  if (typeof window === "undefined") return undefined;
  const app = window.Telegram?.WebApp;
  return app && app.initData ? app : undefined;
}

/** Заголовок авторизации: подписанный initData из Telegram, либо dev-режим (?dev=1001:Имя). */
export function authHeader(): string | null {
  const app = webApp();
  if (app) return `tma ${app.initData}`;
  const dev = new URLSearchParams(window.location.search).get("dev");
  if (dev) {
    const [id, name = ""] = dev.split(":");
    return `dev ${id} ${name}`;
  }
  return null;
}

/** Токен приглашения: start_param из ссылки t.me/...?startapp= или ?invite= из кнопки бота. */
export function inviteToken(): string | null {
  const fromStart = webApp()?.initDataUnsafe.start_param;
  if (fromStart) return fromStart;
  return new URLSearchParams(window.location.search).get("invite");
}

export const haptic = {
  tap: () => webApp()?.HapticFeedback?.impactOccurred("light"),
  success: () => webApp()?.HapticFeedback?.notificationOccurred("success"),
  error: () => webApp()?.HapticFeedback?.notificationOccurred("error"),
  select: () => webApp()?.HapticFeedback?.selectionChanged(),
};

export function shareLink(url: string, text: string) {
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  const app = webApp();
  if (app?.openTelegramLink) app.openTelegramLink(share);
  else window.open(share, "_blank");
}
