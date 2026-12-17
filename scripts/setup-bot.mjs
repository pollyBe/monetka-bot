// Настройка бота: вебхук, кнопка меню и команды.
// Запуск: node --env-file=.env scripts/setup-bot.mjs   (или npm run bot:setup с переменными окружения)
const token = process.env.TELEGRAM_BOT_TOKEN;
const appUrl = process.env.APP_URL?.replace(/\/+$/, "");
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!token || !appUrl || !secret) {
  console.error("Нужны TELEGRAM_BOT_TOKEN, APP_URL и TELEGRAM_WEBHOOK_SECRET");
  process.exit(1);
}
if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
  console.error("TELEGRAM_WEBHOOK_SECRET: только A-Z, a-z, 0-9, _ и -");
  process.exit(1);
}

async function call(method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  console.log(`${data.ok ? "✓" : "✗"} ${method}${data.ok ? "" : `: ${data.description}`}`);
  if (!data.ok) process.exitCode = 1;
  return data;
}

await call("setWebhook", {
  url: `${appUrl}/api/bot`,
  secret_token: secret,
  allowed_updates: ["message", "callback_query"],
  drop_pending_updates: true,
});
await call("setChatMenuButton", {
  menu_button: { type: "web_app", text: "Копилка", web_app: { url: appUrl } },
});
await call("setMyCommands", {
  commands: [{ command: "start", description: "Открыть копилку дел" }],
});
await call("setMyDescription", {
  description:
    "Семейная копилка дел: взрослые назначают дела и награды, дети отмечают сделанное, копилка растёт.",
});
