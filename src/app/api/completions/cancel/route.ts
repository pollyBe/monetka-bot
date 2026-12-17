import { requireMember } from "@/lib/auth";
import { buildState, cancelCompletion } from "@/lib/domain";
import { handler, readJson, uuid } from "@/lib/http";

/** Ребёнок отменяет случайное нажатие. */
export const POST = handler(async (req) => {
  const ctx = await requireMember(req, "child");
  const { id } = await readJson<{ id?: string }>(req);
  await cancelCompletion(ctx, uuid(id));
  return buildState(ctx);
});
