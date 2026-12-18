-- Traffic Lights: run leaderboard and cloud saves.
-- Apply with `supabase db push`, or paste into the SQL editor of your project.

-- One row per campaign run. The client creates the id and updates the row as the run reaches new stages.
create table if not exists public.runs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  player_name text not null check (char_length(player_name) between 1 and 24),
  stage smallint not null check (stage between 1 and 4),
  sim_seconds integer not null check (sim_seconds >= 0),
  stage_times integer[] not null default '{}',
  population integer not null default 0 check (population >= 0),
  flow real not null default 0 check (flow between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists runs_rank_idx on public.runs (stage desc, sim_seconds asc, population desc);
create index if not exists runs_user_idx on public.runs (user_id);

alter table public.runs enable row level security;

drop policy if exists "runs are public" on public.runs;
create policy "runs are public" on public.runs for select using (true);

drop policy if exists "players insert their own runs" on public.runs;
create policy "players insert their own runs" on public.runs
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "players update their own runs" on public.runs;
create policy "players update their own runs" on public.runs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- A run can only move forward: keep the best stage and its time, and stamp updated_at.
create or replace function public.runs_keep_best() returns trigger
language plpgsql as $$
begin
  if new.stage < old.stage or (new.stage = old.stage and new.sim_seconds > old.sim_seconds) then
    new.stage := old.stage;
    new.sim_seconds := old.sim_seconds;
    new.stage_times := old.stage_times;
  end if;
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists runs_keep_best on public.runs;
create trigger runs_keep_best before update on public.runs
  for each row execute function public.runs_keep_best();

-- Each player's best run, in ranking order: stage reached, then fewest sim seconds, then population.
create or replace view public.leaderboard with (security_invoker = true) as
select *
from (
  select distinct on (user_id)
    user_id, player_name, stage, sim_seconds, population, updated_at
  from public.runs
  order by user_id, stage desc, sim_seconds asc, population desc
) best
order by stage desc, sim_seconds asc, population desc;

grant select on public.leaderboard to anon, authenticated;

-- One cloud save per player, so a signed-in player can continue on any device.
create table if not exists public.saves (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  saved_at timestamptz not null default now()
);

alter table public.saves enable row level security;

drop policy if exists "players read their own save" on public.saves;
create policy "players read their own save" on public.saves
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "players insert their own save" on public.saves;
create policy "players insert their own save" on public.saves
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "players update their own save" on public.saves;
create policy "players update their own save" on public.saves
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "players delete their own save" on public.saves;
create policy "players delete their own save" on public.saves
  for delete to authenticated using (user_id = auth.uid());
