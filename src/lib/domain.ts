import "server-only";
import crypto from "node:crypto";
import {
  db,
  num,
  type AdminMessage,
  type ChoreRow,
  type CompletionRow,
  type FamilyRow,
  type MemberRow,
  type MoneyRow,
  type Role,
} from "./db";
import { badRequest, conflict, forbidden, notFound } from "./http";
import { periodKey, type Frequency } from "./period";
import { money } from "./format";
import {
  editMessage,
  escapeHtml as h,
  miniAppLink,
  openAppButton,
  sendMessage,
  type InlineKeyboard,
} from "./bot";
import type { MemberContext, Viewer } from "./auth";
import type {
  AppState,
  ChoreDTO,
  ChoreStatusDTO,
  HistoryItem,
  MarkResult,
  MemberDTO,
  PendingDTO,
} from "./types";

/** Валюта новых семей: белорусский рубль. Суммы показываются как «2,50 р.». */
export const DEFAULT_CURRENCY = "р.";

/** Сколько ребёнок может отменить случайную отметку (интерфейс показывает кнопку несколько секунд). */
export const CANCEL_WINDOW_MS = 2 * 60 * 1000;

const NEXT_LABEL: Partial<Record<Frequency, string>> = {
  daily: "следующий раз — завтра",
  weekly: "следующий раз — в понедельник",
};

function unwrap<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error;
  return data as T;
}

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: string }).code === "23505";

function choreDTO(c: ChoreRow): ChoreDTO {
  return {
    id: c.id,
    title: c.title,
    emoji: c.emoji,
    reward: num(c.reward),
    frequency: c.frequency,
    requiresApproval: c.requires_approval,
    archived: c.archived,
    sortOrder: c.sort_order,
  };
}

// ---------------------------------------------------------------------------
// Состояние приложения
// ---------------------------------------------------------------------------

async function loadMembers(familyId: string): Promise<MemberRow[]> {
  return unwrap(
    await db().from("members").select("*").eq("family_id", familyId).order("created_at"),
  ) as MemberRow[];
}

async function loadBalances(familyId: string) {
  const rows = unwrap(
    await db().from("member_balances").select("member_id, balance, pending").eq("family_id", familyId),
  ) as { member_id: string; balance: number; pending: number }[];
  return Object.fromEntries(
    rows.map((r) => [r.member_id, { balance: num(r.balance), pending: num(r.pending) }]),
  );
}

export async function childBalance(childId: string): Promise<number> {
  const row = unwrap(
    await db().from("member_balances").select("balance").eq("member_id", childId).maybeSingle(),
  ) as { balance: number } | null;
  return num(row?.balance);
}

async function ensureInvites(family: FamilyRow, createdBy: string) {
  const rows = unwrap(
    await db().from("invites").select("token, role").eq("family_id", family.id).is("revoked_at", null),
  ) as { token: string; role: Role }[];
  const byRole = new Map(rows.map((r) => [r.role, r.token]));
  for (const role of ["child", "admin"] as Role[]) {
    if (!byRole.has(role)) {
      const token = crypto.randomBytes(12).toString("base64url");
      const { error } = await db()
        .from("invites")
        .insert({ token, family_id: family.id, role, created_by: createdBy });
      if (error && !isUniqueViolation(error)) throw error;
      if (error) return ensureInvites(family, createdBy); // создали параллельно — перечитываем
      byRole.set(role, token);
    }
  }
  return { child: miniAppLink(byRole.get("child")), admin: miniAppLink(byRole.get("admin")) };
}

async function childChoreStatus(
  family: FamilyRow,
  child: MemberRow,
  chores: ChoreRow[],
): Promise<Record<string, ChoreStatusDTO>> {
  const now = new Date();
  const keys = new Set<string>();
  for (const c of chores) {
    const key = periodKey(c.frequency, now, family.timezone);
    if (key) keys.add(key);
  }

  const [periodic, unlimitedPending] = await Promise.all([
    keys.size
      ? db()
          .from("completions")
          .select("id, chore_id, status, period_key, created_at")
          .eq("child_id", child.id)
          .in("period_key", [...keys])
          .neq("status", "cancelled")
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    db()
      .from("completions")
      .select("id, chore_id, created_at")
      .eq("child_id", child.id)
      .is("period_key", null)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
  ]);
  const periodicRows = unwrap(periodic) as Pick<CompletionRow, "id" | "chore_id" | "status" | "period_key">[];
  const unlimitedRows = unwrap(unlimitedPending) as Pick<CompletionRow, "id" | "chore_id">[];

  const result: Record<string, ChoreStatusDTO> = {};
  for (const c of chores) {
    if (c.frequency === "unlimited") {
      const mine = unlimitedRows.filter((r) => r.chore_id === c.id);
      result[c.id] = { state: "available", pendingCount: mine.length, completionId: mine[0]?.id };
      continue;
    }
    const key = periodKey(c.frequency, now, family.timezone);
    const rows = periodicRows.filter((r) => r.chore_id === c.id && r.period_key === key);
    const approved = rows.find((r) => r.status === "approved");
    const pending = rows.find((r) => r.status === "pending");
    if (approved) {
      result[c.id] = { state: "done", completionId: approved.id, nextLabel: NEXT_LABEL[c.frequency] };
    } else if (pending) {
      result[c.id] = { state: "pending", completionId: pending.id };
    } else if (rows[0]?.status === "rejected") {
      result[c.id] = { state: "rejected", completionId: rows[0].id };
    } else {
      result[c.id] = { state: "available" };
    }
  }
  return result;
}

async function loadPending(familyId: string, members: MemberRow[]): Promise<PendingDTO[]> {
  const rows = unwrap(
    await db()
      .from("completions")
      .select("id, child_id, amount, created_at, chore:chores(title, emoji)")
      .eq("family_id", familyId)
      .eq("status", "pending")
      .order("created_at", { ascending: true }),
  ) as unknown as (CompletionRow & { chore: { title: string; emoji: string } })[];
  const names = new Map(members.map((m) => [m.id, m.display_name]));
  return rows.map((r) => ({
    id: r.id,
    childId: r.child_id,
    childName: names.get(r.child_id) ?? "",
    choreTitle: r.chore.title,
    choreEmoji: r.chore.emoji,
    amount: num(r.amount),
    createdAt: r.created_at,
  }));
}

export async function buildState(viewer: Viewer): Promise<AppState> {
  const { data, error } = await db()
    .from("members")
    .select("*, family:families(*)")
    .eq("tg_user_id", viewer.tgUser.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    return {
      me: null,
      family: null,
      members: [],
      balances: {},
      chores: [],
      choreStatus: {},
      pending: [],
      invites: null,
    };
  }
  const { family, ...member } = data as MemberRow & { family: FamilyRow };
  const isAdmin = member.role === "admin";

  let choreQuery = db().from("chores").select("*").eq("family_id", family.id);
  if (!isAdmin) choreQuery = choreQuery.eq("archived", false);
  const [members, balances, choreRows] = await Promise.all([
    loadMembers(family.id),
    loadBalances(family.id),
    choreQuery.order("sort_order").order("created_at").then(unwrap) as Promise<ChoreRow[]>,
  ]);

  const memberDTOs: MemberDTO[] = members.map((m) => ({
    id: m.id,
    role: m.role,
    displayName: m.display_name,
    isMe: m.id === member.id,
  }));

  const [choreStatus, pending, invites] = await Promise.all([
    isAdmin ? Promise.resolve({}) : childChoreStatus(family, member, choreRows),
    isAdmin ? loadPending(family.id, members) : Promise.resolve([]),
    isAdmin ? ensureInvites(family, member.id) : Promise.resolve(null),
  ]);

  return {
    me: { id: member.id, role: member.role, displayName: member.display_name },
    family: { id: family.id, name: family.name, currency: family.currency, timezone: family.timezone },
    members: memberDTOs,
    // Ребёнок видит только свой баланс.
    balances: isAdmin ? balances : { [member.id]: balances[member.id] ?? { balance: 0, pending: 0 } },
    chores: choreRows.map(choreDTO),
    choreStatus,
    pending,
    invites,
  };
}

// ---------------------------------------------------------------------------
// Семья и приглашения
// ---------------------------------------------------------------------------

function defaultName(viewer: Viewer) {
  return (viewer.tgUser.first_name || "Без имени").slice(0, 64);
}

export async function createFamily(viewer: Viewer, name: string) {
  const existing = unwrap(
    await db().from("members").select("id").eq("tg_user_id", viewer.tgUser.id).maybeSingle(),
  );
  if (existing) throw conflict("already_member", "Вы уже состоите в семье");

  const family = unwrap(
    await db().from("families").insert({ name, currency: DEFAULT_CURRENCY }).select("*").single(),
  ) as FamilyRow;
  const { error } = await db()
    .from("members")
    .insert({
      family_id: family.id,
      tg_user_id: viewer.tgUser.id,
      role: "admin",
      display_name: defaultName(viewer),
    });
  if (error) {
    await db().from("families").delete().eq("id", family.id);
    if (isUniqueViolation(error)) throw conflict("already_member", "Вы уже состоите в семье");
    throw error;
  }
}

export async function joinFamily(viewer: Viewer, token: string) {
  const invite = unwrap(
    await db()
      .from("invites")
      .select("family_id, role")
      .eq("token", token)
      .is("revoked_at", null)
      .maybeSingle(),
  ) as { family_id: string; role: Role } | null;
  if (!invite) throw notFound("Ссылка-приглашение устарела. Попросите новую.");

  const existing = unwrap(
    await db().from("members").select("family_id").eq("tg_user_id", viewer.tgUser.id).maybeSingle(),
  ) as { family_id: string } | null;
  if (existing) {
    if (existing.family_id === invite.family_id) return; // уже в этой семье
    throw conflict("other_family", "Вы уже состоите в другой семье");
  }

  const member = unwrap(
    await db()
      .from("members")
      .insert({
        family_id: invite.family_id,
        tg_user_id: viewer.tgUser.id,
        role: invite.role,
        display_name: defaultName(viewer),
      })
      .select("*")
      .single(),
  ) as MemberRow;

  const admins = (await loadMembers(invite.family_id)).filter(
    (m) => m.role === "admin" && m.id !== member.id,
  );
  const who = invite.role === "child" ? "ребёнок" : "взрослый";
  await Promise.all(
    admins.map((a) =>
      sendMessage(a.tg_user_id, `👋 <b>${h(member.display_name)}</b> теперь в семье (${who}).`),
    ),
  );
}

export async function regenerateInvite(ctx: MemberContext, role: Role) {
  await db()
    .from("invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("family_id", ctx.family.id)
    .eq("role", role)
    .is("revoked_at", null);
  await ensureInvites(ctx.family, ctx.member.id);
}

export async function renameFamily(ctx: MemberContext, name: string) {
  unwrap(await db().from("families").update({ name }).eq("id", ctx.family.id));
}

export async function renameMember(ctx: MemberContext, memberId: string, name: string) {
  // Админ переименовывает любого в семье, остальные — только себя.
  if (ctx.member.role !== "admin" && memberId !== ctx.member.id) throw forbidden();
  const { data, error } = await db()
    .from("members")
    .update({ display_name: name })
    .eq("id", memberId)
    .eq("family_id", ctx.family.id)
    .select("id");
  if (error) throw error;
  if (!data?.length) throw notFound("Участник не найден");
}

// ---------------------------------------------------------------------------
// Дела
// ---------------------------------------------------------------------------

export type ChoreInput = {
  title: string;
  emoji: string;
  reward: number;
  frequency: Frequency;
  requiresApproval: boolean;
};

export async function createChore(ctx: MemberContext, input: ChoreInput) {
  const last = unwrap(
    await db()
      .from("chores")
      .select("sort_order")
      .eq("family_id", ctx.family.id)
      .order("sort_order", { ascending: false })
      .limit(1),
  ) as { sort_order: number }[];

  const chore = unwrap(
    await db()
      .from("chores")
      .insert({
        family_id: ctx.family.id,
        title: input.title,
        emoji: input.emoji,
        reward: input.reward,
        frequency: input.frequency,
        requires_approval: input.requiresApproval,
        sort_order: (last[0]?.sort_order ?? 0) + 1,
      })
      .select("*")
      .single(),
  ) as ChoreRow;

  const children = (await loadMembers(ctx.family.id)).filter((m) => m.role === "child");
  await Promise.all(
    children.map((c) =>
      sendMessage(
        c.tg_user_id,
        `🆕 Новое дело: ${h(chore.emoji)} <b>${h(chore.title)}</b> — ${h(money(num(chore.reward), ctx.family.currency))}`,
        openAppButton(),
      ),
    ),
  );
}

export async function updateChore(
  ctx: MemberContext,
  id: string,
  patch: Partial<ChoreInput> & { archived?: boolean },
) {
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.title !== undefined) update.title = patch.title;
  if (patch.emoji !== undefined) update.emoji = patch.emoji;
  // Новая цена действует только на новые отметки: сумма уже сохранена в каждой отметке.
  if (patch.reward !== undefined) update.reward = patch.reward;
  if (patch.frequency !== undefined) update.frequency = patch.frequency;
  if (patch.requiresApproval !== undefined) update.requires_approval = patch.requiresApproval;
  if (patch.archived !== undefined) update.archived = patch.archived;

  const { data, error } = await db()
    .from("chores")
    .update(update)
    .eq("id", id)
    .eq("family_id", ctx.family.id)
    .select("id");
  if (error) throw error;
  if (!data?.length) throw notFound("Дело не найдено");
}

export async function reorderChores(ctx: MemberContext, ids: string[]) {
  const owned = unwrap(
    await db().from("chores").select("id").eq("family_id", ctx.family.id).in("id", ids),
  ) as { id: string }[];
  if (owned.length !== new Set(ids).size) throw badRequest("bad_input", "Список дел устарел");
  await Promise.all(
    ids.map((id, index) =>
      db()
        .from("chores")
        .update({ sort_order: index + 1 })
        .eq("id", id)
        .eq("family_id", ctx.family.id)
        .then(unwrap),
    ),
  );
}

// ---------------------------------------------------------------------------
// Отметки
// ---------------------------------------------------------------------------

function pendingText(
  child: string,
  chore: { emoji: string; title: string },
  amount: number,
  currency: string,
) {
  return `🔔 <b>${h(child)}</b>: ${h(chore.emoji)} ${h(chore.title)}, +${h(money(amount, currency))}\nСделано! Засчитать?`;
}

function decisionKeyboard(completionId: string): InlineKeyboard {
  return [
    [
      { text: "✅ Подтвердить", callback_data: `d:${completionId}:1` },
      { text: "❌ Не засчитать", callback_data: `d:${completionId}:0` },
    ],
  ];
}

async function updateAdminMessages(messages: AdminMessage[], html: string) {
  await Promise.all(messages.map((m) => editMessage(m.chat_id, m.message_id, html)));
}

export async function markDone(ctx: MemberContext, choreId: string): Promise<MarkResult> {
  const chore = unwrap(
    await db()
      .from("chores")
      .select("*")
      .eq("id", choreId)
      .eq("family_id", ctx.family.id)
      .eq("archived", false)
      .maybeSingle(),
  ) as ChoreRow | null;
  if (!chore) throw notFound("Этого дела больше нет");

  const amount = num(chore.reward);
  const status = chore.requires_approval ? "pending" : "approved";
  const { data, error } = await db()
    .from("completions")
    .insert({
      family_id: ctx.family.id,
      chore_id: chore.id,
      child_id: ctx.member.id,
      amount,
      status,
      period_key: periodKey(chore.frequency, new Date(), ctx.family.timezone),
      ...(status === "approved" ? { decided_at: new Date().toISOString() } : {}),
    })
    .select("*")
    .single();
  if (error) {
    if (isUniqueViolation(error)) {
      throw conflict("already_done", "Это дело уже отмечено в этом периоде");
    }
    throw error;
  }
  const completion = data as CompletionRow;

  const admins = (await loadMembers(ctx.family.id)).filter((m) => m.role === "admin");
  const currency = ctx.family.currency;
  if (status === "pending") {
    const sent = await Promise.all(
      admins.map((a) =>
        sendMessage(
          a.tg_user_id,
          pendingText(ctx.member.display_name, chore, amount, currency),
          decisionKeyboard(completion.id),
        ),
      ),
    );
    const messages = sent.filter((m): m is AdminMessage => m !== null);
    if (messages.length) {
      await db().from("completions").update({ admin_messages: messages }).eq("id", completion.id);
    }
  } else {
    const balance = await childBalance(ctx.member.id);
    await Promise.all(
      admins.map((a) =>
        sendMessage(
          a.tg_user_id,
          `✅ <b>${h(ctx.member.display_name)}</b>: ${h(chore.emoji)} ${h(chore.title)}, +${h(money(amount, currency))} (без проверки)\nВ копилке: ${h(money(balance, currency))}`,
        ),
      ),
    );
  }

  return {
    completionId: completion.id,
    status,
    cancelableUntil: new Date(new Date(completion.created_at).getTime() + CANCEL_WINDOW_MS).toISOString(),
    state: await buildState(ctx),
  };
}

export async function cancelCompletion(ctx: MemberContext, id: string) {
  const row = unwrap(
    await db()
      .from("completions")
      .select("*, chore:chores(title, emoji)")
      .eq("id", id)
      .eq("child_id", ctx.member.id)
      .maybeSingle(),
  ) as (CompletionRow & { chore: { title: string; emoji: string } }) | null;
  if (!row) throw notFound("Отметка не найдена");

  const autoApproved = row.status === "approved" && row.decided_by === null;
  if (row.status !== "pending" && !autoApproved) {
    throw conflict("already_decided", "Отметку уже проверили — отменить нельзя");
  }
  if (Date.now() - new Date(row.created_at).getTime() > CANCEL_WINDOW_MS) {
    throw conflict("too_late", "Отменить можно только сразу после нажатия");
  }

  const { data, error } = await db()
    .from("completions")
    .update({ status: "cancelled", decided_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", row.status)
    .select("id");
  if (error) throw error;
  if (!data?.length) throw conflict("already_decided", "Отметку уже проверили — отменить нельзя");

  await updateAdminMessages(
    row.admin_messages ?? [],
    `↩️ <b>${h(ctx.member.display_name)}</b> отменил(а) отметку: ${h(row.chore.emoji)} ${h(row.chore.title)}`,
  );
}

/**
 * Подтвердить или отклонить отметку. Вызывается из приложения и из кнопок бота.
 * Возвращает false, если отметку уже обработали.
 */
export async function decideCompletion(
  admin: MemberRow,
  family: FamilyRow,
  id: string,
  approve: boolean,
): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await db()
    .from("completions")
    .update({
      status: approve ? "approved" : "rejected",
      decided_at: new Date().toISOString(),
      decided_by: admin.id,
    })
    .eq("id", id)
    .eq("family_id", family.id)
    .eq("status", "pending")
    .select(
      "*, chore:chores(title, emoji), child:members!completions_child_id_fkey(display_name, tg_user_id)",
    )
    .maybeSingle();
  if (error) throw error;

  if (!data) {
    const current = unwrap(
      await db().from("completions").select("status").eq("id", id).eq("family_id", family.id).maybeSingle(),
    ) as { status: string } | null;
    if (!current) throw notFound("Отметка не найдена");
    const label: Record<string, string> = {
      approved: "Уже засчитано",
      rejected: "Уже отклонено",
      cancelled: "Ребёнок отменил эту отметку",
    };
    return { ok: false, message: label[current.status] ?? "Уже обработано" };
  }

  const row = data as CompletionRow & {
    chore: { title: string; emoji: string };
    child: { display_name: string; tg_user_id: number };
  };
  const currency = family.currency;
  const amount = num(row.amount);
  const chore = `${h(row.chore.emoji)} ${h(row.chore.title)}`;

  await updateAdminMessages(
    row.admin_messages ?? [],
    approve
      ? `✅ <b>${h(row.child.display_name)}</b>: ${chore}, +${h(money(amount, currency))}\nЗасчитано (${h(admin.display_name)})`
      : `❌ <b>${h(row.child.display_name)}</b>: ${chore}\nНе засчитано (${h(admin.display_name)})`,
  );

  if (approve) {
    const balance = await childBalance(row.child_id);
    await sendMessage(
      row.child.tg_user_id,
      `✅ ${h(admin.display_name)}: засчитано! ${chore} +${h(money(amount, currency))}\n💰 В копилке: <b>${h(money(balance, currency))}</b>`,
      openAppButton(),
    );
  } else {
    await sendMessage(
      row.child.tg_user_id,
      `❌ ${h(admin.display_name)}: не засчитано — ${chore}\nМожно переделать и отметить снова.`,
      openAppButton(),
    );
  }
  return { ok: true, message: approve ? "Засчитано ✅" : "Не засчитано ❌" };
}

// ---------------------------------------------------------------------------
// Деньги
// ---------------------------------------------------------------------------

async function requireChild(ctx: MemberContext, childId: string): Promise<MemberRow> {
  const child = unwrap(
    await db()
      .from("members")
      .select("*")
      .eq("id", childId)
      .eq("family_id", ctx.family.id)
      .eq("role", "child")
      .maybeSingle(),
  ) as MemberRow | null;
  if (!child) throw notFound("Ребёнок не найден");
  return child;
}

export async function recordPayout(
  ctx: MemberContext,
  childId: string,
  amount: number,
  comment: string | null,
) {
  const child = await requireChild(ctx, childId);
  const { data, error } = await db().rpc("record_payout", {
    p_family_id: ctx.family.id,
    p_child_id: child.id,
    p_amount: amount,
    p_comment: comment ?? "",
    p_by: ctx.member.id,
  });
  if (error) {
    if (error.message?.includes("insufficient_balance")) {
      throw conflict("insufficient_balance", "Выплата больше, чем есть в копилке");
    }
    if (error.message?.includes("bad_amount")) throw badRequest("bad_amount", "Укажите сумму");
    throw error;
  }
  const currency = ctx.family.currency;
  await sendMessage(
    child.tg_user_id,
    `💸 ${h(ctx.member.display_name)}: выплата <b>${h(money(amount, currency))}</b>` +
      (comment ? `\n${h(comment)}` : "") +
      `\n💰 В копилке осталось: ${h(money(num(data), currency))}`,
    openAppButton(),
  );
}

export async function addBonus(ctx: MemberContext, childId: string, amount: number, comment: string | null) {
  const child = await requireChild(ctx, childId);
  unwrap(
    await db().from("bonuses").insert({
      family_id: ctx.family.id,
      child_id: child.id,
      amount,
      comment,
      created_by: ctx.member.id,
    }),
  );
  const currency = ctx.family.currency;
  const balance = await childBalance(child.id);
  await sendMessage(
    child.tg_user_id,
    `🎁 Бонус${comment ? ` ${h(comment)}` : ""} +${h(money(amount, currency))}\n💰 В копилке: <b>${h(money(balance, currency))}</b>`,
    openAppButton(),
  );
}

// ---------------------------------------------------------------------------
// История
// ---------------------------------------------------------------------------

export async function history(ctx: MemberContext, childId?: string): Promise<HistoryItem[]> {
  let target: string | undefined = childId;
  if (ctx.member.role === "child") target = ctx.member.id; // ребёнок — только свою
  if (target) await requireChildOrSelf(ctx, target);

  const limit = 300;
  const [col, val] = target ? ["child_id", target] : ["family_id", ctx.family.id];

  const [completions, bonuses, payouts, members] = await Promise.all([
    db()
      .from("completions")
      .select("id, child_id, amount, status, created_at, chore:chores(title, emoji)")
      .eq(col, val)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(limit)
      .then(unwrap),
    db()
      .from("bonuses")
      .select("*")
      .eq(col, val)
      .order("created_at", { ascending: false })
      .limit(limit)
      .then(unwrap),
    db()
      .from("payouts")
      .select("*")
      .eq(col, val)
      .order("created_at", { ascending: false })
      .limit(limit)
      .then(unwrap),
    loadMembers(ctx.family.id),
  ]);
  const names = new Map(members.map((m) => [m.id, m.display_name]));

  const items: HistoryItem[] = [
    ...(completions as unknown as (CompletionRow & { chore: { title: string; emoji: string } })[]).map(
      (c): HistoryItem => ({
        kind: "completion",
        id: c.id,
        at: c.created_at,
        amount: num(c.amount),
        childId: c.child_id,
        childName: names.get(c.child_id) ?? "",
        title: c.chore.title,
        emoji: c.chore.emoji,
        status: c.status as "pending" | "approved" | "rejected",
      }),
    ),
    ...(bonuses as MoneyRow[]).map((b): HistoryItem => ({
      kind: "bonus",
      id: b.id,
      at: b.created_at,
      amount: num(b.amount),
      childId: b.child_id,
      childName: names.get(b.child_id) ?? "",
      title: "Бонус",
      emoji: "🎁",
      comment: b.comment,
    })),
    ...(payouts as MoneyRow[]).map((p): HistoryItem => ({
      kind: "payout",
      id: p.id,
      at: p.created_at,
      amount: num(p.amount),
      childId: p.child_id,
      childName: names.get(p.child_id) ?? "",
      title: "Выплата",
      emoji: "💸",
      comment: p.comment,
    })),
  ];
  return items.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
}

async function requireChildOrSelf(ctx: MemberContext, childId: string) {
  if (childId === ctx.member.id) return;
  await requireChild(ctx, childId);
}
