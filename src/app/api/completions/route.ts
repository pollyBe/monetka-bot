import { requireMember } from "@/lib/auth";
import { markDone } from "@/lib/domain";
import { handler, readJson, uuid } from "@/lib/http";

/** Ребёнок нажал «Сделал!». */
export const POST = handler(async (req) => {
  const ctx = await requireMember(req, "child");
  const { choreId } = await readJson<{ choreId?: string }>(req);
  return markDone(ctx, uuid(choreId, "choreId"));
});
