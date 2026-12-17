import { requireMember } from "@/lib/auth";
import { buildState, renameMember } from "@/lib/domain";
import { handler, readJson, str, uuid } from "@/lib/http";

export const PATCH = handler(async (req) => {
  const ctx = await requireMember(req);
  const b = await readJson<{ id?: string; displayName?: unknown }>(req);
  await renameMember(ctx, uuid(b.id), str(b.displayName, "Имя", { max: 64 }));
  return buildState(ctx);
});
