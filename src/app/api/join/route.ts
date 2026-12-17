import { getViewer } from "@/lib/auth";
import { buildState, joinFamily } from "@/lib/domain";
import { handler, readJson, str } from "@/lib/http";

/** Вступить в семью по ссылке-приглашению (start_param Mini App или ?invite=). */
export const POST = handler(async (req) => {
  const viewer = getViewer(req);
  const body = await readJson<{ token?: string }>(req);
  await joinFamily(viewer, str(body.token, "Приглашение", { max: 64 }));
  return buildState(viewer);
});
