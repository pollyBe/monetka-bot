-- Доступ серверного ключа (service_role) к таблицам.
-- В новых проектах Supabase таблицы, созданные через SQL, не открываются API-ролям автоматически.
-- Публичные роли anon/authenticated доступа по-прежнему не получают.

grant usage on schema public to service_role;

grant select, insert, update, delete on
  families, members, invites, chores, completions, payouts, bonuses
to service_role;

grant select on member_balances to service_role;

grant execute on function record_payout(uuid, uuid, numeric, text, uuid) to service_role;
