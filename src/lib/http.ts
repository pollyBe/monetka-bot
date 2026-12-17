import "server-only";
import { NextResponse } from "next/server";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

export const badRequest = (code: string, message?: string) => new ApiError(400, code, message);
export const forbidden = (message = "Нет доступа") => new ApiError(403, "forbidden", message);
export const notFound = (message = "Не найдено") => new ApiError(404, "not_found", message);
export const conflict = (code: string, message?: string) => new ApiError(409, code, message);

/** Оборачивает обработчик: JSON-ответ и единый формат ошибок. */
export function handler<Args extends unknown[]>(fn: (req: Request, ...args: Args) => Promise<unknown>) {
  return async (req: Request, ...args: Args) => {
    try {
      const result = await fn(req, ...args);
      return NextResponse.json(result ?? { ok: true });
    } catch (err) {
      if (err instanceof ApiError) {
        return NextResponse.json({ error: err.code, message: err.message }, { status: err.status });
      }
      console.error(err);
      return NextResponse.json(
        { error: "internal", message: "Что-то пошло не так, попробуйте ещё раз" },
        { status: 500 },
      );
    }
  };
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw badRequest("bad_json", "Некорректный запрос");
  }
}

/** Проверки входных данных */
export function str(value: unknown, field: string, { min = 1, max = 200 } = {}): string {
  if (typeof value !== "string") throw badRequest("bad_input", `Поле «${field}» обязательно`);
  const trimmed = value.trim();
  if ([...trimmed].length < min || [...trimmed].length > max) {
    throw badRequest("bad_input", `Поле «${field}»: от ${min} до ${max} символов`);
  }
  return trimmed;
}

export function optStr(value: unknown, field: string, max = 200): string | null {
  if (value === undefined || value === null || value === "") return null;
  return str(value, field, { min: 0, max }) || null;
}

export function amount(value: unknown, field: string, { allowZero = false } = {}): number {
  const n = typeof value === "string" ? Number(value.replace(",", ".")) : Number(value);
  if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0) || n > 1_000_000) {
    throw badRequest("bad_amount", `Поле «${field}»: укажите сумму`);
  }
  return Math.round(n * 100) / 100;
}

export function uuid(value: unknown, field = "id"): string {
  if (typeof value !== "string" || !/^[0-9a-f-]{36}$/i.test(value)) {
    throw badRequest("bad_input", `Некорректный ${field}`);
  }
  return value;
}
