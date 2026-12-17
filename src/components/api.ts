"use client";

import { authHeader } from "./telegram";
import type { ApiErrorBody } from "@/lib/types";

export class ClientApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const auth = authHeader();
  if (!auth) throw new ClientApiError(401, "no_telegram", "Откройте приложение из Telegram");
  const res = await fetch(`/api/${path}`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: {
      authorization: auth,
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data ?? {}) as Partial<ApiErrorBody>;
    throw new ClientApiError(
      res.status,
      err.error ?? "network",
      err.message ?? "Нет связи, попробуйте ещё раз",
    );
  }
  return data as T;
}
