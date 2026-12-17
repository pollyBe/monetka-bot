import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { findMember } from "@/lib/auth";
import { decideCompletion } from "@/lib/domain";
import { answerCallback, escapeHtml as h, openAppButton, sendMessage } from "@/lib/bot";

type Update = {
  message?: { chat: { id: number; type: string }; from?: { id: number; first_name: string }; text?: string };
  callback_query?: { id: string; from: { id: number }; data?: string };
};

function secretMatches(header: string | null): boolean {
  const expected = Buffer.from(env.webhookSecret);
  const got = Buffer.from(header ?? "");
  return got.length === expected.length && crypto.timingSafeEqual(got, expected);
}

/** Вебхук бота: кнопки «Подтвердить / Не засчитать» и команда /start. */
export async function POST(req: Request) {
  if (!secretMatches(req.headers.get("x-telegram-bot-api-secret-token"))) {
    return new NextResponse("forbidden", { status: 403 });
  }
  const update = (await req.json().catch(() => ({}))) as Update;
  try {
    if (update.callback_query) await onCallback(update.callback_query);
    else if (update.message) await onMessage(update.message);
  } catch (err) {
    // Отвечаем 200, иначе Telegram будет бесконечно повторять апдейт.
    console.error("[bot] update failed", err);
  }
  return NextResponse.json({ ok: true });
}

async function onCallback(cq: NonNullable<Update["callback_query"]>) {
  const match = /^d:([0-9a-f-]{36}):([01])$/i.exec(cq.data ?? "");
  if (!match) return answerCallback(cq.id);

  const found = await findMember(cq.from.id);
  if (!found || found.member.role !== "admin") {
    return answerCallback(cq.id, "Подтверждать может только взрослый из семьи");
  }
  try {
    const result = await decideCompletion(found.member, found.family, match[1], match[2] === "1");
    await answerCallback(cq.id, result.message);
  } catch (err) {
    console.error("[bot] decide failed", err);
    await answerCallback(cq.id, "Не получилось, попробуйте в приложении");
  }
}

async function onMessage(msg: NonNullable<Update["message"]>) {
  if (msg.chat.type !== "private" || !msg.text?.startsWith("/start")) return;
  const payload = msg.text.split(" ")[1]?.trim();

  // /start <token> — запасной путь приглашения: кнопка откроет приложение с ?invite=
  if (payload && /^[A-Za-z0-9_-]{8,64}$/.test(payload)) {
    await sendMessage(
      msg.chat.id,
      "👋 Вас пригласили в семейную копилку дел. Откройте приложение, чтобы присоединиться:",
      openAppButton("💰 Присоединиться", `?invite=${payload}`),
    );
    return;
  }

  const found = await findMember(msg.chat.id);
  const text = found
    ? `Привет, ${h(found.member.display_name)}! Здесь будут уведомления о делах и копилке.`
    : "Привет! Это <b>Копилка дел</b>: взрослые назначают домашние дела и награды, дети отмечают сделанное и копят.\n\nОткройте приложение, чтобы создать семью, или попросите ссылку-приглашение.";
  await sendMessage(msg.chat.id, text, openAppButton());
}
