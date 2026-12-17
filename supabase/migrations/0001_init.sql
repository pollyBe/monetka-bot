-- Копилка дел — начальная схема.
-- Все обращения к базе идут только с сервера (ключ service_role).
-- RLS включён на всех таблицах без политик: anon/authenticated-ключи ничего не видят.


-- Семья ---------------------------------------------------------------------
create table families (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 64),
  timezone    text not null default 'Europe/Minsk',
  currency    text not null default '₽' check (char_length(currency) between 1 and 16),
  created_at  timestamptz not null default now()
);

-- Участник: один Telegram-пользователь состоит в одной семье ---------------
create table members (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references families(id) on delete cascade,
  tg_user_id    bigint not null unique,
  role          text not null check (role in ('admin', 'child')),
  display_name  text not null check (char_length(display_name) between 1 and 64),
  created_at    timestamptz not null default now()
);
create index members_family_idx on members (family_id);

-- Ссылки-приглашения: многоразовые, одна активная на семью и роль -----------
create table invites (
  token       text primary key,
  family_id   uuid not null references families(id) on delete cascade,
  role        text not null check (role in ('admin', 'child')),
  created_by  uuid references members(id) on delete set null,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create unique index invites_one_active_idx on invites (family_id, role) where revoked_at is null;

-- Дело: не удаляется, только архивируется ----------------------------------
create table chores (
  id                 uuid primary key default gen_random_uuid(),
  family_id          uuid not null references families(id) on delete cascade,
  title              text not null check (char_length(title) between 1 and 80),
  emoji              text not null default '✨' check (char_length(emoji) between 1 and 16),
  reward             numeric(12, 2) not null check (reward >= 0),
  frequency          text not null check (frequency in ('daily', 'weekly', 'unlimited', 'once')),
  requires_approval  boolean not null default true,
  archived           boolean not null default false,
  sort_order         integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index chores_family_idx on chores (family_id, archived, sort_order);

-- Отметка «Сделал!»: сумма фиксируется на момент отметки -------------------
create table completions (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references families(id) on delete cascade,
  chore_id        uuid not null references chores(id),
  child_id        uuid not null references members(id),
  amount          numeric(12, 2) not null check (amount >= 0),
  status          text not null check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  -- Период частоты в часовом поясе семьи: 'd:2026-12-17', 'w:2026-W51', 'once'; null — без ограничений.
  period_key      text,
  created_at      timestamptz not null default now(),
  decided_at      timestamptz,
  decided_by      uuid references members(id),
  -- Сообщения бота админам с кнопками: [{chat_id, message_id}], чтобы потом их обновить.
  admin_messages  jsonb not null default '[]'::jsonb
);
-- Главное правило частоты: в одном периоде не больше одной живой отметки.
-- Отклонённые и отменённые не мешают отметить заново.
create unique index completions_one_per_period_idx
  on completions (chore_id, child_id, period_key)
  where status in ('pending', 'approved') and period_key is not null;
create index completions_family_idx on completions (family_id, created_at desc);
create index completions_child_idx on completions (child_id, status);

-- Выплаты и бонусы ----------------------------------------------------------
create table payouts (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references families(id) on delete cascade,
  child_id    uuid not null references members(id),
  amount      numeric(12, 2) not null check (amount > 0),
  comment     text check (comment is null or char_length(comment) <= 200),
  created_by  uuid references members(id),
  created_at  timestamptz not null default now()
);
create index payouts_child_idx on payouts (child_id);

create table bonuses (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references families(id) on delete cascade,
  child_id    uuid not null references members(id),
  amount      numeric(12, 2) not null check (amount > 0),
  comment     text check (comment is null or char_length(comment) <= 200),
  created_by  uuid references members(id),
  created_at  timestamptz not null default now()
);
create index bonuses_child_idx on bonuses (child_id);

-- Баланс = засчитанные отметки + бонусы − выплаты ----------------------------
create view member_balances with (security_invoker = true) as
select
  m.id        as member_id,
  m.family_id as family_id,
    coalesce((select sum(c.amount) from completions c where c.child_id = m.id and c.status = 'approved'), 0)
  + coalesce((select sum(b.amount) from bonuses b where b.child_id = m.id), 0)
  - coalesce((select sum(p.amount) from payouts p where p.child_id = m.id), 0) as balance,
  coalesce((select sum(c.amount) from completions c where c.child_id = m.id and c.status = 'pending'), 0) as pending
from members m
where m.role = 'child';

-- Выплата атомарно: блокируем ребёнка, проверяем баланс, записываем ---------
create function record_payout(
  p_family_id uuid,
  p_child_id  uuid,
  p_amount    numeric,
  p_comment   text,
  p_by        uuid
) returns numeric
language plpgsql
as $$
declare
  v_balance numeric;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'bad_amount';
  end if;

  perform 1 from members
   where id = p_child_id and family_id = p_family_id and role = 'child'
   for update;
  if not found then
    raise exception 'child_not_found';
  end if;

  select balance into v_balance from member_balances where member_id = p_child_id;
  if p_amount > v_balance then
    raise exception 'insufficient_balance';
  end if;

  insert into payouts (family_id, child_id, amount, comment, created_by)
  values (p_family_id, p_child_id, p_amount, nullif(trim(p_comment), ''), p_by);

  return v_balance - p_amount;
end;
$$;

-- Закрываем всё от публичных ключей -----------------------------------------
alter table families    enable row level security;
alter table members     enable row level security;
alter table invites     enable row level security;
alter table chores      enable row level security;
alter table completions enable row level security;
alter table payouts     enable row level security;
alter table bonuses     enable row level security;

revoke all on member_balances from anon, authenticated;
revoke execute on function record_payout(uuid, uuid, numeric, text, uuid) from public, anon, authenticated;
grant execute on function record_payout(uuid, uuid, numeric, text, uuid) to service_role;
