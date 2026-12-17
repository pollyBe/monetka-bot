import { requireMember } from "@/lib/auth";
import { buildState, createChore, updateChore, type ChoreInput } from "@/lib/domain";
import { amount, badRequest, handler, readJson, str, uuid } from "@/lib/http";
import { FREQUENCIES, type Frequency } from "@/lib/period";

type Body = {
  id?: string;
  title?: unknown;
  emoji?: unknown;
  reward?: unknown;
  frequency?: unknown;
  requiresApproval?: unknown;
  archived?: unknown;
};

function frequency(value: unknown): Frequency {
  if (!FREQUENCIES.includes(value as Frequency)) throw badRequest("bad_input", "Выберите частоту");
  return value as Frequency;
}

function bool(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") throw badRequest("bad_input", `Поле «${field}» обязательно`);
  return value;
}

export const POST = handler(async (req) => {
  const ctx = await requireMember(req, "admin");
  const b = await readJson<Body>(req);
  const input: ChoreInput = {
    title: str(b.title, "Название", { max: 80 }),
    emoji: str(b.emoji || "✨", "Эмодзи", { max: 16 }),
    reward: amount(b.reward, "Вознаграждение", { allowZero: true }),
    frequency: frequency(b.frequency),
    requiresApproval: bool(b.requiresApproval ?? true, "Подтверждение"),
  };
  await createChore(ctx, input);
  return buildState(ctx);
});

export const PATCH = handler(async (req) => {
  const ctx = await requireMember(req, "admin");
  const b = await readJson<Body>(req);
  await updateChore(ctx, uuid(b.id), {
    ...(b.title !== undefined && { title: str(b.title, "Название", { max: 80 }) }),
    ...(b.emoji !== undefined && { emoji: str(b.emoji, "Эмодзи", { max: 16 }) }),
    ...(b.reward !== undefined && { reward: amount(b.reward, "Вознаграждение", { allowZero: true }) }),
    ...(b.frequency !== undefined && { frequency: frequency(b.frequency) }),
    ...(b.requiresApproval !== undefined && { requiresApproval: bool(b.requiresApproval, "Подтверждение") }),
    ...(b.archived !== undefined && { archived: bool(b.archived, "Архив") }),
  });
  return buildState(ctx);
});
