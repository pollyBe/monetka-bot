import { getViewer } from "@/lib/auth";
import { buildState } from "@/lib/domain";
import { handler } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = handler(async (req) => buildState(getViewer(req)));
