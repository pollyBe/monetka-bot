import crypto from "node:crypto";

export type TgUser = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  allows_write_to_pm?: boolean;
};

export type InitData = {
  user: TgUser;
  authDate: number;
  startParam?: string;
};

export class InitDataError extends Error {}

/**
 * Проверяет подпись initData по алгоритму Telegram:
 * secret = HMAC_SHA256("WebAppData", botToken), hash = HMAC_SHA256(secret, data_check_string).
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function validateInitData(
  raw: string,
  botToken: string,
  { maxAgeSeconds = 24 * 60 * 60, now = Date.now() } = {},
): InitData {
  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) throw new InitDataError("no hash");
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = crypto.createHmac("sha256", secret).update(dataCheckString).digest();
  const received = Buffer.from(hash, "hex");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    throw new InitDataError("bad signature");
  }

  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || authDate <= 0) throw new InitDataError("no auth_date");
  if (now / 1000 - authDate > maxAgeSeconds) throw new InitDataError("expired");

  const userJson = params.get("user");
  if (!userJson) throw new InitDataError("no user");
  let user: TgUser;
  try {
    user = JSON.parse(userJson);
  } catch {
    throw new InitDataError("bad user");
  }
  if (typeof user?.id !== "number") throw new InitDataError("bad user");

  return { user, authDate, startParam: params.get("start_param") ?? undefined };
}
