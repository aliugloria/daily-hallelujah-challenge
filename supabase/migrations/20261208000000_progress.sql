begin;

create schema hallelujah_private;
revoke all on schema hallelujah_private from public, anon, authenticated;

create table public.daily_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count integer not null check (count between 0 and 100),
  celebrated boolean not null check (count < 100 or celebrated),
  primary key (user_id, day)
);

alter table public.daily_progress enable row level security;
revoke all on public.daily_progress from public, anon, authenticated;
grant select on public.daily_progress to authenticated;

create policy "Read own daily progress"
on public.daily_progress for select to authenticated
using ((select auth.uid()) = user_id);

create table hallelujah_private.progress_operations (
  user_id uuid not null references auth.users (id) on delete cascade,
  operation_id uuid not null,
  request jsonb not null,
  response jsonb not null,
  primary key (user_id, operation_id)
);

alter table hallelujah_private.progress_operations enable row level security;

create function public.apply_progress(
  p_operation_id uuid,
  p_day date,
  p_today date,
  p_action text,
  p_amount integer default 1
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
  request_data jsonb := jsonb_build_array('apply', p_day, p_today, p_action, p_amount);
  operation hallelujah_private.progress_operations%rowtype;
  previous_count integer := 0;
  was_celebrated boolean := false;
  next_count integer;
  reached_goal boolean;
  result jsonb;
begin
  if account_id is null then
    raise exception 'Sign-in required' using errcode = '42501';
  end if;
  if p_operation_id is null or p_day is null or p_today is null
     or not isfinite(p_day) or not isfinite(p_today)
     or p_action is null or p_day > p_today
     or (p_action = 'restore' and p_day = p_today)
     or (p_action <> 'restore' and p_day <> p_today)
     or (p_action = 'add' and (p_amount is null or p_amount not between 1 and 100))
     or p_action not in ('add', 'undo', 'reset', 'restore') then
    raise exception 'Invalid progress operation' using errcode = '22023';
  end if;

  -- Both RPCs serialize writes for the same account, including retries.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(account_id::text, 61343));
  select * into operation from hallelujah_private.progress_operations
    where user_id = account_id and operation_id = p_operation_id;
  if found then
    if operation.request <> request_data then
      raise exception 'Operation ID already used for a different request' using errcode = '22023';
    end if;
    return operation.response || jsonb_build_object('replayed', true);
  end if;

  select count, celebrated into previous_count, was_celebrated from public.daily_progress
    where user_id = account_id and day = p_day;
  previous_count := coalesce(previous_count, 0);
  was_celebrated := coalesce(was_celebrated, false);

  next_count := case p_action
    when 'add' then least(100, previous_count + p_amount)
    when 'undo' then greatest(0, previous_count - 1)
    when 'reset' then 0
    when 'restore' then case
      when previous_count = 99 and was_celebrated then 100
      else previous_count
    end
  end;
  reached_goal := next_count = 100 and previous_count < 100;

  if next_count <> previous_count then
    insert into public.daily_progress (user_id, day, count, celebrated)
    values (account_id, p_day, next_count, was_celebrated or reached_goal)
    on conflict (user_id, day) do update
      set count = excluded.count, celebrated = excluded.celebrated;
  end if;

  result := jsonb_build_object(
    'day', p_day, 'count', next_count, 'celebrated', was_celebrated or reached_goal,
    'reached_goal', reached_goal, 'first_completion', reached_goal and not was_celebrated,
    'replayed', false
  );
  insert into hallelujah_private.progress_operations (user_id, operation_id, request, response)
  values (account_id, p_operation_id, request_data, result);
  return result;
end;
$$;

create function public.import_progress(p_operation_id uuid, p_history jsonb) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
  request_data jsonb := jsonb_build_array('import', md5(p_history::text));
  operation hallelujah_private.progress_operations%rowtype;
  result jsonb;
  changed integer;
begin
  if account_id is null then
    raise exception 'Sign-in required' using errcode = '42501';
  end if;
  if p_operation_id is null or jsonb_typeof(p_history) is distinct from 'object'
     or pg_column_size(p_history) > 1000000 then
    raise exception 'Invalid browser history' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(account_id::text, 61343));
  select * into operation from hallelujah_private.progress_operations
    where user_id = account_id and operation_id = p_operation_id;
  if found then
    if operation.request <> request_data then
      raise exception 'Operation ID already used for a different request' using errcode = '22023';
    end if;
    return operation.response || jsonb_build_object('replayed', true);
  end if;

  if exists (
    select 1 from jsonb_each(p_history) as item(key, entry)
    where key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or jsonb_typeof(entry) is distinct from 'object'
      or jsonb_typeof(entry->'count') is distinct from 'number'
      or (entry->>'count') !~ '^(100|[0-9]{1,2})$'
      or (entry ? 'celebrated' and jsonb_typeof(entry->'celebrated') <> 'boolean')
  ) then
    raise exception 'Invalid day in browser history' using errcode = '22023';
  end if;

  insert into public.daily_progress as saved (user_id, day, count, celebrated)
    select account_id, key::date, (entry->>'count')::integer,
           (entry->>'count')::integer = 100 or coalesce((entry->>'celebrated')::boolean, false)
    from jsonb_each(p_history) as item(key, entry)
  on conflict (user_id, day) do update
    set count = greatest(saved.count, excluded.count),
        celebrated = saved.celebrated or excluded.celebrated
    where saved.count < excluded.count or (excluded.celebrated and not saved.celebrated);
  get diagnostics changed = row_count;

  result := jsonb_build_object('days_changed', changed, 'replayed', false);
  insert into hallelujah_private.progress_operations (user_id, operation_id, request, response)
  values (account_id, p_operation_id, request_data, result);
  return result;
end;
$$;

revoke all on function public.apply_progress(uuid, date, date, text, integer) from public, anon, authenticated;
revoke all on function public.import_progress(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_progress(uuid, date, date, text, integer) to authenticated;
grant execute on function public.import_progress(uuid, jsonb) to authenticated;

commit;
