-- Pastas para organizar os cadernos (ex.: "Concurso Público", "TI").
-- Rode no Supabase: SQL Editor → New query → cole → Run.

create table if not exists public.folders (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp()
);

create index if not exists folders_user_sync on public.folders (user_id, server_updated_at);

drop trigger if exists touch_folders on public.folders;
create trigger touch_folders before insert or update on public.folders
  for each row execute function public.touch_server_updated_at();

alter table public.folders enable row level security;
drop policy if exists "own rows" on public.folders;
create policy "own rows" on public.folders for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on table public.folders to authenticated;

-- Pasta do caderno (null = fora de pasta). Sem chave estrangeira: a pasta é excluída
-- de forma lógica (deleted = true) e os cadernos são movidos para fora pelo app.
alter table public.notebooks add column if not exists folder_id uuid;
