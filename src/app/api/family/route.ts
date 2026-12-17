import { getViewer, requireMember } from "@/lib/auth";
import { buildState, createFamily, renameFamily } from "@/lib/domain";
import { handler, readJson, str } from "@/lib/http";

/** Создать семью: первый открывший становится админом. */
export const POST = handler(async (req) => {
  const viewer = getViewer(req);
  const body = await readJson<{ name?: string }>(req);
  await createFamily(viewer, str(body.name || "Наша семья", "Название семьи", { max: 64 }));
  return buildState(viewer);
});

export const PATCH = handler(async (req) => {
  const ctx = await requireMember(req, "admin");
  const body = await readJson<{ name?: string }>(req);
  await renameFamily(ctx, str(body.name, "Название семьи", { max: 64 }));
  return buildState(ctx);
});
