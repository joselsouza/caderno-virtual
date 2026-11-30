-- Caderno Virtual: tabelas, segurança por usuário (RLS) e bucket de PDFs.
-- Rode no Supabase: Dashboard → SQL Editor → cole este arquivo → Run.

create table if not exists public.notebooks (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  kind text not null check (kind in ('notebook', 'pdf')),
  paper text not null check (paper in ('plain', 'grid')),
  pdf_id uuid,
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.pages (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  notebook_id uuid not null,
  idx integer not null,
  width double precision not null,
  height double precision not null,
  paper text not null check (paper in ('plain', 'grid')),
  pdf_page_index integer,
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.elements (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  notebook_id uuid not null,
  page_id uuid not null,
  z double precision not null,
  data jsonb not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp()
);

create index if not exists notebooks_user_sync on public.notebooks (user_id, server_updated_at);
create index if not exists pages_user_sync on public.pages (user_id, server_updated_at);
create index if not exists elements_user_sync on public.elements (user_id, server_updated_at);

-- Marca a hora do servidor em toda escrita: é o cursor usado pelo "pull" da sincronização.
create or replace function public.touch_server_updated_at()
returns trigger language plpgsql as $$
begin
  new.server_updated_at := clock_timestamp();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['notebooks', 'pages', 'elements'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$s', t);
    execute format(
      'create trigger touch_%1$s before insert or update on public.%1$s
       for each row execute function public.touch_server_updated_at()', t);
    execute format('alter table public.%1$s enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%1$s', t);
    execute format(
      'create policy "own rows" on public.%1$s for all to authenticated
       using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  end loop;
end $$;

-- Bucket privado para os PDFs originais: cada usuário só acessa a pasta com o próprio id.
insert into storage.buckets (id, name, public)
values ('pdfs', 'pdfs', false)
on conflict (id) do nothing;

drop policy if exists "pdfs own folder" on storage.objects;
create policy "pdfs own folder" on storage.objects for all to authenticated
  using (bucket_id = 'pdfs' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
