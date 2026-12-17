// Формы ответов API — общие для сервера и клиента.
import type { Frequency } from "./period";

export type Role = "admin" | "child";

export type ChoreDTO = {
  id: string;
  title: string;
  emoji: string;
  reward: number;
  frequency: Frequency;
  requiresApproval: boolean;
  archived: boolean;
  sortOrder: number;
};

export type ChoreState = "available" | "pending" | "done" | "rejected";

export type ChoreStatusDTO = {
  state: ChoreState;
  /** Отметка, которую можно отменить или которая ждёт проверки. */
  completionId?: string;
  /** Для «без ограничений»: сколько отметок ждут проверки. */
  pendingCount?: number;
  /** Подпись «следующий раз — завтра» для выполненных периодических дел. */
  nextLabel?: string;
};

export type PendingDTO = {
  id: string;
  childId: string;
  childName: string;
  choreTitle: string;
  choreEmoji: string;
  amount: number;
  createdAt: string;
};

export type MemberDTO = {
  id: string;
  role: Role;
  displayName: string;
  isMe: boolean;
};

export type AppState = {
  me: { id: string; role: Role; displayName: string } | null;
  family: { id: string; name: string; currency: string; timezone: string } | null;
  members: MemberDTO[];
  /** По каждому ребёнку: доступный баланс и сумма, ждущая проверки. */
  balances: Record<string, { balance: number; pending: number }>;
  /** Админ видит все дела (включая архив), ребёнок — только активные. */
  chores: ChoreDTO[];
  /** Только для ребёнка: состояние каждой карточки дела. */
  choreStatus: Record<string, ChoreStatusDTO>;
  /** Только для админа: отметки, ждущие проверки. */
  pending: PendingDTO[];
  /** Только для админа: ссылки-приглашения. */
  invites: { child: string; admin: string } | null;
};

export type MarkResult = {
  completionId: string;
  status: "pending" | "approved";
  cancelableUntil: string;
  state: AppState;
};

export type HistoryItem = {
  kind: "completion" | "bonus" | "payout";
  id: string;
  at: string;
  amount: number;
  childId: string;
  childName: string;
  title: string;
  emoji: string;
  status?: "pending" | "approved" | "rejected";
  comment?: string | null;
};

export type ApiErrorBody = { error: string; message: string };
