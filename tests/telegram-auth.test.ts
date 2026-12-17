import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { InitDataError, validateInitData } from "@/lib/telegram-auth";

const BOT_TOKEN = "123456:TEST-token";

function sign(fields: Record<string, string>, token = BOT_TOKEN): string {
  const dataCheckString = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  const hash = crypto.createHmac("sha256", secret).update(dataCheckString).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

const now = Date.UTC(2026, 11, 17, 12, 0, 0);
const fields = {
  auth_date: String(Math.floor(now / 1000) - 60),
  query_id: "AAE",
  user: JSON.stringify({ id: 42, first_name: "Петя" }),
  start_param: "invite123",
};

describe("validateInitData", () => {
  it("принимает корректную подпись", () => {
    const data = validateInitData(sign(fields), BOT_TOKEN, { now });
    expect(data.user).toEqual({ id: 42, first_name: "Петя" });
    expect(data.startParam).toBe("invite123");
  });

  it("отклоняет подделанного пользователя", () => {
    const raw = sign(fields).replace(encodeURIComponent('"id":42'), encodeURIComponent('"id":43'));
    expect(() => validateInitData(raw, BOT_TOKEN, { now })).toThrow(InitDataError);
  });

  it("отклоняет подпись другим токеном", () => {
    expect(() => validateInitData(sign(fields, "999:other"), BOT_TOKEN, { now })).toThrow(InitDataError);
  });

  it("отклоняет устаревшие данные", () => {
    const old = { ...fields, auth_date: String(Math.floor(now / 1000) - 2 * 86400) };
    expect(() => validateInitData(sign(old), BOT_TOKEN, { now })).toThrow(/expired/);
  });

  it("отклоняет данные без hash", () => {
    expect(() => validateInitData("user=%7B%7D&auth_date=1", BOT_TOKEN, { now })).toThrow(InitDataError);
  });
});
