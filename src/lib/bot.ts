import "server-only";
import { env } from "./env";

type InlineButton =
  | { text: string; callback_data: string }
  | { text: string; url: string }
  | { text: string; web_app: { url: string } };

export type InlineKeyboard = InlineButton[][];

export class TelegramApiError extends Error {
  constructor(
    public method: string,
    public errorCode: number,
    public description: string,
  ) {
    super(`${method}: ${errorCode} ${description}`);
  }
}

export async function tg<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${env.botToken}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    result?: T;
    error_code?: number;
    description?: string;
  };
  if (!data.ok) {
    throw new TelegramApiError(method, data.error_code ?? res.status, data.description ?? "unknown");
  }
  return data.result as T;
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Отправляет сообщение. Ошибки «бот заблокирован / пользователь не писал боту» не роняют
 * основной сценарий: уведомление — дополнение к приложению, а не его часть.
 */
export async function sendMessage(
  chatId: number,
  html: string,
  keyboard?: InlineKeyboard,
): Promise<{ chat_id: number; message_id: number } | null> {
  try {
    const msg = await tg<{ message_id: number }>("sendMessage", {
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    });
    return { chat_id: chatId, message_id: msg.message_id };
  } catch (err) {
    console.warn("[bot] sendMessage failed", chatId, err instanceof Error ? err.message : err);
    return null;
  }
}

export async function editMessage(
  chatId: number,
  messageId: number,
  html: string,
  keyboard?: InlineKeyboard,
): Promise<void> {
  try {
    await tg("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: keyboard ?? [] },
    });
  } catch (err) {
    console.warn("[bot] editMessage failed", chatId, err instanceof Error ? err.message : err);
  }
}

export async function answerCallback(id: string, text?: string): Promise<void> {
  try {
    await tg("answerCallbackQuery", { callback_query_id: id, ...(text ? { text } : {}) });
  } catch (err) {
    console.warn("[bot] answerCallbackQuery failed", err instanceof Error ? err.message : err);
  }
}

/** Ссылка, открывающая Mini App с параметром (приглашение). */
export function miniAppLink(startParam?: string): string {
  const base = env.appShortName
    ? `https://t.me/${env.botUsername}/${env.appShortName}`
    : `https://t.me/${env.botUsername}`;
  return startParam ? `${base}?startapp=${encodeURIComponent(startParam)}` : base;
}

/** Кнопка «Открыть копилку» внутри чата с ботом. */
export function openAppButton(text = "💰 Открыть копилку", query = ""): InlineKeyboard {
  return [[{ text, web_app: { url: `${env.appUrl}/${query}` } }]];
}
