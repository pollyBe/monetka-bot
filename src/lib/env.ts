import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

export const env = {
  get botToken() {
    return required("TELEGRAM_BOT_TOKEN");
  },
  get botUsername() {
    return required("TELEGRAM_BOT_USERNAME").replace(/^@/, "");
  },
  get appShortName() {
    return process.env.TELEGRAM_APP_SHORT_NAME?.trim() || "";
  },
  get webhookSecret() {
    return required("TELEGRAM_WEBHOOK_SECRET");
  },
  get appUrl() {
    return required("APP_URL").replace(/\/+$/, "");
  },
  get supabaseUrl() {
    return required("SUPABASE_URL");
  },
  get supabaseServiceKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  /** Упрощённый вход для локальной разработки; в production всегда выключен. */
  get devAuth() {
    return process.env.NODE_ENV !== "production" && process.env.DEV_AUTH === "1";
  },
};
