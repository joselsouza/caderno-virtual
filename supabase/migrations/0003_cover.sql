-- Cor da capa dos cadernos (#rrggbb). PDFs ficam com null.
-- Rode no Supabase: SQL Editor → New query → cole → Run.

alter table public.notebooks add column if not exists cover_color text;

alter table public.notebooks drop constraint if exists notebooks_cover_color_hex;
alter table public.notebooks add constraint notebooks_cover_color_hex
  check (cover_color is null or cover_color ~ '^#[0-9a-fA-F]{6}$');
