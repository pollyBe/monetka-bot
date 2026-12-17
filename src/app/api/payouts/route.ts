import { requireMember } from "@/lib/auth";
import { buildState, recordPayout } from "@/lib/domain";
import { amount, handler, optStr, readJson, uuid } from "@/lib/http";

export const POST = handler(async (req) => {
  const ctx = await requireMember(req, "admin");
  const b = await readJson<{ childId?: string; amount?: unknown; comment?: unknown }>(req);
  await recordPayout(
    ctx,
    uuid(b.childId, "childId"),
    amount(b.amount, "Сумма"),
    optStr(b.comment, "Комментарий"),
  );
  return buildState(ctx);
});
