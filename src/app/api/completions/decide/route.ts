import { requireMember } from "@/lib/auth";
import { buildState, decideCompletion } from "@/lib/domain";
import { badRequest, conflict, handler, readJson, uuid } from "@/lib/http";

/** Админ подтверждает / отклоняет отметку из приложения. */
export const POST = handler(async (req) => {
  const ctx = await requireMember(req, "admin");
  const { id, approve } = await readJson<{ id?: string; approve?: unknown }>(req);
  if (typeof approve !== "boolean") throw badRequest("bad_input", "Нужно решение");
  const result = await decideCompletion(ctx.member, ctx.family, uuid(id), approve);
  if (!result.ok) throw conflict("already_decided", result.message);
  return buildState(ctx);
});
