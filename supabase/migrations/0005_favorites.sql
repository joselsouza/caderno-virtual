-- Cadernos favoritos (estrela). Aparecem também na seção Favoritos.
-- Rode no Supabase: SQL Editor → New query → cole → Run.

alter table public.notebooks add column if not exists favorite boolean not null default false;
