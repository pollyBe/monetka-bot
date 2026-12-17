"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { AppState } from "@/lib/types";
import { api, ClientApiError } from "./api";
import { authHeader, haptic, inviteToken, webApp } from "./telegram";
import { Spinner } from "./ui";
import Onboarding from "./Onboarding";
import AdminHome from "./admin/AdminHome";
import AdminChores from "./admin/AdminChores";
import FamilyScreen from "./admin/FamilyScreen";
import ChildHome from "./child/ChildHome";
import HistoryScreen from "./HistoryScreen";

type Toast = { text: string; error?: boolean; action?: { label: string; onClick: () => void }; ms?: number };

type Ctx = {
  state: AppState;
  setState: (s: AppState) => void;
  /** Выполнить запрос к API, обновить состояние, показать ошибку тостом. */
  run: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
  toast: (t: Toast | null) => void;
  refresh: () => Promise<void>;
};

const AppContext = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp вне AppContext");
  return ctx;
}

type Tab = "home" | "chores" | "history" | "family";

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [toast, setToastState] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showToast = useCallback((t: Toast | null) => {
    clearTimeout(toastTimer.current);
    setToastState(t);
    if (t) toastTimer.current = setTimeout(() => setToastState(null), t.ms ?? 3500);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setState(await api<AppState>("state"));
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 401) setFatal(err.message);
    }
  }, []);

  const run = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await fn();
      } catch (err) {
        haptic.error();
        showToast({ text: err instanceof Error ? err.message : "Ошибка", error: true });
        if (err instanceof ClientApiError && err.status === 409) refresh();
        return undefined;
      }
    },
    [refresh, showToast],
  );

  // Запуск: сообщаем Telegram о готовности, вступаем по приглашению, грузим состояние.
  useEffect(() => {
    const app = webApp();
    app?.ready();
    app?.expand();
    app?.disableVerticalSwipes?.();

    (async () => {
      if (!authHeader()) {
        setFatal("Откройте «Копилку дел» из Telegram");
        return;
      }
      try {
        let s = await api<AppState>("state");
        const token = inviteToken();
        if (!s.me && token) {
          try {
            s = await api<AppState>("join", { body: { token } });
            haptic.success();
          } catch (err) {
            showToast({
              text: err instanceof Error ? err.message : "Не удалось вступить",
              error: true,
              ms: 6000,
            });
          }
        }
        setState(s);
      } catch (err) {
        setFatal(err instanceof Error ? err.message : "Не удалось загрузить");
      }
    })();

    // Чтобы бот мог присылать уведомления, нужно разрешение писать в личку.
    const unsafe = app?.initDataUnsafe as { user?: { allows_write_to_pm?: boolean } } | undefined;
    if (app?.requestWriteAccess && unsafe?.user && !unsafe.user.allows_write_to_pm) {
      try {
        app.requestWriteAccess();
      } catch {
        /* старые клиенты */
      }
    }
  }, [showToast]);

  // Обновление: при возвращении в приложение и раз в 20 секунд, пока оно на экране.
  useEffect(() => {
    if (!state?.me) return;
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), 20000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [state?.me, refresh]);

  if (fatal) {
    return (
      <div className="center">
        <div style={{ fontSize: 56 }}>🐷</div>
        <div>{fatal}</div>
      </div>
    );
  }
  if (!state) return <Spinner />;

  const ctx: Ctx = { state, setState, run, toast: showToast, refresh };
  const isAdmin = state.me?.role === "admin";

  const tabs: { id: Tab; icon: string; label: string; badge?: number }[] = isAdmin
    ? [
        { id: "home", icon: "🏠", label: "Главная", badge: state.pending.length },
        { id: "chores", icon: "📋", label: "Дела" },
        { id: "history", icon: "📜", label: "История" },
        { id: "family", icon: "👨‍👩‍👦", label: "Семья" },
      ]
    : [
        { id: "home", icon: "🐷", label: "Копилка" },
        { id: "history", icon: "📜", label: "История" },
      ];

  return (
    <AppContext.Provider value={ctx}>
      {!state.me ? (
        <Onboarding />
      ) : (
        <>
          {tab === "home" && (isAdmin ? <AdminHome goTo={setTab} /> : <ChildHome />)}
          {tab === "chores" && isAdmin && <AdminChores />}
          {tab === "history" && <HistoryScreen />}
          {tab === "family" && isAdmin && <FamilyScreen />}

          <nav className="tabbar">
            {tabs.map((t) => (
              <button
                key={t.id}
                className={tab === t.id ? "active" : ""}
                onClick={() => {
                  haptic.select();
                  setTab(t.id);
                }}
              >
                <span className="icon">{t.icon}</span>
                {t.label}
                {!!t.badge && <span className="badge">{t.badge}</span>}
              </button>
            ))}
          </nav>
        </>
      )}

      {toast && (
        <div className={`toast ${toast.error ? "error" : ""}`} role="status">
          <span className="grow">{toast.text}</span>
          {toast.action && (
            <button
              onClick={() => {
                const action = toast.action!;
                showToast(null);
                action.onClick();
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </AppContext.Provider>
  );
}
