-- Projetos novos do Supabase não concedem acesso automático às tabelas pela API.
-- Libera só para usuários logados; a RLS (0001) continua limitando cada um às próprias linhas.
-- Visitantes sem login (role "anon") continuam sem acesso.
-- Rode no Supabase: SQL Editor → New query → cole → Run.

grant usage on schema public to authenticated;

grant select, insert, update, delete
  on table public.notebooks, public.pages, public.elements
  to authenticated;
