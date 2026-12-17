import "server-only";
import { env } from "./env";
import { ApiError, forbidden } from "./http";
import { db, type FamilyRow, type MemberRow } from "./db";
import { InitDataError, validateInitData, type TgUser } from "./telegram-auth";

export type Viewer = { tgUser: TgUser; startParam?: string };
export type MemberContext = Viewer & { member: MemberRow; family: FamilyRow };

/**
 * Кто делает запрос. Клиент присылает `Authorization: tma <initData>`,
 * подпись проверяется на сервере — интерфейсу на слово не верим.
 */
export function getViewer(req: Request): Viewer {
  const header = req.headers.get("authorization") ?? "";
  const [scheme, ...rest] = header.split(" ");
  const value = rest.join(" ");

  if (scheme === "tma" && value) {
    try {
      const data = validateInitData(value, env.botToken);
      return { tgUser: data.user, startParam: data.startParam };
    } catch (err) {
      if (err instanceof InitDataError) {
        throw new ApiError(401, "unauthorized", "Сессия Telegram устарела — откройте приложение заново");
      }
      throw err;
    }
  }

  // Локальная разработка в обычном браузере: "Authorization: dev 1001 Мама"
  if (scheme === "dev" && env.devAuth) {
    const [id, ...name] = value.split(" ");
    const userId = Number(id);
    if (Number.isSafeInteger(userId) && userId > 0) {
      return { tgUser: { id: userId, first_name: name.join(" ") || `User ${userId}` } };
    }
  }

  throw new ApiError(401, "unauthorized", "Откройте приложение из Telegram");
}

export async function findMember(tgUserId: number): Promise<{ member: MemberRow; family: FamilyRow } | null> {
  const { data, error } = await db()
    .from("members")
    .select("*, family:families(*)")
    .eq("tg_user_id", tgUserId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { family, ...member } = data as MemberRow & { family: FamilyRow };
  return { member, family };
}

export async function requireMember(req: Request, role?: "admin" | "child"): Promise<MemberContext> {
  const viewer = getViewer(req);
  const found = await findMember(viewer.tgUser.id);
  if (!found) throw new ApiError(403, "no_family", "Вы ещё не в семье");
  if (role && found.member.role !== role) {
    throw forbidden(role === "admin" ? "Это может сделать только взрослый" : "Это действие для ребёнка");
  }
  return { ...viewer, ...found };
}
