-- ============================================================
-- Entrada pelo passe do Fama Obras: a conta dona do Prumo nunca
-- entra por esse caminho. Só o servidor (service_role) consulta.
-- Não muda nem apaga dados. Pode rodar de novo.
-- ============================================================
create or replace function public.passe_conta_permitida(p_usuario uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select not exists (select 1 from private.donos d where d.usuario = p_usuario) $$;

revoke all on function public.passe_conta_permitida(uuid) from public, anon, authenticated;
grant execute on function public.passe_conta_permitida(uuid) to service_role;
