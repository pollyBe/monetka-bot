import { requireMember } from "@/lib/auth";
import { buildState, reorderChores } from "@/lib/domain";
import { badRequest, handler, readJson, uuid } from "@/lib/http";

export const POST = handler(async (req) => {
  const ctx = await requireMember(req, "admin");
  const { ids } = await readJson<{ ids?: unknown }>(req);
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200)
    throw badRequest("bad_input", "Пустой список");
  await reorderChores(
    ctx,
    ids.map((id) => uuid(id)),
  );
  return buildState(ctx);
});
