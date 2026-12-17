import { requireMember } from "@/lib/auth";
import { buildState, regenerateInvite } from "@/lib/domain";
import { badRequest, handler, readJson } from "@/lib/http";

/** Выпустить новую ссылку (старая перестаёт работать). */
export const POST = handler(async (req) => {
  const ctx = await requireMember(req, "admin");
  const { role } = await readJson<{ role?: string }>(req);
  if (role !== "child" && role !== "admin") throw badRequest("bad_input", "Неизвестная роль");
  await regenerateInvite(ctx, role);
  return buildState(ctx);
});
