import { requireMember } from "@/lib/auth";
import { history } from "@/lib/domain";
import { handler, uuid } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = handler(async (req) => {
  const ctx = await requireMember(req);
  const childId = new URL(req.url).searchParams.get("childId");
  return { items: await history(ctx, childId ? uuid(childId, "childId") : undefined) };
});
